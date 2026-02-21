// --- Imports from Firebase CDN ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, collection, onSnapshot, updateDoc, setDoc, deleteField, serverTimestamp, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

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
let currentCartData = null; 
let allMenuItems = []; // Cached to categorize items on the fly
let previousStatuses = {}; // State tracker for served notification popup
const SERVICE_FEE_PER_BATCH = 5.00;

// NOTE FOR VS CODE: Paste your Gemini API Key here to enable persistent translation locally
const geminiApiKey = "AIzaSyDSk2hNYwD3nOrbll3nwm6jeoSKlcXaDFQ"; 

/**
 * TRANSLATION PERSISTENCE LOGIC
 */
async function autoTranslateCart() {
    const savedLang = localStorage.getItem('preferredLang');
    if (!savedLang || savedLang === "English" || !geminiApiKey) return;

    const labels = document.querySelectorAll('.cart-page-title, .batch-section-title, .summary-label, .checkout-btn, .resit-cat-label');
    const elements = Array.from(labels);
    const textsToTranslate = elements.map(el => el.innerText);

    const systemPrompt = `Translate these checkout strings to ${savedLang}. Keep 'HimbaaNest' and Sabah food names original. Return ONLY a valid JSON array of strings.`;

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
    } catch (e) { console.error("Translation Error:", e); }
}

/**
 * UI: Shows status toast notification
 */
function showStatus(message, isError = false) {
    const statusEl = document.getElementById('status-message');
    if (statusEl) {
        statusEl.textContent = message;
        statusEl.classList.remove('hidden', 'error');
        if (isError) statusEl.classList.add('error');
        statusEl.style.opacity = "1";
        setTimeout(() => { statusEl.style.opacity = "0"; statusEl.classList.add('hidden'); }, 3000);
    }
}

/**
 * CRUD: Update Item Quantity
 */
window.updateQty = async (id, q) => {
    const ref = doc(db, 'artifacts', appId, 'users', userId, 'cart', 'current');
    if (q < 1) await updateDoc(ref, { [`items.${id}`]: deleteField() });
    else await updateDoc(ref, { [`items.${id}.quantity`]: q });
};

/**
 * UI RENDERER: Renders the active unplaced basket
 */
function renderCurrentBasket(itemsMap) {
    const container = document.getElementById('cart-item-list');
    const subtotalEl = document.getElementById('subtotal-val');
    const totalEl = document.getElementById('total-payment');
    const items = Object.values(itemsMap || {});
    
    if (items.length === 0) {
        container.innerHTML = `<div class="cart-empty-message"><i class="fas fa-shopping-basket"></i><p>Your basket is empty.</p></div>`;
        subtotalEl.textContent = "RM 0.00";
        totalEl.textContent = "RM 0.00";
        return;
    }

    let subtotal = 0;
    container.innerHTML = items.map(item => {
        subtotal += item.price * item.quantity;
        return `
            <div class="cart-item-row-container" style="display:flex; align-items:center; padding: 15px 5vw; gap: 15px; border-bottom: 1px solid #f0f0f0;">
                <div class="item-details" style="flex-grow:1;">
                    <h4 style="margin:0; font-size:15px; font-weight:700;">${item.name}</h4>
                    <p style="margin:2px 0 0 0; color:var(--color-sabah-earth); font-size:12px; font-weight:700;">RM ${item.price.toFixed(2)}</p>
                </div>
                <div style="display:flex; align-items:center; background:#E8F5E9; border-radius:20px; padding:4px 10px; gap:10px; border:1px solid #A5D6A7;">
                    <button onclick="updateQty('${item.itemId}', ${item.quantity - 1})" style="border:none; background:none; color:#388E3C; cursor:pointer;"><i class="fas fa-minus"></i></button>
                    <span style="font-weight:800; font-size:14px; min-width:15px; text-align:center;">${item.quantity}</span>
                    <button onclick="updateQty('${item.itemId}', ${item.quantity + 1})" style="border:none; background:none; color:#388E3C; cursor:pointer;"><i class="fas fa-plus"></i></button>
                </div>
            </div>`;
    }).join('');

    subtotalEl.textContent = `RM ${subtotal.toFixed(2)}`;
    totalEl.textContent = `RM ${(subtotal + SERVICE_FEE_PER_BATCH).toFixed(2)}`;
}

/**
 * UI RENDERER: Renders Categorized Receipts for Sent Orders
 */
function renderHistoryReceipts(batches) {
    const section = document.getElementById('kitchen-batches-section');
    const container = document.getElementById('kitchen-batches-list');
    const grandTotalEl = document.getElementById('grand-total-val');
    
    const activeBatches = batches.filter(b => b.status && b.id !== 'current');

    if (activeBatches.length === 0) {
        section.classList.add('hidden');
        grandTotalEl.textContent = "RM 0.00";
        return;
    }

    section.classList.remove('hidden');
    activeBatches.sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));

    let tableGrandTotal = 0;

    container.innerHTML = activeBatches.map(batch => {
        const items = Object.values(batch.items || {});
        const status = batch.status || 'pending';
        const timestamp = batch.updatedAt ? new Date(batch.updatedAt.seconds * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : 'Recently';

        // Served Alert Trigger
        if (status === 'completed' && previousStatuses[batch.id] && previousStatuses[batch.id] !== 'completed') {
            const modal = document.getElementById('served-modal-overlay');
            if (modal) {
                modal.style.display = 'flex';
                new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3').play().catch(()=>{});
            }
        }
        previousStatuses[batch.id] = status;

        // Grouping items by category metadata
        const grouped = { 'Foods': [], 'Drinks': [], 'Add-ons': [], 'Other': [] };
        items.forEach(item => {
            const meta = allMenuItems.find(m => m.id === item.itemId);
            let cat = 'Other';
            if (meta) {
                const c = (meta.category || meta.base_path || "").toLowerCase();
                if (c.includes('food')) cat = 'Foods';
                else if (c.includes('drink')) cat = 'Drinks';
                else if (c.includes('addon') || c.includes('extra')) cat = 'Add-ons';
            }
            grouped[cat].push(item);
        });

        let receiptBody = '';
        ['Foods', 'Drinks', 'Add-ons', 'Other'].forEach(catName => {
            if (grouped[catName].length > 0) {
                receiptBody += `
                    <div style="margin-bottom: 8px;">
                        <span class="resit-cat-label">${catName}</span>
                        ${grouped[catName].map(i => `
                            <div class="resit-item-row">
                                <span>${i.quantity}x ${i.name}</span>
                                <span>RM ${(i.price * i.quantity).toFixed(2)}</span>
                            </div>
                        `).join('')}
                    </div>`;
            }
        });

        const subtotal = items.reduce((s, i) => s + (i.price * i.quantity), 0);
        const batchTotal = subtotal + SERVICE_FEE_PER_BATCH;
        tableGrandTotal += batchTotal;

        return `
            <div class="batch-order-card ${status === 'completed' ? 'batch-status-completed' : ''}">
                <div class="batch-meta">
                    <div>
                        <p style="font-size:8px; font-weight:900; color:#aaa; margin:0; text-transform:uppercase;">Resit ID: #${batch.id.slice(-6).toUpperCase()}</p>
                        <p style="font-size:10px; font-weight:700; color:#666; margin:0;">${timestamp}</p>
                    </div>
                    <span class="batch-badge batch-status-${status}">${status}</span>
                </div>

                <div class="resit-body">${receiptBody}</div>
                <div class="resit-divider"></div>
                
                <div class="resit-footer">
                    <div style="display:flex; justify-content:space-between; opacity:0.6; margin-bottom:2px;">
                        <span>Subtotal</span><span>RM ${subtotal.toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; opacity:0.6; margin-bottom:4px;">
                        <span>Service Fee</span><span>RM 5.00</span>
                    </div>
                    <div class="resit-total-line">
                        <span>Receipt Total</span><span>RM ${batchTotal.toFixed(2)}</span>
                    </div>
                </div>
                <p style="text-align:center; font-size:7px; color:#ccc; margin:10px 0 0 0; letter-spacing:2px;">*** END OF RECEIPT ***</p>
            </div>`;
    }).join('');

    grandTotalEl.textContent = `RM ${tableGrandTotal.toFixed(2)}`;
    autoTranslateCart();
}

/**
 * INITIALIZATION
 */
async function initCart() {
    try {
        const userCred = await signInAnonymously(auth);
        userId = userCred.user.uid;
        const tableNum = localStorage.getItem('tableNumber') || "??";

        // 1. Fetch Master Menu for Categorization
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'menu_items'), (snap) => {
            allMenuItems = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        });

        // 2. Real-time Cart/History Sync
        const cartRef = collection(db, 'artifacts', appId, 'users', userId, 'cart');
        onSnapshot(cartRef, (snap) => {
            const allDocs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            const currentDoc = allDocs.find(d => d.id === 'current');
            
            renderCurrentBasket(currentDoc?.items || {});
            renderHistoryReceipts(allDocs);
        });

        // 3. Checkout Action
        document.getElementById('checkout-btn').onclick = async () => {
            const currentRef = doc(db, 'artifacts', appId, 'users', userId, 'cart', 'current');
            const snap = await getDoc(currentRef);
            
            if (!snap.exists() || Object.keys(snap.data().items || {}).length === 0) {
                showStatus("Basket is empty!", true);
                return;
            }

            const batchId = `order_${Date.now()}`;
            const payload = { 
                items: snap.data().items, userId, tableNumber: tableNum, 
                status: 'pending', updatedAt: serverTimestamp() 
            };

            try {
                await setDoc(doc(db, 'artifacts', appId, 'users', userId, 'cart', batchId), payload);
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'orders', batchId), payload);
                await setDoc(currentRef, { items: {}, status: 'active', updatedAt: serverTimestamp() }, { merge: true });
                showStatus("Sent to kitchen!");
            } catch (err) {
                console.error(err);
                showStatus("Checkout failed.", true);
            }
        };

    } catch (err) { console.error("Auth Init failed:", err); }
}

window.onload = initCart;