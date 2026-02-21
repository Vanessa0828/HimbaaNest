// --- Imports from Firebase CDN ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, onSnapshot, query, doc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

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
const geminiApiKey = "AIzaSyDSk2hNYwD3nOrbll3nwm6jeoSKlcXaDFQ"; 

// --- SEARCH & FILTER METADATA (Synced with Seeder v2.5) ---
// Defines which traits belong to which category card
const CATEGORY_TAGS = {
    'foods': ['sabah', 'vegetarian', 'spicy', 'authentic', 'main', 'promotions', 'recommended', 'new'],
    'drinks': ['sabah', 'cold', 'hot', 'refreshing', 'vegetarian', 'promotions', 'recommended', 'new'],
    'addons': ['sabah', 'vegetarian', 'extra', 'side', 'spicy', 'promotions', 'recommended', 'new']
};

// Defines which search words belong to which category card
const SEARCH_KEYWORDS = {
    'foods': [
        'hinava', 'pinasakan', 'bambangan', 'ayam', 'chicken', 'beef', 'sapi', 'sinalau', 'bakas', 'smoked', 
        'noodles', 'tuaran', 'ngiu chap', 'ambuyat', 'rice', 'meat', 'bosou', 'ikan', 'dusun', 'veggie', 'vegetable'
    ],
    'drinks': [
        'tenom', 'coffee', 'kopi', 'teh', 'tarik', 'c', 'special', 'kit chai', 'ping', 'milo', 'dinosaur', 
        'mango', 'juice', 'bandung', 'soda', 'rose', 'coconut', 'abc', 'cendol', 'gula melaka', 'ginger', 'lime', 'avocado'
    ],
    'addons': [
        'rice', 'nasi', 'egg', 'telur', 'fried', 'sambal', 'chili', 'paste', 'tuhau', 'ginger', 'salted fish', 
        'ikan masin', 'bambangan', 'slices', 'tempeh', 'soybean', 'extra', 'side', 'add'
    ]
};

/**
 * FEATURE: Search Logic
 * Filters the hub category cards and saves the query for deep filtering on the sub-pages.
 */
function handleSearch(queryText) {
    const term = queryText.toLowerCase().trim();
    localStorage.setItem('activeMenuSearch', term); // Save query for sub-pages

    const categories = document.querySelectorAll('.category-item');

    categories.forEach(item => {
        const catId = item.dataset.category;
        // Check if the card title itself matches (e.g. "Foods")
        const title = item.querySelector('.category-title').innerText.toLowerCase();
        // Check against our keyword dictionary
        const keywords = SEARCH_KEYWORDS[catId] || [];
        
        const matchesTitle = title.includes(term);
        const matchesKeywords = keywords.some(k => k.includes(term));

        if (term === "" || matchesTitle || matchesKeywords) {
            item.classList.remove('hidden');
            setTimeout(() => {
                item.style.opacity = '1';
                item.style.transform = 'scale(1)';
            }, 10);
        } else {
            item.style.opacity = '0';
            item.style.transform = 'scale(0.95)';
            // Hide after animation
            setTimeout(() => { 
                if(item.style.opacity === '0') item.classList.add('hidden'); 
            }, 300);
        }
    });
}

/**
 * FEATURE: Trait Filter Logic
 * Filters hub categories based on tags (e.g. "Vegetarian" shows Foods/Drinks/Addons that have veg options)
 */
function applyTraitFilter(trait) {
    // Save the trait choice so sub-pages know what to filter
    localStorage.setItem('activeMenuTrait', trait);

    const categories = document.querySelectorAll('.category-item');

    categories.forEach(item => {
        const catId = item.dataset.category;
        const tags = CATEGORY_TAGS[catId] || [];

        // Show if 'all' is selected or if the category contains that trait
        if (trait === 'all' || tags.includes(trait)) {
            item.classList.remove('hidden');
            setTimeout(() => {
                item.style.opacity = '1';
                item.style.transform = 'scale(1)';
            }, 10);
        } else {
            item.style.opacity = '0';
            item.style.transform = 'scale(0.95)';
            setTimeout(() => { 
                if(item.style.opacity === '0') item.classList.add('hidden'); 
            }, 300);
        }
    });
}

/**
 * AI ANALYST: Calculates the most ordered item from archives
 */
function runMonthlySalesAnalysis() {
    const archivesRef = collection(db, 'artifacts', appId, 'public', 'data', 'archives');
    const loader = document.getElementById('ai-loader');
    const card = document.getElementById('top-pick-card');

    onSnapshot(archivesRef, (snapshot) => {
        const archives = snapshot.docs.map(d => d.data());
        
        if (archives.length === 0) {
            if(loader) loader.style.display = 'none';
            return; // No data yet
        }

        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        const salesTally = {};
        const itemInfoMap = {};

        // Tally up items from this month's orders
        archives.forEach(order => {
            const time = order.archivedAt?.seconds * 1000 || 0;
            if (time >= startOfMonth) {
                Object.values(order.items || {}).forEach(item => {
                    salesTally[item.itemId] = (salesTally[item.itemId] || 0) + (item.quantity || 1);
                    if (!itemInfoMap[item.itemId]) itemInfoMap[item.itemId] = item;
                });
            }
        });

        // Find winner
        let winnerId = null;
        let maxQty = 0;
        for (const id in salesTally) {
            if (salesTally[id] > maxQty) {
                maxQty = salesTally[id];
                winnerId = id;
            }
        }

        if (winnerId && card) {
            const winner = itemInfoMap[winnerId];
            const nameEl = document.getElementById('top-pick-name');
            const priceEl = document.getElementById('top-pick-price');
            const descEl = document.getElementById('top-pick-desc');
            const imgEl = document.getElementById('top-pick-img');

            if(nameEl) nameEl.textContent = winner.name;
            if(priceEl) priceEl.textContent = `RM ${parseFloat(winner.price).toFixed(2)}`;
            if(descEl) descEl.textContent = "The community's favorite pick this month!";
            if(imgEl) imgEl.src = winner.image_url;
            
            card.onclick = () => window.location.href = `product_detail.html?id=${winnerId}`;
            
            if(loader) loader.style.display = 'none';
            card.style.display = 'flex';
            
            // Translate the new dynamic content
            autoTranslateUI();
        } else {
            if(loader) loader.style.display = 'none';
        }
    });
}

/**
 * TRANSLATION LOGIC
 */
async function autoTranslateUI() {
    const savedLang = localStorage.getItem('preferredLang');
    const toast = document.getElementById('translation-toast');
    const contentArea = document.getElementById('translatable-content');

    if (!savedLang || savedLang === "English" || !geminiApiKey) return;

    if (toast) { toast.style.display = 'block'; toast.textContent = `Translating to ${savedLang}...`; }
    if (contentArea) contentArea.classList.add('translation-loading');

    const elements = document.querySelectorAll('.category-title, .recommendation-header, .seller-name, .seller-description, .status-label, .filter-btn, .seller-tag');
    const textsToTranslate = Array.from(elements).map(el => el.innerText);

    const systemPrompt = `Translate these strings to ${savedLang}. Keep 'HimbaaNest' and Sabah food names original. Return ONLY a valid JSON array of strings.`;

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
    } catch (err) { console.error("Translation Error:", err); } 
    finally { 
        if (contentArea) contentArea.classList.remove('translation-loading'); 
        if (toast) setTimeout(() => toast.style.display = 'none', 2000); 
    }
}

/**
 * LIVE ORDER TRACKER
 */
function startLiveTracker(uid) {
    const dock = document.getElementById('live-status-dock');
    const statusText = document.getElementById('dock-status-text');
    if (!dock || !statusText) return;

    const tableNum = localStorage.getItem('tableNumber') || "??";
    const cartRef = collection(db, 'artifacts', appId, 'users', uid, 'cart');

    onSnapshot(cartRef, (snapshot) => {
        const carts = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        const activeOrders = carts.filter(c => c.status && c.status !== 'completed' && c.status !== 'active' && c.id !== 'current');
        
        if (activeOrders.length > 0) {
            activeOrders.sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
            const latest = activeOrders[0];
            const statusLabel = latest.status.charAt(0).toUpperCase() + latest.status.slice(1);
            dock.classList.remove('hidden');
            statusText.textContent = `Table ${tableNum}: ${statusLabel}...`;
        } else {
            dock.classList.add('hidden');
        }
    });
}

// --- INITIALIZATION ---
async function init() {
    try {
        onAuthStateChanged(auth, async (user) => {
            if (!user) {
                const userCred = await signInAnonymously(auth);
                userId = userCred.user.uid;
            } else {
                userId = user.uid;
            }
            startLiveTracker(userId);
        });

        runMonthlySalesAnalysis();
        await autoTranslateUI();

        // 1. Setup Search Event
        const searchInput = document.getElementById('main-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => handleSearch(e.target.value));
        }

        // 2. Setup Filter Button Events
        const filterBar = document.getElementById('filter-bar');
        if (filterBar) {
            filterBar.onclick = (e) => {
                const btn = e.target.closest('.filter-btn');
                if (!btn) return;
                
                // Toggle UI Active Class
                document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');

                // Filter logic
                const trait = btn.dataset.filter;
                applyTraitFilter(trait);
            };
        }

        // 3. Reset filters if returning from sub-page without 'preserve' flag
        const urlParams = new URLSearchParams(window.location.search);
        if(!urlParams.get('preserve')) {
            localStorage.removeItem('activeMenuTrait');
            localStorage.removeItem('activeMenuSearch');
        }

    } catch (error) { 
        console.error("E-Menu Lifecycle Error:", error); 
    }
}

window.onload = init;