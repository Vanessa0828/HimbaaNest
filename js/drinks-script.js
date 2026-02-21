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

// --- Firebase Initialization ---
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
let userId = null;
let allDrinkItems = []; // Local cache for instant searching/filtering

// NOTE FOR VS CODE: Paste your Gemini API Key here to enable persistent translation locally
const geminiApiKey = "AIzaSyDSk2hNYwD3nOrbll3nwm6jeoSKlcXaDFQ"; 

/**
 * FEATURE: Local Filtering Logic
 * Combines category, global search query, local search query, and trait selection.
 */
function applyFilters() {
    const searchQuery = (localStorage.getItem('activeMenuSearch') || "").toLowerCase();
    const activeTrait = localStorage.getItem('activeMenuTrait') || "all";
    const pageSearchValue = document.querySelector('.search-input')?.value.toLowerCase() || "";

    // Priority: Use the search bar on this page if it has text, otherwise use the global query from E-Menu
    const finalSearchTerm = pageSearchValue || searchQuery;

    const filtered = allDrinkItems.filter(item => {
        const matchesSearch = item.name.toLowerCase().includes(finalSearchTerm) || 
                              (item.description && item.description.toLowerCase().includes(finalSearchTerm));
        
        const matchesTrait = (activeTrait === "all") || (item.traits && item.traits.includes(activeTrait));

        return matchesSearch && matchesTrait;
    });

    // Recategorize for the UI
    const hotDrinks = filtered.filter(d => 
        d.drinkType === 'hot' || 
        (d.drinkType === undefined && d.name.toLowerCase().includes('hot'))
    );
    
    const coldDrinks = filtered.filter(d => 
        d.drinkType === 'cold' || 
        (d.drinkType === undefined && !d.name.toLowerCase().includes('hot'))
    );

    renderCategorizedDrinks(hotDrinks, coldDrinks);
}

/**
 * UI RENDERER: Updates the two drink containers
 */
function renderCategorizedDrinks(hot, cold) {
    const hotList = document.getElementById('hot-drinks-list');
    const coldList = document.getElementById('cold-drinks-list');
    
    if (!hotList || !coldList) return;

    if (hot.length === 0 && cold.length === 0) {
        hotList.innerHTML = `
            <div class="text-center py-10 opacity-40 col-span-full">
                <i class="fas fa-search-minus text-2xl mb-2"></i>
                <p class="italic text-xs font-bold">No matching drinks found.</p>
            </div>`;
        coldList.innerHTML = '';
        return;
    }

    const generateItemHTML = (item) => {
        const isAvailable = item.available !== false;
        
        // Generate Trait Badges
        const traitHtml = (item.traits || []).map(t => {
            if (t === 'vegetarian') return `<span style="color:#2e7d32; font-size:9px; margin-right:6px;"><i class="fas fa-leaf"></i> Veg</span>`;
            if (t === 'spicy') return `<span style="color:#e11d48; font-size:9px; margin-right:6px;"><i class="fas fa-fire-alt"></i> Spicy</span>`;
            if (t === 'sabah') return `<span style="color:#795548; font-size:9px; margin-right:6px;"><i class="fas fa-sun"></i> Sabah</span>`;
            return '';
        }).join('');

        return `
            <div class="menu-item ${isAvailable ? '' : 'sold-out-tint'}" 
                 onclick="${isAvailable ? `window.location.href='product_detail.html?id=${item.id}'` : ''}">
                
                <div class="item-image-container" style="position: relative;">
                    <img src="${item.image_url}" alt="${item.name}" 
                         class="item-image" 
                         style="${isAvailable ? '' : 'filter: grayscale(1); opacity: 0.5;'}"
                         onerror="this.src='https://placehold.co/100x100?text=Drink'">
                    
                    ${!isAvailable ? `<div style="position: absolute; inset: 0; background: rgba(0,0,0,0.2); display: flex; align-items: center; justify-content: center; z-index: 10;"><span style="background: #ef4444; color: white; font-size: 9px; font-weight: 900; padding: 4px 10px; border-radius: 50px; text-transform: uppercase; border: 1px solid white;">SOLD OUT</span></div>` : ''}
                </div>

                <div class="item-details" style="${isAvailable ? '' : 'opacity: 0.6;'}">
                    <h3 class="item-title">${item.name}</h3>
                    <div style="margin-top: 2px; display: flex; flex-wrap: wrap;">${traitHtml}</div>
                    <p class="item-description">${item.description || 'Refreshing Sabahan favorite.'}</p>
                    <div class="item-footer">
                        <span class="item-price" style="${isAvailable ? '' : 'text-decoration: line-through; color: #ef4444;'}">RM ${parseFloat(item.price).toFixed(2)}</span>
                        ${isAvailable ? `
                            <button class="add-btn" onclick="quickAdd(event, '${item.id}', '${item.name}', ${item.price}, '${item.image_url}')">
                                <i class="fas fa-plus"></i>
                            </button>` : `<span style="font-size: 10px; font-weight: 800; color: #ef4444;">Not Available</span>`}
                    </div>
                </div>
            </div><hr class="item-divider">`;
    };

    hotList.innerHTML = hot.length > 0 ? hot.map(generateItemHTML).join('') : '<p class="text-center py-6 opacity-30 text-xs italic">No matching hot brews.</p>';
    coldList.innerHTML = cold.length > 0 ? cold.map(generateItemHTML).join('') : '<p class="text-center py-6 opacity-30 text-xs italic">No matching chilled drinks.</p>';

    autoTranslateDrinks();
}

/**
 * CORE: Listen to the Database in Real-Time
 */
function startRealTimeMenu() {
    const menuRef = collection(db, 'artifacts', appId, 'public', 'data', 'menu_items');
    
    onSnapshot(menuRef, (snapshot) => {
        const items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        
        // Filter strictly to "Drinks"
        allDrinkItems = items.filter(i => {
            const cat = (i.category || '').toLowerCase();
            const path = (i.base_path || '').toLowerCase();
            return cat.includes('drink') || path.includes('drink');
        });

        applyFilters();
    }, (error) => {
        console.error("Firestore Listen Error:", error);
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
                image_url: img, quantity: (cartItems[itemId]?.quantity || 0) + 1,
                addedAt: serverTimestamp()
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
async function autoTranslateDrinks() {
    const savedLang = localStorage.getItem('preferredLang');
    if (!savedLang || savedLang === "English" || !geminiApiKey) return;

    const titles = document.querySelectorAll('.item-title');
    const descs = document.querySelectorAll('.item-description');
    const subheaders = document.querySelectorAll('.subcategory-title');
    const mainHeader = document.querySelector('.category-main-title');

    const elements = [...Array.from(titles), ...Array.from(descs), ...Array.from(subheaders), mainHeader].filter(el => el);
    const textsToTranslate = elements.map(el => el.innerText);

    const systemPrompt = `Professional restaurant translator. Translate to ${savedLang}. Keep local drink names like 'Kit Chai', 'Tenom', 'Teh C' original. Return ONLY JSON array.`;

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

/**
 * INITIALIZATION
 */
async function init() {
    try {
        const userCred = await signInAnonymously(auth);
        userId = userCred.user.uid;

        // Wire up the search input on the drinks page for real-time filtering
        const pageSearchInput = document.querySelector('.search-input');
        if (pageSearchInput) {
            pageSearchInput.addEventListener('input', applyFilters);
        }

        startRealTimeMenu();
    } catch (error) { 
        console.error("Firebase connection failed:", error); 
    }
}

init();