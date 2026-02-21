// --- Imports from Firebase CDN ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, onSnapshot, doc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// --- Configuration ---
const appId = 'himbaanest-local-test'; 
const firebaseConfig = {
  apiKey: "AIzaSyDSk2hNYwD3nOrbll3nwm6jeoSKlcXaDFQ",
  authDomain: "himbaanest-emenu.firebaseapp.com",
  projectId: "himbaanest-emenu",
  storageBucket: "himbaanest-emenu.firebasestorage.app",
  messagingSenderId: "495305252745",
  appId: "1:495305252745:web:9b5defdc9be73afc85cb58",
  measurementId: "G-VXTBZS3612"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
let userId = null;
let allFoodItems = []; // Local cache for instant searching

// NOTE: Paste your Gemini API Key here for VS Code local testing
const gemini = "AIzaSyCnQakPus_Hwb0dgqnifclmKvydCn04rn0"; 

/**
 * FEATURE: Local Filtering Logic
 * Combines category, search query, and trait selection.
 */
function applyFilters() {
    const searchQuery = (localStorage.getItem('activeMenuSearch') || "").toLowerCase();
    const activeTrait = localStorage.getItem('activeMenuTrait') || "all";
    const pageSearchValue = document.querySelector('.search-input')?.value.toLowerCase() || "";

    // Priority: Use the search bar on this page if it has text, otherwise use the global query from E-Menu
    const finalSearchTerm = pageSearchValue || searchQuery;

    const filtered = allFoodItems.filter(item => {
        const matchesSearch = item.name.toLowerCase().includes(finalSearchTerm) || 
                              (item.description && item.description.toLowerCase().includes(finalSearchTerm));
        
        const matchesTrait = (activeTrait === "all") || (item.traits && item.traits.includes(activeTrait));

        return matchesSearch && matchesTrait;
    });

    renderFoodItems(filtered);
}

/**
 * UI RENDERER
 */
function renderFoodItems(foods) {
    const list = document.querySelector('.item-list');
    if (!list) return;

    if (foods.length === 0) {
        list.innerHTML = `
            <div class="text-center py-20 opacity-40">
                <i class="fas fa-search-minus text-3xl mb-3"></i>
                <p class="italic font-bold">No matching Sabahan foods found.</p>
            </div>`;
        return;
    }

    list.innerHTML = foods.map(item => {
        const isAvailable = item.available !== false;
        
        // Generate Trait Badges (leaf for veg, flame for spicy)
        const traitHtml = (item.traits || []).map(t => {
            if (t === 'vegetarian') return `<span style="color:#2e7d32; font-size:10px; margin-right:8px;"><i class="fas fa-leaf"></i> Veg</span>`;
            if (t === 'spicy') return `<span style="color:#e11d48; font-size:10px; margin-right:8px;"><i class="fas fa-fire-alt"></i> Spicy</span>`;
            if (t === 'sabah') return `<span style="color:#795548; font-size:10px; margin-right:8px;"><i class="fas fa-sun"></i> Sabah</span>`;
            return '';
        }).join('');

        return `
            <div class="menu-item" onclick="${isAvailable ? `window.location.href='product_detail.html?id=${item.id}'` : ''}">
                <div class="item-image-container ${isAvailable ? '' : 'sold-out-tint'}">
                    <img src="${item.image_url}" class="item-image" onerror="this.src='https://placehold.co/100x100?text=Food'">
                    ${!isAvailable ? `<div class="sold-out-badge">SOLD OUT</div>` : ''}
                </div>
                <div class="item-details">
                    <div class="flex justify-between items-start">
                        <h3 class="item-title">${item.name}</h3>
                    </div>
                    <div style="margin-top: 2px; display: flex; flex-wrap: wrap;">${traitHtml}</div>
                    <p class="item-description">${item.description || 'Authentic Sabahan flavors.'}</p>
                    <div class="item-footer">
                        <span class="item-price">RM ${parseFloat(item.price).toFixed(2)}</span>
                        ${isAvailable ? `
                            <button class="add-btn" onclick="quickAdd(event, '${item.id}', '${item.name}', ${item.price}, '${item.image_url}')">
                                <i class="fas fa-plus"></i>
                            </button>` : `<span class="sold-out-text" style="color:#ef4444; font-size:10px; font-weight:800; text-transform:uppercase;">Unavailable</span>`}
                    </div>
                </div>
            </div>
            <hr class="item-divider">
        `;
    }).join('');

    autoTranslateFoods();
}

/**
 * CORE: Database Connection
 */
function startRealTimeMenu() {
    const menuRef = collection(db, 'artifacts', appId, 'public', 'data', 'menu_items');
    onSnapshot(menuRef, (snapshot) => {
        const items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        // Filter strictly to "Foods" based on metadata
        allFoodItems = items.filter(i => (i.category || i.base_path || '').toLowerCase().includes('food'));
        applyFilters();
    });
}

/**
 * ACTION: Quick Add to Cart
 */
window.quickAdd = async function(event, itemId, name, price, img) {
    event.stopPropagation(); 
    if (!userId) return;
    const cartDocRef = doc(db, 'artifacts', appId, 'users', userId, 'cart', 'current');
    try {
        await runTransaction(db, async (transaction) => {
            const cartDoc = await transaction.get(cartDocRef);
            let cartItems = cartDoc.exists() ? cartDoc.data().items || {} : {};
            cartItems[itemId] = { 
                itemId, name, price: parseFloat(price), 
                image_url: img, 
                quantity: (cartItems[itemId]?.quantity || 0) + 1 
            };
            transaction.set(cartDocRef, { userId, items: cartItems, updatedAt: serverTimestamp(), status: 'active' }, { merge: true });
        });
        
        const statusEl = document.getElementById('status-message');
        if (statusEl) {
            statusEl.textContent = `Added ${name}!`;
            statusEl.classList.remove('hidden');
            setTimeout(() => statusEl.classList.add('hidden'), 2000);
        }
    } catch (e) { console.error("Quick Add Error:", e); }
};

/**
 * TRANSLATION LOGIC
 */
async function autoTranslateFoods() {
    const savedLang = localStorage.getItem('preferredLang');
    if (!savedLang || savedLang === "English" || !geminiApiKey) return;

    const titles = document.querySelectorAll('.item-title');
    const descs = document.querySelectorAll('.item-description');
    const headers = document.querySelectorAll('.subcategory-title, .category-main-title');
    
    const elements = [...Array.from(titles), ...Array.from(descs), ...Array.from(headers)];
    const textsToTranslate = elements.map(el => el.innerText);

    const systemPrompt = `Professional restaurant translator. Translate to ${savedLang}. Keep 'Hinava', 'Pinasakan', 'Bambangan' original. Return ONLY JSON array.`;

    try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro-preview-09-2025:generateContent?key=${geminiApiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: JSON.stringify(textsToTranslate) }] }],
                systemInstruction: { parts: [{ text: systemPrompt }] },
                generationConfig: { responseMimeType: "application/json" }
            })
        });

        const result = await response.json();
        const translatedArray = JSON.parse(result.candidates[0].content.parts[0].text);
        elements.forEach((el, index) => { if (translatedArray[index]) el.innerText = translatedArray[index]; });
    } catch (err) { console.error(err); }
}

async function init() {
    try {
        const userCred = await signInAnonymously(auth);
        userId = userCred.user.uid;

        // Wire up the search input on the foods page for real-time filtering
        const pageSearchInput = document.querySelector('.search-input');
        if (pageSearchInput) {
            pageSearchInput.addEventListener('input', applyFilters);
        }

        startRealTimeMenu();
    } catch (error) { console.error(error); }
}

init();