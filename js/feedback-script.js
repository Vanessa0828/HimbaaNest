// --- Imports from Firebase CDN ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// --- Configuration (HimbaaNest Local Test) ---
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

// --- Initialization ---
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

let userId = null;
let selectedRating = 0;
let selectedTags = [];

// Shared Product Dictionary for UI context mapping
const PRODUCT_MAP = {
    'sabah_hinava': { name: 'Hinava Ginappan', img: 'assets/images/food-hinava.jpg' },
    'sabah_pinasakan': { name: 'Pinasakan Sada', img: 'assets/images/food-pinasakan.jpg' },
    'ayam_bambangan': { name: 'Ayam Bambangan', img: 'assets/images/food-bambangan.jpg' },
    'tuaran_mee': { name: 'Tuaran Mee', img: 'assets/images/food-tuaran-mee.jpg' },
    'ngiu_chap': { name: 'Sabah Ngiu Chap', img: 'assets/images/food-ngiu-chap.jpg' },
    'sabah_ambuyat': { name: 'Ambuyat Set', img: 'assets/images/food-ambuyat.jpg' },
    'smoked_chicken': { name: 'Smoked Chicken', img: 'assets/images/smoked-chicken.jpg' },
    'teh_c_special': { name: 'Teh C Special', img: 'assets/images/drink-teh-c.jpg' },
    'kitchai_ping': { name: 'Kit Chai Ping', img: 'assets/images/drink-kitchai.jpg' },
    'hot_coffee': { name: 'Tenom Kopi (Hot)', img: 'assets/images/drink-hot-coffee.jpg' }
};

// --- DOM ELEMENTS ---
const starIcons = document.querySelectorAll('.star-icon');
const feedbackForm = document.getElementById('feedback-form');
const reviewTextArea = document.getElementById('review-text');
const charCountDisplay = document.getElementById('char-count');
const statusMsg = document.getElementById('status-message');
const ratingLabel = document.getElementById('rating-text');

/**
 * UI: Handle Star Interaction
 */
starIcons.forEach(star => {
    star.onclick = () => {
        selectedRating = parseInt(star.dataset.value);
        updateStarsUI();
    };
});

function updateStarsUI() {
    const moods = ["Poor", "Fair", "Good", "Great!", "Excellent!"];
    if (ratingLabel) {
        ratingLabel.textContent = moods[selectedRating - 1] || "Tap a star to rate";
        ratingLabel.style.color = selectedRating > 0 ? "var(--color-forest-green)" : "#888";
    }

    starIcons.forEach(s => {
        const val = parseInt(s.dataset.value);
        if (val <= selectedRating) {
            s.classList.replace('far', 'fas');
            s.classList.add('filled');
            s.style.color = "#FFC107";
        } else {
            s.classList.replace('fas', 'far');
            s.classList.remove('filled');
            s.style.color = "#ccc";
        }
    });
}

/**
 * UI: Handle Quick Tag Selection
 */
document.querySelectorAll('.feedback-tag').forEach(tagBtn => {
    tagBtn.onclick = () => {
        const tag = tagBtn.dataset.tag;
        if (selectedTags.includes(tag)) {
            selectedTags = selectedTags.filter(t => t !== tag);
            tagBtn.classList.remove('selected');
        } else {
            selectedTags.push(tag);
            tagBtn.classList.add('selected');
        }
    };
});

/**
 * ACTION: Submit Feedback to Firestore
 */
feedbackForm.onsubmit = async (e) => {
    e.preventDefault();

    if (selectedRating === 0) {
        showStatus("Please choose a star rating.", true);
        return;
    }

    const submitBtn = document.getElementById('submit-feedback-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = "Processing...";

    const productId = new URLSearchParams(window.location.search).get('id');
    const tableNum = localStorage.getItem('tableNumber') || "??";

    const payload = {
        productId: productId,
        userId: userId,
        tableNumber: tableNum,
        rating: selectedRating,
        tags: selectedTags,
        comment: reviewTextArea.value.trim(),
        timestamp: serverTimestamp()
    };

    try {
        const feedbackRef = collection(db, 'artifacts', appId, 'public', 'data', 'feedback');
        await addDoc(feedbackRef, payload);
        
        showStatus("Feedback received. Thank you!");
        
        // Return to the product detail page after completion
        setTimeout(() => {
            window.location.href = `product_detail.html?id=${productId}`;
        }, 2000);

    } catch (err) {
        console.error("Firestore Error:", err);
        showStatus("Failed to submit. Try again later.", true);
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit Feedback";
    }
};

/**
 * UI: Utility to show status toast
 */
function showStatus(msg, isError = false) {
    if (!statusMsg) return;
    statusMsg.textContent = msg;
    statusMsg.classList.remove('hidden', 'error');
    if (isError) statusMsg.classList.add('error');
    statusMsg.style.opacity = "1";
    setTimeout(() => { 
        statusMsg.style.opacity = "0";
        statusMsg.classList.add('hidden'); 
    }, 3000);
}

/**
 * INITIALIZATION
 */
async function init() {
    try {
        const userCred = await signInAnonymously(auth);
        userId = userCred.user.uid;

        const pid = new URLSearchParams(window.location.search).get('id');
        if (pid) {
            // Setup dynamic back navigation
            const backBtn = document.getElementById('back-to-product-btn');
            if (backBtn) backBtn.href = `product_detail.html?id=${pid}`;
            
            // Populate visual context
            const info = PRODUCT_MAP[pid];
            if (info) {
                const nameEl = document.getElementById('product-name');
                const imgEl = document.getElementById('product-img');
                if (nameEl) nameEl.textContent = info.name;
                if (imgEl) imgEl.src = info.img;
            }
        }

        // Live text length monitoring
        if (reviewTextArea && charCountDisplay) {
            reviewTextArea.oninput = () => {
                const count = reviewTextArea.value.length;
                charCountDisplay.textContent = `${count}/300 characters`;
                charCountDisplay.style.color = count >= 280 ? "#ef4444" : "#888";
            };
        }

    } catch (err) {
        console.error("Auth Failure:", err);
    }
}

window.onload = init;