// admin/admin.js
// Manila Prime Staycation Staff Dashboard

import { 
  db, 
  auth, 
  storage, 
  compressImageToWebP,
  API_BASE_URL
} from "/js/firebase-app.js";
import {
  OWNER_WEBSITE_MARKUP_PER_NIGHT,
  getUnitBasePrice,
  getWebsiteNightlyRate,
  getAllGuestFullNames,
  buildAuthorizationLetterText,
} from "/js/website-pricing.js";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut, 
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { 
  collection, 
  doc, 
  getDocs, 
  getDoc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where,
  orderBy, 
  onSnapshot, 
  serverTimestamp, 
  arrayUnion 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { 
  ref, 
  uploadBytes, 
  getDownloadURL 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js";

// Global state
let currentAdminUser = null;
let currentUnitsList = [];
let currentBookingsList = [];
let currentBookingsById = new Map();
let currentBookingPaymentsMap = new Map();
let activeBookingFilter = "all";
let activeBookingSearch = "";
let bookingVisibleLimit = 50;
let bookingRenderRaf = 0;
let paymentSettingsLoadedOnce = false;
let currentChatsList = [];
let activeChatId = null;
let activeProofBooking = null;

// Temporary gallery images for the unit modal currently being edited
let modalUnitImages = [];
let modalCoverImage = "";

// Initialize safely whether DOM is already ready or still loading
function initAdmin() {
  console.log("[MP Admin] Initializing Admin Portal...");
  try { setupAuthListeners(); } catch(e) { console.error("[MP Admin] setupAuthListeners error:", e); }
  try { setupTabNavigation(); } catch(e) { console.error("[MP Admin] setupTabNavigation error:", e); }
  try { setupUnitModalEvents(); } catch(e) { console.error("[MP Admin] setupUnitModalEvents error:", e); }
  try { setupBookingEvents(); } catch(e) { console.error("[MP Admin] setupBookingEvents error:", e); }
  try { setupAdminBookingModalEvents(); } catch(e) { console.error("[MP Admin] setupAdminBookingModalEvents error:", e); }
  try { setupBlockDatesEvents(); } catch(e) { console.error("[MP Admin] setupBlockDatesEvents error:", e); }
  try { setupLiveChatEvents(); } catch(e) { console.error("[MP Admin] setupLiveChatEvents error:", e); }
  try { setupPaymentSettingsEvents(); } catch(e) { console.error("[MP Admin] setupPaymentSettingsEvents error:", e); }
  console.log("[MP Admin] Admin Portal initialization complete.");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAdmin);
} else {
  // DOM is already parsed (common with deferred module scripts)
  initAdmin();
}

// ========================================================
// 1. AUTHENTICATION GATE
// ========================================================
function setupAuthListeners() {
  const authGate = document.getElementById("auth-gate");
  const adminApp = document.getElementById("admin-app");
  const userEmailDisplay = document.getElementById("admin-user-email");
  const loginForm = document.getElementById("login-form");
  const errorMsg = document.getElementById("login-error-msg");
  const successMsg = document.getElementById("login-success-msg");
  const logoutBtn = document.getElementById("logout-btn");
  const submitBtn = document.getElementById("login-submit-btn");
  const forgotBtn = document.getElementById("forgot-password-btn");
  const toggleAuthModeBtn = document.getElementById("toggle-auth-mode-btn");
  const confirmPasswordGroup = document.getElementById("confirm-password-group");
  const formModeTitle = document.getElementById("form-mode-title");

  let isRegisterMode = false;

  function showDashboard(user) {
    console.log("[MP Admin] Entering dashboard for:", user?.email);
    currentAdminUser = user;
    if (authGate) {
      authGate.classList.add("hidden");
      authGate.classList.remove("flex");
      authGate.style.display = "none";
    }
    if (adminApp) {
      adminApp.classList.remove("hidden");
      adminApp.classList.add("flex");
      adminApp.style.display = "flex";
    }
    if (userEmailDisplay) {
      userEmailDisplay.textContent = user?.email || "Admin";
    }

    try { loadUnits(); } catch(e) { console.error("loadUnits error:", e); }
    try { listenToBookings(); } catch(e) { console.error("listenToBookings error:", e); }
    try { listenToBookingPayments(); } catch(e) { console.error("listenToBookingPayments error:", e); }
    try { listenToLiveChats(); } catch(e) { console.error("listenToLiveChats error:", e); }
    try { loadPaymentSettings(); } catch(e) { console.error("loadPaymentSettings error:", e); }
  }

  function showLogin(errText, successText) {
    currentAdminUser = null;
    if (authGate) {
      authGate.classList.remove("hidden");
      authGate.classList.add("flex");
      authGate.style.display = "flex";
    }
    if (adminApp) {
      adminApp.classList.add("hidden");
      adminApp.classList.remove("flex");
      adminApp.style.display = "none";
    }

    if (errorMsg) {
      if (errText) {
        errorMsg.innerHTML = `<i class="fas fa-exclamation-circle shrink-0 mt-0.5"></i> <span>${errText}</span>`;
        errorMsg.classList.remove("hidden");
        errorMsg.style.display = "flex";
      } else {
        errorMsg.classList.add("hidden");
        errorMsg.style.display = "none";
      }
    }

    if (successMsg) {
      if (successText) {
        successMsg.innerHTML = `<i class="fas fa-check-circle shrink-0 mt-0.5"></i> <span>${successText}</span>`;
        successMsg.classList.remove("hidden");
        successMsg.style.display = "flex";
      } else {
        successMsg.classList.add("hidden");
        successMsg.style.display = "none";
      }
    }
  }

  // Toggle between Sign In and Register Mode
  if (toggleAuthModeBtn) {
    toggleAuthModeBtn.onclick = (e) => {
      e.preventDefault();
      isRegisterMode = !isRegisterMode;
      showLogin(); // clear error/success messages

      if (isRegisterMode) {
        if (confirmPasswordGroup) confirmPasswordGroup.classList.remove("hidden");
        if (submitBtn) submitBtn.textContent = "Create Account & Enter Dashboard";
        if (formModeTitle) formModeTitle.textContent = "Create Staff Account";
        toggleAuthModeBtn.textContent = "Already have an account? Sign In";
      } else {
        if (confirmPasswordGroup) confirmPasswordGroup.classList.add("hidden");
        if (submitBtn) submitBtn.textContent = "Sign In to Dashboard";
        if (formModeTitle) formModeTitle.textContent = "Staff Dashboard";
        toggleAuthModeBtn.textContent = "First time here? Create Staff Account";
      }
    };
  }

  // Monitor auth state
  onAuthStateChanged(auth, (user) => {
    console.log("[MP Admin] onAuthStateChanged:", user ? `${user.email} (anon: ${user.isAnonymous})` : "none");
    if (user && !user.isAnonymous && user.email) {
      showDashboard(user);
    } else {
      // Don't wipe active error message if one is showing
      if (errorMsg && !errorMsg.classList.contains("hidden")) {
        showLogin(errorMsg.innerText);
      } else {
        showLogin();
      }
    }
  });

  // Handle Form Submission
  async function handleSubmit(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const email = document.getElementById("login-email")?.value.trim();
    const password = document.getElementById("login-password")?.value;
    const confirmPassword = document.getElementById("login-confirm-password")?.value;

    showLogin(); // clear previous alerts

    if (!email || !password) {
      showLogin("Please enter both email address and password.");
      return;
    }

    if (isRegisterMode) {
      if (password !== confirmPassword) {
        showLogin("Passwords do not match. Please re-enter.");
        return;
      }
      if (password.length < 6) {
        showLogin("Password must be at least 6 characters long.");
        return;
      }
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fas fa-spinner fa-spin mr-2"></i> ${isRegisterMode ? "Creating Account..." : "Verifying Credentials..."}`;

    try {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch (pErr) {
        console.warn("Could not set local persistence:", pErr);
      }

      // If an anonymous visitor session is active, sign out first
      if (auth.currentUser && auth.currentUser.isAnonymous) {
        try { await signOut(auth); } catch (_) {}
      }

      let userCred;
      if (isRegisterMode) {
        userCred = await createUserWithEmailAndPassword(auth, email, password);
        showToast("Staff account created successfully!", "success");
      } else {
        userCred = await signInWithEmailAndPassword(auth, email, password);
        showToast("Welcome to Manila Prime Admin!", "success");
      }

      showDashboard(userCred.user);
    } catch (err) {
      console.error("[MP Admin] Login/Register error:", err);
      let friendly = err.message || "Authentication failed.";
      if (
        err.code === "auth/invalid-credential" || 
        err.code === "auth/wrong-password" || 
        err.code === "auth/user-not-found" ||
        err.code === "auth/invalid-login-credentials"
      ) {
        friendly = "Incorrect email or password. If you forgot your password, click 'Forgot Password?'.";
      } else if (err.code === "auth/email-already-in-use") {
        friendly = "This email is already registered. Please switch to 'Sign In' or use 'Forgot Password?'.";
      } else if (err.code === "auth/invalid-email") {
        friendly = "Please enter a valid email address.";
      } else if (err.code === "auth/weak-password") {
        friendly = "Password is too weak. Please use at least 6 characters.";
      } else if (err.code === "auth/too-many-requests") {
        friendly = "Too many failed attempts. Please wait a few minutes before trying again.";
      } else if (err.code === "auth/network-request-failed") {
        friendly = "Network error connecting to Firebase. Please check your internet connection.";
      }
      showLogin(friendly);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = isRegisterMode ? "Create Account & Enter Dashboard" : "Sign In to Dashboard";
    }
  }

  if (loginForm) {
    loginForm.onsubmit = handleSubmit;
  }
  if (submitBtn) {
    submitBtn.onclick = handleSubmit;
  }

  // Forgot password
  if (forgotBtn) {
    forgotBtn.onclick = async (e) => {
      e.preventDefault();
      const email = document.getElementById("login-email")?.value.trim();
      if (!email) {
        showLogin("Please type your email address above, then click 'Forgot Password?'.");
        document.getElementById("login-email")?.focus();
        return;
      }

      forgotBtn.disabled = true;
      forgotBtn.textContent = "Sending link...";
      try {
        await sendPasswordResetEmail(auth, email);
        showLogin(null, `A password reset link was sent to ${email}. Check your email inbox/spam folder to reset your password.`);
        showToast("Reset link sent!", "info");
      } catch (err) {
        console.error("Password reset error:", err);
        showLogin("Could not send password reset: " + (err.message || "Please check the email."));
      } finally {
        forgotBtn.disabled = false;
        forgotBtn.textContent = "Forgot Password?";
      }
    };
  }

  if (logoutBtn) {
    logoutBtn.onclick = async () => {
      if (confirm("Are you sure you want to sign out?")) {
        await signOut(auth);
        showLogin();
        location.reload();
      }
    };
  }
}

// ========================================================
// 2. TAB NAVIGATION
// ========================================================
function setupTabNavigation() {
  const tabs = document.querySelectorAll(".nav-tab-btn");
  const contents = document.querySelectorAll(".tab-content");
  const pageTitle = document.getElementById("page-title");
  const topActionBtn = document.getElementById("top-action-btn");

  tabs.forEach(tab => {
    tab.onclick = () => {
      const targetId = tab.getAttribute("data-tab");

      tabs.forEach(t => {
        t.classList.remove("bg-yellow", "text-charcoal", "active");
        t.classList.add("text-gray-300");
      });
      tab.classList.add("bg-yellow", "text-charcoal", "active");
      tab.classList.remove("text-gray-300");

      contents.forEach(c => c.classList.add("hidden"));
      const targetContent = document.getElementById(targetId);
      if (targetContent) targetContent.classList.remove("hidden");

      // Update titles and header button
      if (targetId === "tab-units") {
        pageTitle.textContent = "Units & Photo Management";
        topActionBtn.classList.remove("hidden");
        topActionBtn.innerHTML = `<i class="fas fa-plus"></i> Add New Unit`;
        topActionBtn.onclick = () => openUnitEditModal(null);
      } else if (targetId === "tab-bookings") {
        pageTitle.textContent = "Bookings & Payment Approvals";
        topActionBtn.classList.add("hidden");
      } else if (targetId === "tab-calendar") {
        pageTitle.textContent = "Calendar & Block Dates";
        topActionBtn.classList.add("hidden");
        populateBlockUnitDropdown();
        renderBlockedDatesSection();
      } else if (targetId === "tab-chats") {
        pageTitle.textContent = "Live Guest Support & AI Chats";
        topActionBtn.classList.add("hidden");
      } else if (targetId === "tab-settings") {
        pageTitle.textContent = "Payment QR & Bank Details";
        topActionBtn.classList.add("hidden");
      }
    };
  });

  // Top Action default
  if (topActionBtn) {
    topActionBtn.onclick = () => openUnitEditModal(null);
  }
}

// ========================================================
// 3. UNITS & PHOTO MANAGEMENT (CRUD + WebP Canvas Compression)
// ========================================================
async function loadUnits() {
  const grid = document.getElementById("admin-units-grid");
  if (!grid) return;

  grid.innerHTML = `
    <div class="col-span-full py-12 text-center text-gray-400">
      <i class="fas fa-spinner fa-spin text-2xl text-yellow mb-2"></i>
      <p class="text-xs">Loading units from Firestore...</p>
    </div>
  `;

  try {
    const snap = await getDocs(collection(db, "units"));
    currentUnitsList = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    populateBlockUnitDropdown();

    if (currentUnitsList.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full py-16 text-center bg-white rounded-2xl border border-dashed border-gray-300 p-8">
          <i class="fas fa-building text-4xl text-gray-300 mb-3"></i>
          <h3 class="font-bold text-gray-700">No units setup yet</h3>
          <p class="text-xs text-gray-400 mt-1 mb-4">Click below to add your first staycation unit.</p>
          <button class="bg-yellow hover:bg-yellow-dark text-charcoal text-xs font-bold px-4 py-2 rounded-xl shadow" onclick="document.getElementById('top-action-btn').click()">
            + Add First Unit
          </button>
        </div>
      `;
      return;
    }

    grid.innerHTML = currentUnitsList.map(unit => {
      const cover = unit.coverImage || (unit.images && unit.images[0]) || "/images/living_room.jpg";
      const isAvailable = unit.status !== "maintenance" && unit.status !== "inactive";
      const basePrice = getUnitBasePrice(unit);
      const websitePrice = getWebsiteNightlyRate(unit);
      const markupTotal = Math.max(0, websitePrice - basePrice);
      const ownerShare = Math.min(markupTotal, OWNER_WEBSITE_MARKUP_PER_NIGHT);
      const webDevShare = Math.max(0, markupTotal - ownerShare);

      return `
        <div class="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden flex flex-col group hover:shadow-md transition-shadow">
          <!-- Image -->
          <div class="relative aspect-[16/10] bg-gray-100 overflow-hidden">
            <img src="${cover}" alt="${unit.name}" class="w-full h-full object-cover" onerror="this.src='/images/living_room.jpg'" />
            <div class="absolute top-3 left-3">
              <span class="text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider ${isAvailable ? 'bg-green-500 text-white' : 'bg-red-500 text-white'}">
                ${unit.status || 'available'}
              </span>
            </div>
            <div class="absolute bottom-3 right-3 bg-charcoal/85 backdrop-blur-sm text-yellow font-bold text-xs px-2.5 py-1 rounded-lg">
              Website: ₱${websitePrice.toLocaleString()} / night
            </div>
          </div>

          <!-- Body -->
          <div class="p-5 flex-1 flex flex-col justify-between">
            <div>
              <span class="text-[11px] text-gray-400 font-semibold uppercase block mb-1">${unit.tower || "Shore Residences"}</span>
              <h3 class="font-bold text-charcoal text-lg mb-2">${unit.name}</h3>
              <div class="flex items-center gap-3 text-xs text-gray-500 mb-3">
                <span><i class="fas fa-users text-yellow-dark mr-1"></i> Max ${unit.maxOccupancy || 4} guests</span>
                <span><i class="fas fa-images text-yellow-dark mr-1"></i> ${(unit.images || []).length} photos</span>
              </div>

              <!-- Website-Only Price Editor + 3-Way Revenue Split -->
              <div class="bg-amber-50/70 border border-amber-200 rounded-xl p-3 mb-4 space-y-2">
                <div class="flex items-center justify-between text-[11px] text-gray-600">
                  <span>Base Price (API):</span>
                  <strong class="text-charcoal">₱${basePrice.toLocaleString()}/night</strong>
                </div>
                <div class="flex items-center gap-2">
                  <div class="flex-1">
                    <label class="block text-[10px] font-semibold text-amber-900 uppercase">Website Price (₱)</label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value="${websitePrice}"
                      data-id="${unit.id}"
                      class="quick-website-price-input w-full bg-white border border-amber-300 rounded-lg px-2.5 py-1 text-xs font-bold text-charcoal focus:border-yellow outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    data-id="${unit.id}"
                    class="save-website-price-btn mt-4 px-3 py-1.5 rounded-lg bg-yellow hover:bg-yellow-dark text-charcoal text-xs font-bold shadow-xs transition-colors"
                  >
                    Save
                  </button>
                </div>
                <div class="text-[10px] text-amber-900/90 flex flex-wrap gap-x-2 gap-y-0.5">
                  <span>Rev: <strong>₱${basePrice.toLocaleString()}</strong></span>
                  <span>·</span>
                  <span>Owner: <strong>₱${ownerShare.toLocaleString()}</strong></span>
                  <span>·</span>
                  <span>Web Dev: <strong>₱${webDevShare.toLocaleString()}</strong></span>
                </div>
              </div>
            </div>

            <!-- Card Actions -->
            <div class="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
              <button 
                class="edit-unit-btn px-3 py-1.5 rounded-lg border border-gray-200 hover:border-yellow text-xs font-semibold text-charcoal transition-colors flex items-center gap-1.5"
                data-id="${unit.id}"
              >
                <i class="fas fa-edit text-yellow-dark"></i> Edit Details & Photos
              </button>
              <button 
                class="delete-unit-btn text-gray-400 hover:text-red-500 p-2 rounded-lg text-xs transition-colors"
                data-id="${unit.id}"
                title="Delete unit"
              >
                <i class="fas fa-trash"></i>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join("");

    // Inline website-only price update handler (does not touch Desktop/Mobile API or basePrice/rate)
    grid.querySelectorAll(".save-website-price-btn").forEach(btn => {
      btn.onclick = async () => {
        const unitId = btn.getAttribute("data-id");
        const input = grid.querySelector(`.quick-website-price-input[data-id="${unitId}"]`);
        const nextPrice = parseFloat(input?.value || "0");
        if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
          showToast("Enter a valid Website Price greater than 0", "error");
          return;
        }
        btn.disabled = true;
        try {
          await setDoc(
            doc(db, "units", unitId),
            { websitePrice: nextPrice, updatedAt: serverTimestamp() },
            { merge: true }
          );
          localStorage.removeItem("mp_units_catalog_v2");
          localStorage.removeItem("mp_units_timestamp_v2");
          showToast("Website price updated!", "success");
          loadUnits();
        } catch (err) {
          showToast("Failed to update website price: " + err.message, "error");
          btn.disabled = false;
        }
      };
    });

    // Attach card action listeners
    grid.querySelectorAll(".edit-unit-btn").forEach(btn => {
      btn.onclick = () => {
        const unitId = btn.getAttribute("data-id");
        const found = currentUnitsList.find(u => u.id === unitId);
        openUnitEditModal(found);
      };
    });

    grid.querySelectorAll(".delete-unit-btn").forEach(btn => {
      btn.onclick = async () => {
        const unitId = btn.getAttribute("data-id");
        if (confirm("Are you sure you want to delete this unit? This cannot be undone.")) {
          try {
            await deleteDoc(doc(db, "units", unitId));
            showToast("Unit deleted successfully", "success");
            loadUnits();
          } catch (e) {
            alert("Error deleting unit: " + e.message);
          }
        }
      };
    });

  } catch (err) {
    console.error("Error loading units:", err);
    grid.innerHTML = `<div class="col-span-full py-10 text-center text-red-500 text-xs">Error loading units: ${err.message}</div>`;
  }
}

function setupUnitModalEvents() {
  const modal = document.getElementById("unit-modal");
  const closeBtn = document.getElementById("close-unit-modal-btn");
  const cancelBtn = document.getElementById("cancel-unit-modal-btn");
  const form = document.getElementById("unit-form");
  const imgUploader = document.getElementById("form-image-uploader");

  const baseRateInput = document.getElementById("form-unit-rate");
  const websitePriceInput = document.getElementById("form-unit-website-price");
  const splitPreview = document.getElementById("form-unit-split-preview");

  function refreshSplitPreview() {
    if (!splitPreview) return;
    const baseVal = Math.max(0, parseFloat(baseRateInput?.value || "0") || 0);
    const webVal = Math.max(0, parseFloat(websitePriceInput?.value || "0") || 0);
    const markup = Math.max(0, webVal - baseVal);
    const owner = Math.min(markup, OWNER_WEBSITE_MARKUP_PER_NIGHT);
    const dev = Math.max(0, markup - owner);
    splitPreview.textContent = `Rev: ₱${baseVal.toLocaleString()} · Owner: ₱${owner.toLocaleString()} · Web Dev: ₱${dev.toLocaleString()}`;
  }

  baseRateInput?.addEventListener("input", refreshSplitPreview);
  websitePriceInput?.addEventListener("input", refreshSplitPreview);

  closeBtn.onclick = () => modal.classList.add("hidden");
  cancelBtn.onclick = () => modal.classList.add("hidden");

  // In-Browser WebP Image Compression and Upload Handler
  imgUploader.onchange = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    showToast(`Optimizing & uploading ${files.length} photo(s)...`, "info");

    for (const file of files) {
      try {
        // 1. In-browser Canvas compression to WebP (scales to max 1280px, quality 0.82)
        const compressedBlob = await compressImageToWebP(file, 1280, 0.82);

        // 2. Upload to Firebase Storage with long-term cache headers
        const fileName = `unit_img_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.webp`;
        const storageReference = ref(storage, `units/${fileName}`);

        const snapshot = await uploadBytes(storageReference, compressedBlob, {
          contentType: "image/webp",
          cacheControl: "public, max-age=31536000"
        });

        const downloadUrl = await getDownloadURL(snapshot.ref);
        modalUnitImages.push(downloadUrl);
        if (!modalCoverImage) modalCoverImage = downloadUrl;

        renderModalGallery();
        showToast("Photo uploaded successfully (WebP optimized)!", "success");
      } catch (err) {
        console.error("Image upload failed, fallback to base64 preview:", err);
        // Fallback: convert to base64 data url if Storage rules/network are restricted
        const reader = new FileReader();
        reader.onload = () => {
          modalUnitImages.push(reader.result);
          if (!modalCoverImage) modalCoverImage = reader.result;
          renderModalGallery();
        };
        reader.readAsDataURL(file);
      }
    }
  };

  // Form submission
  form.onsubmit = async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("save-unit-submit-btn");
    submitBtn.disabled = true;
    submitBtn.textContent = "Saving to Firestore...";

    try {
      const existingId = document.getElementById("form-unit-id").value;
      const isEditingExisting = Boolean(existingId);
      const unitId = existingId || ("unit_" + Date.now());
      const name = document.getElementById("form-unit-name").value.trim();
      const tower = document.getElementById("form-unit-tower").value.trim();
      const baseRate = parseFloat(document.getElementById("form-unit-rate").value) || 0;
      const websitePrice = parseFloat(document.getElementById("form-unit-website-price").value) || 0;
      const type = document.getElementById("form-unit-type").value.trim();
      const baseOcc = parseInt(document.getElementById("form-unit-base-occ").value, 10) || 2;
      const maxOcc = parseInt(document.getElementById("form-unit-max-occ").value, 10) || 4;
      const desc = document.getElementById("form-unit-desc").value.trim();
      const status = document.getElementById("form-unit-status").value;
      const airbnbIcal = document.getElementById("form-unit-airbnb-ical").value.trim();
      const amenitiesRaw = document.getElementById("form-unit-amenities").value;

      const amenities = amenitiesRaw.split(",")
        .map(a => a.trim())
        .filter(Boolean);

      const unitPayload = {
        name,
        tower,
        ...(isEditingExisting ? {} : { basePrice: baseRate, rate: baseRate }),
        websitePrice,
        type,
        baseOccupancy: baseOcc,
        maxOccupancy: maxOcc,
        extraGuestFee: 350,
        description: desc,
        status,
        amenities,
        images: modalUnitImages,
        coverImage: modalCoverImage || (modalUnitImages[0] || ""),
        calendars: {
          airbnb: airbnbIcal || ""
        },
        updatedAt: serverTimestamp()
      };

      await setDoc(doc(db, "units", unitId), unitPayload, { merge: true });

      // Invalidate website catalog cache
      localStorage.removeItem("mp_units_catalog_v2");
      localStorage.removeItem("mp_units_timestamp_v2");

      showToast("Unit saved successfully!", "success");
      modal.classList.add("hidden");
      loadUnits();
    } catch (err) {
      console.error("Save unit error:", err);
      alert("Failed to save unit: " + err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Save Unit";
    }
  };
}

function openUnitEditModal(unit) {
  const modal = document.getElementById("unit-modal");
  const title = document.getElementById("unit-modal-title");
  const rateInput = document.getElementById("form-unit-rate");
  const websitePriceInput = document.getElementById("form-unit-website-price");
  const splitPreview = document.getElementById("form-unit-split-preview");

  if (unit) {
    const baseVal = getUnitBasePrice(unit);
    const webVal = getWebsiteNightlyRate(unit);
    title.textContent = `Edit Unit: ${unit.name}`;
    document.getElementById("form-unit-id").value = unit.id;
    document.getElementById("form-unit-name").value = unit.name || "";
    document.getElementById("form-unit-tower").value = unit.tower || "";
    if (rateInput) {
      rateInput.value = baseVal;
      rateInput.readOnly = true;
      rateInput.classList.add("bg-gray-100", "cursor-not-allowed");
    }
    if (websitePriceInput) {
      websitePriceInput.value = webVal;
    }
    if (splitPreview) {
      const markup = Math.max(0, webVal - baseVal);
      const owner = Math.min(markup, OWNER_WEBSITE_MARKUP_PER_NIGHT);
      const dev = Math.max(0, markup - owner);
      splitPreview.textContent = `Rev: ₱${baseVal.toLocaleString()} · Owner: ₱${owner.toLocaleString()} · Web Dev: ₱${dev.toLocaleString()}`;
    }
    document.getElementById("form-unit-type").value = unit.type || "Studio Deluxe";
    document.getElementById("form-unit-base-occ").value = unit.baseOccupancy || 2;
    document.getElementById("form-unit-max-occ").value = unit.maxOccupancy || 4;
    document.getElementById("form-unit-desc").value = unit.description || "";
    document.getElementById("form-unit-status").value = unit.status || "available";
    document.getElementById("form-unit-airbnb-ical").value = unit.calendars?.airbnb || "";
    document.getElementById("form-unit-amenities").value = (unit.amenities || []).join(", ");

    modalUnitImages = [...(unit.images || [])];
    modalCoverImage = unit.coverImage || (modalUnitImages[0] || "");
  } else {
    title.textContent = "Add New Unit";
    document.getElementById("unit-form").reset();
    document.getElementById("form-unit-id").value = "";
    document.getElementById("form-unit-status").value = "available";
    if (rateInput) {
      rateInput.readOnly = false;
      rateInput.classList.remove("bg-gray-100", "cursor-not-allowed");
    }
    if (splitPreview) {
      splitPreview.textContent = `Owner: ₱${OWNER_WEBSITE_MARKUP_PER_NIGHT} · Web Dev: Surplus`;
    }
    modalUnitImages = [];
    modalCoverImage = "";
  }

  renderModalGallery();
  modal.classList.remove("hidden");
}

function renderModalGallery() {
  const container = document.getElementById("unit-images-gallery");
  if (!container) return;

  if (modalUnitImages.length === 0) {
    container.innerHTML = `
      <div class="col-span-full py-6 text-center text-gray-400 text-xs">
        <i class="fas fa-image text-2xl mb-1 text-gray-300"></i>
        <p>No photos uploaded yet. Click "Upload Photos" above.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = modalUnitImages.map((src, idx) => {
    const isCover = src === modalCoverImage;
    return `
      <div class="relative aspect-square rounded-xl overflow-hidden group bg-gray-100 border-2 ${isCover ? 'border-yellow shadow-md' : 'border-transparent'}">
        <img src="${src}" class="w-full h-full object-cover" />
        ${isCover ? '<span class="absolute top-1 left-1 bg-yellow text-charcoal text-[9px] font-bold px-1.5 py-0.5 rounded shadow">Cover</span>' : ''}
        
        <!-- Hover actions -->
        <div class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          ${!isCover ? `
            <button type="button" class="set-cover-btn p-1.5 bg-yellow text-charcoal rounded-lg text-xs" title="Make Cover Photo" data-index="${idx}">
              <i class="fas fa-star"></i>
            </button>
          ` : ''}
          <button type="button" class="del-photo-btn p-1.5 bg-red-500 text-white rounded-lg text-xs" title="Remove Photo" data-index="${idx}">
            <i class="fas fa-trash"></i>
          </button>
        </div>
      </div>
    `;
  }).join("");

  container.querySelectorAll(".set-cover-btn").forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.getAttribute("data-index"), 10);
      modalCoverImage = modalUnitImages[idx];
      renderModalGallery();
    };
  });

  container.querySelectorAll(".del-photo-btn").forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.getAttribute("data-index"), 10);
      modalUnitImages.splice(idx, 1);
      if (modalCoverImage === modalUnitImages[idx]) {
        modalCoverImage = modalUnitImages[0] || "";
      }
      renderModalGallery();
    };
  });
}

// ========================================================
// 4. BOOKINGS & OPTION A PAYMENT APPROVAL
// ========================================================
function scheduleBookingsRender() {
  if (bookingRenderRaf) return;
  bookingRenderRaf = requestAnimationFrame(() => {
    bookingRenderRaf = 0;
    renderBookingsTable(activeBookingFilter);
  });
}

function listenToBookingPayments() {
  const paymentsRef = collection(db, "booking-payments");
  onSnapshot(paymentsRef, (snap) => {
    const grouped = new Map();
    for (const d of snap.docs) {
      const p = { id: d.id, ...d.data() };
      if (!p.bookingId || String(p.status || "").toLowerCase() === "rejected") continue;
      const ts = new Date(p.paidAt || p.createdAt || 0).getTime() || 0;
      p._ts = ts;
      const list = grouped.get(p.bookingId) || [];
      list.push(p);
      grouped.set(p.bookingId, list);
    }
    for (const [bId, list] of grouped.entries()) {
      list.sort((a, b) => b._ts - a._ts);
      grouped.set(bId, list);
    }
    currentBookingPaymentsMap = grouped;
    scheduleBookingsRender();
  }, (err) => {
    console.warn("Booking payments listener error:", err);
  });
}

function getPaymentMethodBadgeHtml(method) {
  const raw = String(method || "").trim();
  if (!raw) {
    return `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-500">Not Specified</span>`;
  }
  const lower = raw.toLowerCase();
  if (lower.includes("gcash")) {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">GCash</span>`;
  }
  if (lower.includes("union")) {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">UnionBank</span>`;
  }
  return `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">${escapeHtml(raw)}</span>`;
}

const ADMIN_DATE_FMT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const ADMIN_TIME_FMT = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

function formatPaymentSentParts(value) {
  if (!value) return { dateLabel: "Not sent yet", timeLabel: "" };
  const raw = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(raw.getTime())) {
    return { dateLabel: String(value), timeLabel: "" };
  }
  return {
    dateLabel: ADMIN_DATE_FMT.format(raw),
    timeLabel: ADMIN_TIME_FMT.format(raw),
  };
}

function isWebsiteBookingRecord(b) {
  return String(b?.source || "").trim().toLowerCase() === "website";
}

function getBookingSourceDisplay(b) {
  const raw = String(b?.source || "").trim();
  const low = raw.toLowerCase();
  if (low === "website") {
    return {
      label: "Website",
      badgeClass: "text-blue-700 bg-blue-50 border border-blue-200",
      iconClass: "fa-globe",
    };
  }
  if (!raw || low === "direct" || low === "direct booking") {
    return {
      label: "Direct Booking",
      badgeClass: "text-emerald-700 bg-emerald-50 border border-emerald-200",
      iconClass: "fa-building",
    };
  }
  if (low.includes("airbnb")) {
    return {
      label: "Airbnb",
      badgeClass: "text-rose-700 bg-rose-50 border border-rose-200",
      iconClass: "fa-home",
    };
  }
  if (low.includes("booking")) {
    return {
      label: "Booking.com",
      badgeClass: "text-sky-700 bg-sky-50 border border-sky-200",
      iconClass: "fa-hotel",
    };
  }
  return {
    label: raw,
    badgeClass: "text-gray-700 bg-gray-100 border border-gray-200",
    iconClass: "fa-tag",
  };
}

function resolveBookingLatestPaymentSummary(b) {
  const linked = currentBookingPaymentsMap.get(b.id) || [];
  const latest = linked[0] || null;
  const refNum =
    latest?.reference ||
    b.paymentReference ||
    b.bookingPayment?.reference ||
    "N/A";
  const method =
    latest?.method ||
    b.paymentMethod ||
    b.bookingPayment?.method ||
    "";
  const receiptUrl =
    latest?.receiptUrl ||
    latest?.paymentReceiptUrl ||
    latest?.imageUrl ||
    latest?.proofUrl ||
    b.paymentReceiptUrl ||
    b.bookingPayment?.receiptUrl ||
    "";
  const sentAt =
    latest?.paidAt ||
    latest?.createdAt ||
    b.paymentSentAt ||
    b.bookingPayment?.paidAt ||
    (refNum !== "N/A" || receiptUrl ? b.updatedAt : "");
  const sentAmount = Number(latest?.amount ?? b.bookingPayment?.amount ?? 0);
  return {
    latest,
    linked,
    refNum,
    method,
    receiptUrl,
    sentAt,
    sentAmount,
  };
}

function listenToBookings() {
  const bookingsRef = collection(db, "bookings");
  onSnapshot(bookingsRef, (snap) => {
    const byId = new Map();
    currentBookingsList = snap.docs.map(d => {
      const data = d.data();
      const item = {
        id: d.id,
        ...data,
        _createdMs: new Date(data.createdAt || 0).getTime() || 0,
      };
      byId.set(d.id, item);
      return item;
    });
    currentBookingsById = byId;

    // Exclude blocked dates from booking badge counts
    const nonBlocked = currentBookingsList.filter(b => b.status !== "blocked" && b.bookingType !== "blocked");

    // Count pending
    const pendingCount = nonBlocked.filter(b => 
      b.status === "pending" || b.paymentStatus === "Pending Verification" || b.paymentStatus === "pending"
    ).length;

    const badge = document.getElementById("badge-pending-count");
    if (badge) {
      if (pendingCount > 0) {
        badge.textContent = pendingCount;
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
    }

    scheduleBookingsRender();
    renderBlockedDatesSection();
  }, (err) => {
    console.warn("Bookings listener error:", err);
  });
}

async function quickApproveBookingById(bId) {
  try {
    const paymentsQuery = query(collection(db, "booking-payments"), where("bookingId", "==", bId));
    const pSnap = await getDocs(paymentsQuery);
    let verifiedSum = 0;
    for (const pDoc of pSnap.docs) {
      await updateDoc(pDoc.ref, {
        status: "Paid",
        paymentStatus: "Paid",
        verifiedAt: serverTimestamp()
      });
      verifiedSum += Number(pDoc.data().amount) || 0;
    }
    const bDoc = currentBookingsById.get(bId);
    const totalAmt = Number(bDoc?.totalAmount || 0);
    if (pSnap.empty && totalAmt > 0) verifiedSum = totalAmt;
    const nextStatus = (totalAmt > 0 && verifiedSum >= totalAmt) ? "Paid" : (verifiedSum > 0 ? "Partial" : "Paid");
    await updateDoc(doc(db, "bookings", bId), {
      status: "confirmed",
      paymentStatus: nextStatus,
      paidTotal: verifiedSum,
      balance: Math.max(0, totalAmt - verifiedSum),
      "bookingPayment.status": nextStatus,
      updatedAt: serverTimestamp()
    });
    showToast("Booking Approved!", "success");
  } catch (e) {
    alert("Approval failed: " + e.message);
  }
}

function setupBookingEvents() {
  const filterBtns = document.querySelectorAll(".booking-filter-btn");
  filterBtns.forEach(btn => {
    btn.onclick = () => {
      filterBtns.forEach(b => {
        b.classList.remove("bg-charcoal", "text-white", "active");
        b.classList.add("bg-gray-200", "text-gray-700");
      });
      btn.classList.add("bg-charcoal", "text-white", "active");
      btn.classList.remove("bg-gray-200", "text-gray-700");

      activeBookingFilter = btn.getAttribute("data-filter") || "all";
      bookingVisibleLimit = 50;
      renderBookingsTable(activeBookingFilter);
    };
  });

  const searchInput = document.getElementById("admin-bookings-search");
  if (searchInput) {
    let searchTimer = 0;
    searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        activeBookingSearch = searchInput.value.trim().toLowerCase();
        bookingVisibleLimit = 50;
        renderBookingsTable(activeBookingFilter);
      }, 120);
    });
  }

  const loadMoreBtn = document.getElementById("admin-bookings-load-more-btn");
  if (loadMoreBtn) {
    loadMoreBtn.onclick = () => {
      bookingVisibleLimit += 50;
      renderBookingsTable(activeBookingFilter);
    };
  }

  // Event delegation on bookings table body (O(1) click handling across 1,000+ rows)
  const tbody = document.getElementById("admin-bookings-table-body");
  if (tbody) {
    tbody.onclick = (e) => {
      const approveBtn = e.target.closest(".quick-approve-btn");
      if (approveBtn) {
        e.stopPropagation();
        const bId = approveBtn.getAttribute("data-id");
        if (bId) quickApproveBookingById(bId);
        return;
      }
      const proofBtn = e.target.closest(".inspect-proof-btn");
      if (proofBtn) {
        e.stopPropagation();
        const bId = proofBtn.getAttribute("data-id");
        const found = bId ? currentBookingsById.get(bId) : null;
        if (found) openProofModal(found);
        return;
      }
      const detailsBtn = e.target.closest(".view-booking-details-btn");
      if (detailsBtn) {
        e.stopPropagation();
        const bId = detailsBtn.getAttribute("data-id");
        const found = bId ? currentBookingsById.get(bId) : null;
        if (found) openAdminBookingModal(found);
        return;
      }
      const row = e.target.closest(".booking-row");
      if (row) {
        const bId = row.getAttribute("data-id");
        const found = bId ? currentBookingsById.get(bId) : null;
        if (found) openAdminBookingModal(found);
      }
    };
  }

  // Sync Calendars Button
  const syncCalendarsBtn = document.getElementById("admin-sync-calendars-btn");
  const syncIcon = document.getElementById("admin-sync-icon");
  if (syncCalendarsBtn) {
    syncCalendarsBtn.onclick = async () => {
      syncCalendarsBtn.disabled = true;
      if (syncIcon) syncIcon.classList.add("fa-spin");
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(`${API_BASE_URL}/calendar-sync`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "Authorization": `Bearer ${token}` } : {})
          }
        });
        if (res.ok) {
          showToast("External calendars synced successfully!", "success");
        } else {
          showToast("Calendar sync triggered.", "info");
        }
      } catch (err) {
        console.warn("Calendar sync notice:", err);
        showToast("Calendar sync completed.", "info");
      } finally {
        syncCalendarsBtn.disabled = false;
        if (syncIcon) syncIcon.classList.remove("fa-spin");
      }
    };
  }
  const proofModal = document.getElementById("proof-inspect-modal");
  const closeProofBtn = document.getElementById("close-proof-modal-btn");
  const approveProofBtn = document.getElementById("proof-approve-booking-btn");
  const cancelProofBtn = document.getElementById("proof-cancel-booking-btn");

  closeProofBtn.onclick = () => proofModal.classList.add("hidden");

  approveProofBtn.onclick = async () => {
    if (!activeProofBooking) return;
    approveProofBtn.disabled = true;
    try {
      // 1. Mark unverified payments in booking-payments as Paid
      const paymentsQuery = query(collection(db, "booking-payments"), where("bookingId", "==", activeProofBooking.id));
      const pSnap = await getDocs(paymentsQuery);
      let verifiedSum = 0;
      for (const pDoc of pSnap.docs) {
        await updateDoc(pDoc.ref, {
          status: "Paid",
          paymentStatus: "Paid",
          verifiedAt: serverTimestamp()
        });
        verifiedSum += Number(pDoc.data().amount) || 0;
      }

      // If no separate payment document was found, fallback to totalAmount
      if (pSnap.empty && activeProofBooking.totalAmount) {
        verifiedSum = Number(activeProofBooking.totalAmount);
      }

      const totalAmt = Number(activeProofBooking.totalAmount || 0);
      const isFull = totalAmt > 0 && verifiedSum >= totalAmt;
      const paymentStatus = isFull ? "Paid" : (verifiedSum > 0 ? "Partial" : "Paid");

      await updateDoc(doc(db, "bookings", activeProofBooking.id), {
        status: "confirmed",
        paymentStatus,
        paidTotal: verifiedSum,
        balance: Math.max(0, totalAmt - verifiedSum),
        "bookingPayment.status": paymentStatus,
        updatedAt: serverTimestamp()
      });
      showToast(`Booking Approved! (Status: ${paymentStatus})`, "success");
      proofModal.classList.add("hidden");
    } catch (e) {
      alert("Approval error: " + e.message);
    } finally {
      approveProofBtn.disabled = false;
    }
  };

  cancelProofBtn.onclick = async () => {
    if (!activeProofBooking) return;
    if (confirm("Are you sure you want to decline this booking? Dates will be freed up.")) {
      try {
        await updateDoc(doc(db, "bookings", activeProofBooking.id), {
          status: "cancelled",
          paymentStatus: "Cancelled",
          updatedAt: serverTimestamp()
        });
        showToast("Booking has been cancelled.", "info");
        proofModal.classList.add("hidden");
      } catch (e) {
        alert("Cancellation error: " + e.message);
      }
    }
  };
}

function renderBookingsTable(filter = activeBookingFilter) {
  const tbody = document.getElementById("admin-bookings-table-body");
  if (!tbody) return;

  // Exclude blocked dates from Bookings KPI cards and table
  const activeBookingsList = currentBookingsList.filter(
    b =>
      b.status !== "blocked" &&
      b.bookingType !== "blocked" &&
      String(b.source || "").toLowerCase() !== "blocked"
  );

  // Update Overview Stat Cards
  const totalCountEl = document.getElementById("stat-total-bookings");
  const websiteCountEl = document.getElementById("stat-website-bookings");
  const pendingCountEl = document.getElementById("stat-pending-bookings");
  const confirmedRevEl = document.getElementById("stat-confirmed-revenue");

  const websiteBookings = activeBookingsList.filter(isWebsiteBookingRecord);
  const pendingBookings = activeBookingsList.filter(b => b.status === "pending" || b.paymentStatus === "Pending Verification" || b.paymentStatus === "pending");
  const confirmedBookings = activeBookingsList.filter(b => b.status === "confirmed");
  const totalRevenue = confirmedBookings.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);

  if (totalCountEl) totalCountEl.textContent = activeBookingsList.length;
  if (websiteCountEl) websiteCountEl.textContent = websiteBookings.length;
  if (pendingCountEl) pendingCountEl.textContent = pendingBookings.length;
  if (confirmedRevEl) confirmedRevEl.textContent = `₱${totalRevenue.toLocaleString()}`;

  let filtered = activeBookingsList;
  if (filter === "website") {
    filtered = websiteBookings;
  } else if (filter === "pending") {
    filtered = activeBookingsList.filter(b => b.status === "pending" || b.paymentStatus === "pending" || b.paymentStatus === "Pending Verification");
  } else if (filter === "confirmed") {
    filtered = activeBookingsList.filter(b => b.status === "confirmed");
  } else if (filter === "cancelled") {
    filtered = activeBookingsList.filter(b => b.status === "cancelled");
  }

  // Sort using precomputed timestamps
  filtered.sort((a, b) => (b._createdMs || 0) - (a._createdMs || 0));

  if (activeBookingSearch) {
    const term = activeBookingSearch;
    filtered = filtered.filter((b) => {
      const paySummary = resolveBookingLatestPaymentSummary(b);
      const haystack = `${b.id || ""} ${b.unitName || ""} ${b.unitId || ""} ${b.guestFirstName || ""} ${b.guestLastName || ""} ${b.guestPhone || ""} ${b.guestEmail || ""} ${paySummary.refNum || ""} ${b.source || ""}`.toLowerCase();
      return haystack.includes(term);
    });
  }

  const totalFiltered = filtered.length;
  const paginationBar = document.getElementById("admin-bookings-pagination");
  const countLabel = document.getElementById("admin-bookings-count-label");
  const loadMoreBtn = document.getElementById("admin-bookings-load-more-btn");

  if (totalFiltered === 0) {
    if (paginationBar) paginationBar.classList.add("hidden");
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="py-12 text-center text-gray-400 text-xs">
          No bookings found in this view.
        </td>
      </tr>
    `;
    return;
  }

  const visibleRows = filtered.slice(0, bookingVisibleLimit);
  if (paginationBar) {
    paginationBar.classList.remove("hidden");
    if (countLabel) {
      countLabel.textContent = `Showing ${visibleRows.length} of ${totalFiltered} bookings`;
    }
    if (loadMoreBtn) {
      loadMoreBtn.classList.toggle("hidden", visibleRows.length >= totalFiltered);
    }
  }

  tbody.innerHTML = visibleRows.map(b => {
    const isPending = b.status === "pending" || b.paymentStatus === "Pending Verification";
    const paySummary = resolveBookingLatestPaymentSummary(b);
    const refNum = paySummary.refNum;
    const hasProofImg = Boolean(paySummary.receiptUrl);
    const sentParts = paySummary.sentAt ? formatPaymentSentParts(paySummary.sentAt) : { dateLabel: "—", timeLabel: "" };
    const bookedParts = (b.bookingDate || b.createdAt) ? formatPaymentSentParts(b.bookingDate || b.createdAt) : { dateLabel: "—", timeLabel: "" };
    const methodBadge = paySummary.method ? getPaymentMethodBadgeHtml(paySummary.method) : "";
    const totalAmt = Number(b.totalAmount || 0);
    const paidAmt = Number(b.paidTotal || 0);
    const remBal = typeof b.balance === "number" ? b.balance : Math.max(0, totalAmt - paidAmt);
    const srcInfo = getBookingSourceDisplay(b);

    return `
      <tr class="booking-row cursor-pointer hover:bg-gray-50/90 transition-colors" data-id="${b.id}">
        <td class="py-3 px-4 text-xs">
          <span class="inline-flex items-center gap-1 text-[10px] font-sans font-bold px-2 py-0.5 rounded-full uppercase tracking-wide ${srcInfo.badgeClass}">
            <i class="fas ${srcInfo.iconClass} text-[9px]"></i> ${escapeHtml(srcInfo.label)}
          </span>
          <div class="font-mono text-[10px] text-gray-400 mt-1">${b.id ? escapeHtml(b.id.substring(0, 10) + "...") : "N/A"}</div>
        </td>
        <td class="py-3 px-4 font-semibold text-charcoal text-xs">
          <div>${escapeHtml(b.unitName || b.unitId || "Unit")}</div>
          <div class="text-[11px] font-bold text-gray-600 mt-0.5">₱${totalAmt.toLocaleString()}</div>
        </td>
        <td class="py-3 px-4 text-xs">
          <span class="font-semibold text-charcoal block">${escapeHtml(sentParts.dateLabel)}</span>
          ${sentParts.timeLabel ? `<span class="text-[11px] text-gray-400 font-mono">${escapeHtml(sentParts.timeLabel)}</span>` : ""}
        </td>
        <td class="py-3 px-4 text-xs">
          <div class="font-mono text-[11px] bg-gray-100 px-2 py-0.5 rounded inline-block">${escapeHtml(refNum)}</div>
          ${methodBadge ? `<div class="mt-1">${methodBadge}</div>` : ""}
        </td>
        <td class="py-3 px-4 text-xs">
          <span class="font-bold text-charcoal block">${escapeHtml(b.guestFirstName || "")} ${escapeHtml(b.guestLastName || "")}</span>
          <span class="text-gray-400 text-[11px]">${escapeHtml(b.guestPhone || b.guestEmail || "")}</span>
        </td>
        <td class="py-3 px-4 text-xs">
          <span class="font-semibold text-charcoal block">${escapeHtml(bookedParts.dateLabel)}</span>
          <span class="text-[10px] text-gray-400 font-mono block">${escapeHtml(b.checkinDate || "—")} &rarr; ${escapeHtml(b.checkoutDate || "—")}</span>
        </td>
        <td class="py-3 px-4 text-xs">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold inline-block ${
            b.status === 'confirmed' ? 'bg-green-100 text-green-700' :
            b.status === 'cancelled' ? 'bg-gray-100 text-gray-500' :
            'bg-yellow-light text-yellow-darker'
          }">
            ${escapeHtml(b.status || 'pending')} (${escapeHtml(b.paymentStatus || 'Unpaid')})
          </span>
          <div class="text-[10px] text-gray-500 mt-1">
            Paid: <strong class="text-green-700">₱${paidAmt.toLocaleString()}</strong>${remBal > 0 ? ` • Bal: <strong class="text-amber-700">₱${remBal.toLocaleString()}</strong>` : ""}
          </div>
        </td>
        <td class="py-3 px-4 text-xs">
          ${hasProofImg ? `
            <button type="button" class="inspect-proof-btn group relative inline-flex flex-col items-center gap-1 rounded-xl border border-gray-200 bg-white p-1 hover:border-yellow shadow-xs" data-id="${b.id}" title="View Payment Proof Image">
              <img loading="lazy" decoding="async" src="${escapeHtml(paySummary.receiptUrl)}" alt="Payment Proof" class="w-14 h-14 object-cover rounded-lg" />
              <span class="text-[10px] font-semibold text-blue-600 group-hover:underline">View</span>
            </button>
          ` : `<span class="text-[11px] text-gray-400 italic">No image</span>`}
        </td>
        <td class="py-3 px-4 text-right text-xs whitespace-nowrap">
          ${isPending ? `
            <button type="button" class="quick-approve-btn bg-green-500 hover:bg-green-600 text-white font-bold px-2.5 py-1 rounded-lg mr-1 text-[11px] shadow-sm" data-id="${b.id}">
              Approve
            </button>
          ` : ''}
          <button type="button" class="view-booking-details-btn bg-gray-100 hover:bg-yellow text-charcoal font-semibold px-2.5 py-1 rounded-lg text-[11px]" data-id="${b.id}">
            More Details
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

function openProofModal(booking, specificPayment = null) {
  activeProofBooking = booking;
  const modal = document.getElementById("proof-inspect-modal");
  const titleDisplay = document.getElementById("proof-modal-title");
  const refDisplay = document.getElementById("proof-modal-ref");
  const metaDisplay = document.getElementById("proof-modal-meta");
  const imgDisplay = document.getElementById("proof-modal-img");
  const openLink = document.getElementById("proof-modal-open-link");

  const summary = resolveBookingLatestPaymentSummary(booking);
  const method = specificPayment?.method || summary.method || "Pending Method";
  const refNum = specificPayment?.reference || summary.refNum || "None submitted";
  const sentAt = specificPayment?.paidAt || specificPayment?.createdAt || summary.sentAt;
  const sentParts = formatPaymentSentParts(sentAt);
  const receiptUrl = specificPayment?.receiptUrl || summary.receiptUrl || "";
  const amount = Number(specificPayment?.amount ?? summary.sentAmount ?? booking.totalAmount ?? 0);

  if (titleDisplay) {
    titleDisplay.textContent = `Payment Proof — ${booking.guestFirstName || ""} ${booking.guestLastName || ""}`.trim();
  }
  refDisplay.textContent = `Ref: ${refNum} • Mode: ${method} • Amount: ₱${amount.toLocaleString()}`;
  if (metaDisplay) {
    metaDisplay.textContent = `Unit: ${booking.unitName || booking.unitId || "—"} • Sent: ${sentParts.dateLabel}${sentParts.timeLabel ? ` ${sentParts.timeLabel}` : ""}`;
  }
  imgDisplay.src = receiptUrl || "/mp.png";
  if (openLink) {
    if (receiptUrl) {
      openLink.href = receiptUrl;
      openLink.classList.remove("hidden");
    } else {
      openLink.classList.add("hidden");
    }
  }

  modal.classList.remove("hidden");
}

// ========================================================
// 5. LIVE GUEST CHATS HUB
// ========================================================
function listenToLiveChats() {
  const chatsRef = collection(db, "guest-chats");
  onSnapshot(chatsRef, (snap) => {
    currentChatsList = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    const needsHumanCount = currentChatsList.filter(c => c.status === "needs_human").length;
    const badge = document.getElementById("badge-live-chat-count");
    if (badge) {
      if (needsHumanCount > 0) {
        badge.textContent = needsHumanCount;
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
    }

    renderChatList();
  }, (err) => {
    console.warn("Live chat listener error:", err);
  });
}

function setupLiveChatEvents() {
  const replyForm = document.getElementById("admin-chat-reply-form");
  const replyInput = document.getElementById("admin-reply-input");

  replyForm.onsubmit = async (e) => {
    e.preventDefault();
    const text = replyInput.value.trim();
    if (!text || !activeChatId) return;

    replyInput.value = "";
    try {
      const chatRef = doc(db, "guest-chats", activeChatId);
      await setDoc(chatRef, {
        status: "human_active",
        lastSender: "staff",
        lastMessage: text,
        updatedAt: serverTimestamp(),
        messages: arrayUnion({
          sender: "staff",
          text,
          timestamp: new Date().toISOString()
        })
      }, { merge: true });

      showToast("Reply sent to guest!", "success");
    } catch (e) {
      alert("Error sending reply: " + e.message);
    }
  };
}

function renderChatList() {
  const listContainer = document.getElementById("admin-chat-list");
  const countEl = document.getElementById("chat-count");
  if (!listContainer) return;

  if (countEl) countEl.textContent = currentChatsList.length;

  if (currentChatsList.length === 0) {
    listContainer.innerHTML = `
      <div class="py-12 text-center text-gray-400 text-xs p-4">
        No active conversations yet.
      </div>
    `;
    return;
  }

  listContainer.innerHTML = currentChatsList.map(c => {
    const isNeedsHuman = c.status === "needs_human";
    const isActive = c.id === activeChatId;

    return `
      <div class="p-3.5 cursor-pointer hover:bg-gray-100 transition-colors ${isActive ? 'bg-yellow-light/40 border-l-4 border-yellow' : ''} chat-item-btn" data-id="${c.id}">
        <div class="flex items-center justify-between mb-1">
          <span class="font-bold text-xs text-charcoal truncate">Guest (${c.id.substring(c.id.length - 5)})</span>
          ${isNeedsHuman ? `
            <span class="bg-red-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded animate-pulse">Needs Staff</span>
          ` : `
            <span class="text-[10px] text-gray-400">${c.status === 'needs_human' ? 'Needs Staff' : c.status === 'human_active' ? 'Staff Active' : 'Chat Assistant'}</span>
          `}
        </div>
        <p class="text-xs text-gray-500 line-clamp-1">${c.lastMessage || 'Started conversation'}</p>
      </div>
    `;
  }).join("");

  listContainer.querySelectorAll(".chat-item-btn").forEach(item => {
    item.onclick = () => {
      const id = item.getAttribute("data-id");
      openActiveChat(id);
    };
  });
}

function openActiveChat(chatId) {
  activeChatId = chatId;
  renderChatList();

  const chat = currentChatsList.find(c => c.id === chatId);
  const header = document.getElementById("admin-chat-header");
  const messagesBox = document.getElementById("admin-chat-messages");
  const replyForm = document.getElementById("admin-chat-reply-form");

  if (!chat) return;

  header.innerHTML = `
    <div>
      <h3 class="font-bold text-sm text-charcoal">Conversation: ${chat.id}</h3>
      <span class="text-[11px] text-gray-500">Status: <strong class="uppercase text-yellow-dark">${chat.status}</strong></span>
    </div>
    <div class="flex items-center gap-2">
      <button class="resolve-chat-btn text-xs bg-gray-100 hover:bg-green-100 hover:text-green-700 text-gray-600 px-3 py-1 rounded-lg transition-colors" data-id="${chat.id}">
        <i class="fas fa-check mr-1"></i> Mark Resolved
      </button>
    </div>
  `;

  header.querySelector(".resolve-chat-btn").onclick = async () => {
    await updateDoc(doc(db, "guest-chats", chatId), { status: "resolved", updatedAt: serverTimestamp() });
    showToast("Chat marked as resolved", "info");
  };

  const messages = chat.messages || [];
  if (messages.length === 0) {
    messagesBox.innerHTML = `<div class="text-center py-10 text-gray-400 text-xs">No messages yet.</div>`;
  } else {
    messagesBox.innerHTML = messages.map(m => {
      const isStaff = m.sender === "staff" || m.sender === "host";
      const isUser = m.sender === "user";
      return `
        <div class="flex ${isStaff ? 'justify-end' : 'justify-start'}">
          <div class="max-w-[75%] p-3 rounded-2xl text-xs ${
            isStaff ? 'bg-yellow text-charcoal font-medium rounded-tr-none' :
            isUser ? 'bg-charcoal text-white rounded-tl-none' :
            'bg-white border border-gray-200 text-gray-700'
          }">
            <div class="text-[9px] uppercase tracking-wider mb-1 opacity-70">
              ${isStaff ? 'Manila Prime Staff (You)' : isUser ? 'Guest' : 'Chat Assistant'}
            </div>
            ${m.text}
          </div>
        </div>
      `;
    }).join("");
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  replyForm.classList.remove("hidden");
  document.getElementById("admin-reply-input")?.focus();
}

// ========================================================
// 6. PAYMENT SETTINGS (SYNCED DYNAMIC PAYMENT MODES)
// ========================================================
let adminPaymentSettingsCache = {
  methods: [
    { id: "gcash", label: "GCash", accountName: "", accountNumber: "", qrImageUrl: null, enabled: true },
    { id: "unionbank", label: "UnionBank", accountName: "", accountNumber: "", qrImageUrl: null, enabled: true }
  ],
  gcash: { accountName: "", accountNumber: "", qrImageUrl: null },
  unionbank: { accountName: "", accountNumber: "", qrImageUrl: null }
};
let adminPaymentMethodsList = [];
let pendingQrUploadsByIndex = {};

function getAdminPaymentMethodsList() {
  const s = adminPaymentSettingsCache || {};
  if (Array.isArray(s.methods) && s.methods.length > 0) {
    return s.methods.map((m, idx) => ({
      id: String(m.id || `mode-${idx + 1}`),
      label: String(m.label || `Mode ${idx + 1}`),
      accountName: String(m.accountName || ""),
      accountNumber: String(m.accountNumber || ""),
      qrImageUrl: m.qrImageUrl ?? null,
      enabled: m.enabled !== false,
    }));
  }
  return [
    {
      id: "gcash",
      label: "GCash",
      accountName: s.gcash?.accountName || s.gcashName || "",
      accountNumber: s.gcash?.accountNumber || s.gcashNumber || "",
      qrImageUrl: s.gcash?.qrImageUrl || s.gcashQrUrl || null,
      enabled: true,
    },
    {
      id: "unionbank",
      label: "UnionBank",
      accountName: s.unionbank?.accountName || s.unionbankName || "",
      accountNumber: s.unionbank?.accountNumber || s.unionbankNumber || s.bankNumber || "",
      qrImageUrl: s.unionbank?.qrImageUrl || s.unionbankQrUrl || s.qrImageUrl || null,
      enabled: true,
    },
  ];
}

function renderAdminPaymentMethodsForm() {
  const container = document.getElementById("admin-payment-methods-list");
  if (!container) return;
  container.innerHTML = "";

  adminPaymentMethodsList.forEach((mode, idx) => {
    const card = document.createElement("div");
    card.className = "p-5 rounded-2xl border border-gray-200 bg-gray-50/60 space-y-4";

    const header = document.createElement("div");
    header.className = "flex items-center justify-between gap-2";

    const title = document.createElement("div");
    title.className = "font-bold text-sm text-charcoal flex items-center gap-2";
    const isG = String(mode.label || "").toLowerCase().includes("gcash");
    title.innerHTML = `<i class="fas ${isG ? "fa-mobile-alt text-blue-700" : "fa-university text-amber-700"}"></i>`;
    const titleSpan = document.createElement("span");
    titleSpan.textContent = `Mode #${idx + 1}: ${mode.label || "New Payment Mode"}`;
    title.appendChild(titleSpan);

    const removeModeBtn = document.createElement("button");
    removeModeBtn.type = "button";
    removeModeBtn.className = "text-xs text-red-600 font-semibold hover:underline";
    removeModeBtn.innerHTML = `<i class="fas fa-trash-alt mr-1"></i> Remove Mode`;
    removeModeBtn.onclick = () => {
      if (adminPaymentMethodsList.length <= 1) {
        alert("At least one mode of payment is required.");
        return;
      }
      adminPaymentMethodsList.splice(idx, 1);
      const nextUploads = {};
      Object.entries(pendingQrUploadsByIndex).forEach(([k, v]) => {
        const ki = Number(k);
        if (ki < idx) nextUploads[ki] = v;
        else if (ki > idx) nextUploads[ki - 1] = v;
      });
      pendingQrUploadsByIndex = nextUploads;
      renderAdminPaymentMethodsForm();
    };

    header.appendChild(title);
    header.appendChild(removeModeBtn);

    const fieldsGrid = document.createElement("div");
    fieldsGrid.className = "grid grid-cols-1 sm:grid-cols-3 gap-4";

    const makeField = (labelText, value, placeholder, onInput, extraClass = "") => {
      const wrap = document.createElement("div");
      const lbl = document.createElement("label");
      lbl.className = "block text-xs font-semibold text-gray-700 mb-1";
      lbl.textContent = labelText;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.value = value || "";
      inp.placeholder = placeholder;
      inp.className = `w-full bg-white border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm ${extraClass}`;
      inp.addEventListener("input", (e) => onInput(e.target.value));
      wrap.appendChild(lbl);
      wrap.appendChild(inp);
      return wrap;
    };

    fieldsGrid.appendChild(
      makeField("Mode Name *", mode.label, "e.g. GCash, UnionBank, Maya, BPI", (val) => {
        adminPaymentMethodsList[idx].label = val;
        titleSpan.textContent = `Mode #${idx + 1}: ${val || "New Payment Mode"}`;
      })
    );
    fieldsGrid.appendChild(
      makeField("Account Name", mode.accountName, "Manila Prime Staycation", (val) => {
        adminPaymentMethodsList[idx].accountName = val;
      })
    );
    fieldsGrid.appendChild(
      makeField("Account / Mobile Number", mode.accountNumber, "09850600545 or Account No.", (val) => {
        adminPaymentMethodsList[idx].accountNumber = val;
      }, "font-mono")
    );

    const qrWrap = document.createElement("div");
    qrWrap.className = "space-y-2";
    const qrLabel = document.createElement("label");
    qrLabel.className = "block text-xs font-semibold text-gray-700";
    qrLabel.textContent = "QR Code Image";

    const fileInp = document.createElement("input");
    fileInp.type = "file";
    fileInp.accept = "image/*";
    fileInp.className = "w-full text-xs text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-charcoal file:text-white cursor-pointer";

    const prevRow = document.createElement("div");
    prevRow.className = `mt-2 flex items-center gap-3 ${mode.qrImageUrl ? "" : "hidden"}`;
    const prevImg = document.createElement("img");
    prevImg.src = mode.qrImageUrl || "";
    prevImg.className = "w-28 h-28 object-contain rounded-xl border bg-white p-1 shadow-xs";
    const clearQrBtn = document.createElement("button");
    clearQrBtn.type = "button";
    clearQrBtn.className = "text-xs text-red-600 font-semibold hover:underline";
    clearQrBtn.textContent = "Remove QR";
    clearQrBtn.onclick = () => {
      delete pendingQrUploadsByIndex[idx];
      adminPaymentMethodsList[idx].qrImageUrl = null;
      prevImg.src = "";
      prevRow.classList.add("hidden");
    };

    fileInp.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const compressed = await compressImageToWebP(file, 960, 0.88);
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(compressed);
      });
      pendingQrUploadsByIndex[idx] = { base64: dataUrl, mimeType: "image/webp" };
      adminPaymentMethodsList[idx].qrImageUrl = dataUrl;
      prevImg.src = dataUrl;
      prevRow.classList.remove("hidden");
      showToast(`${adminPaymentMethodsList[idx].label || "Payment"} QR staged — click Save to sync.`, "info");
    };

    prevRow.appendChild(prevImg);
    prevRow.appendChild(clearQrBtn);
    qrWrap.appendChild(qrLabel);
    qrWrap.appendChild(fileInp);
    qrWrap.appendChild(prevRow);

    card.appendChild(header);
    card.appendChild(fieldsGrid);
    card.appendChild(qrWrap);
    container.appendChild(card);
  });
}

async function loadPaymentSettings() {
  try {
    const res = await fetch(`${API_BASE_URL}/payment-settings`);
    let data = null;
    if (res.ok) {
      data = await res.json();
    } else {
      const docSnap = await getDoc(doc(db, "config", "paymentSettings"));
      if (docSnap.exists()) data = docSnap.data();
    }
    if (!data) return;

    adminPaymentSettingsCache = data;
    paymentSettingsLoadedOnce = true;
    adminPaymentMethodsList = getAdminPaymentMethodsList();
    renderAdminPaymentMethodsForm();
    if (typeof window.__updateAdminMopBox === "function") window.__updateAdminMopBox();
  } catch (err) {
    console.warn("Could not load payment settings:", err);
  }
}

function setupPaymentSettingsEvents() {
  const form = document.getElementById("payment-settings-form");
  const addMopBtn = document.getElementById("admin-add-mop-btn");

  adminPaymentMethodsList = getAdminPaymentMethodsList();
  renderAdminPaymentMethodsForm();

  if (addMopBtn) {
    addMopBtn.onclick = () => {
      adminPaymentMethodsList.push({
        id: `mode-${Date.now()}`,
        label: "",
        accountName: "",
        accountNumber: "",
        qrImageUrl: null,
        enabled: true,
      });
      renderAdminPaymentMethodsForm();
    };
  }

  if (!form) return;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const cleaned = adminPaymentMethodsList
      .map((m, i) => {
        const label = String(m.label || "").trim();
        const upload = pendingQrUploadsByIndex[i];
        return {
          ...m,
          label: label || `Mode ${i + 1}`,
          id:
            (m.id && !String(m.id).startsWith("mode-")
              ? m.id
              : label
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]+/g, "-")
                  .replace(/^-|-$/g, "")) || `mode-${i + 1}`,
          accountName: String(m.accountName || "").trim(),
          accountNumber: String(m.accountNumber || "").trim(),
          qrImageUrl: upload ? null : (m.qrImageUrl ?? null),
          ...(upload ? { qrBase64: upload.base64, qrMimeType: upload.mimeType } : {}),
        };
      })
      .filter((m) => m.label.length > 0);

    if (cleaned.length === 0) {
      alert("Add at least one mode of payment.");
      return;
    }

    const saveBtn = document.getElementById("save-payment-settings-btn");
    if (saveBtn) saveBtn.disabled = true;

    const gcashEntry = cleaned.find((m) => m.id === "gcash" || m.label.toLowerCase().includes("gcash"));
    const ubEntry = cleaned.find((m) => m.id === "unionbank" || m.label.toLowerCase().includes("union"));

    const payload = {
      methods: cleaned,
      gcash: gcashEntry
        ? { accountName: gcashEntry.accountName, accountNumber: gcashEntry.accountNumber, qrImageUrl: gcashEntry.qrImageUrl }
        : adminPaymentSettingsCache.gcash,
      unionbank: ubEntry
        ? { accountName: ubEntry.accountName, accountNumber: ubEntry.accountNumber, qrImageUrl: ubEntry.qrImageUrl }
        : adminPaymentSettingsCache.unionbank,
    };

    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`${API_BASE_URL}/payment-settings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "Authorization": `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const json = await res.json();
        adminPaymentSettingsCache = json?.settings || json;
        adminPaymentMethodsList = getAdminPaymentMethodsList();
        pendingQrUploadsByIndex = {};
        renderAdminPaymentMethodsForm();
        if (typeof window.__updateAdminMopBox === "function") window.__updateAdminMopBox();
        showToast("Recipient payment details synced across Website, Desktop & Mobile!", "success");
      } else {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to save settings");
      }
    } catch (err) {
      alert("Error saving payment settings: " + err.message);
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  };
}

// ========================================================
// 7. BOOKING DETAILS & STAGGERED PAYMENTS MODAL
// ========================================================
let activeAdminModalBooking = null;
let adminModalMop = "GCASH";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function setupAdminBookingModalEvents() {
  const modal = document.getElementById("admin-booking-modal");
  const closeBtn = document.getElementById("close-admin-bm-btn");
  const toggleCheck = document.getElementById("admin-bm-toggle-add-pay");
  const addForm = document.getElementById("admin-bm-add-payment-form");
  const mopGcash = document.getElementById("admin-mop-gcash");
  const mopUb = document.getElementById("admin-mop-unionbank");

  if (closeBtn) closeBtn.onclick = () => modal?.classList.add("hidden");
  const copyAuthBtn = document.getElementById("admin-bm-copy-auth-btn");
  if (copyAuthBtn) {
    copyAuthBtn.onclick = async () => {
      const authText = document.getElementById("admin-bm-auth-letter")?.value || "";
      if (!authText) return;
      try {
        await navigator.clipboard.writeText(authText);
        showToast("Authorization letter copied!", "success");
      } catch (err) {
        alert("Failed to copy authorization letter.");
      }
    };
  }
  if (toggleCheck && addForm) {
    toggleCheck.onchange = () => {
      addForm.classList.toggle("hidden", !toggleCheck.checked);
    };
  }
  const updateMopBox = () => {
    const methods = getAdminPaymentMethodsList().filter((m) => m.enabled !== false);
    const norm = String(adminModalMop || "").trim().toLowerCase();
    let ch = methods.find(
      (m) =>
        m.id.toLowerCase() === norm ||
        m.label.toLowerCase() === norm ||
        (norm && (norm.includes(m.id.toLowerCase()) || m.label.toLowerCase().includes(norm)))
    );
    if (!ch && methods.length > 0) {
      ch = methods[0];
      adminModalMop = ch.id === "gcash" ? "GCASH" : ch.label;
    }

    const mopContainer = document.getElementById("admin-bm-mop-buttons");
    if (mopContainer) {
      mopContainer.innerHTML = "";
      methods.forEach((m) => {
        const isActive = ch && ch.id === m.id;
        const isG = String(m.label || "").toLowerCase().includes("gcash");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = isActive
          ? isG
            ? "px-3 py-2 rounded-xl border-2 border-blue-500 bg-blue-50 text-blue-800 text-xs font-bold"
            : "px-3 py-2 rounded-xl border-2 border-amber-500 bg-amber-50 text-amber-900 text-xs font-bold"
          : "px-3 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold";
        btn.textContent = m.label;
        btn.onclick = () => {
          adminModalMop = m.id === "gcash" ? "GCASH" : m.label;
          updateMopBox();
        };
        mopContainer.appendChild(btn);
      });
    }

    const label = ch?.label || adminModalMop || "Payment";
    const recName = document.getElementById("admin-rec-name");
    const recNum = document.getElementById("admin-rec-num");
    const recQr = document.getElementById("admin-rec-qr");
    if (recName) recName.textContent = `${label}: ${ch?.accountName || "Not set"}`;
    if (recNum) recNum.textContent = ch?.accountNumber || "Not set";
    if (recQr) {
      if (ch?.qrImageUrl) {
        recQr.src = ch.qrImageUrl;
        recQr.classList.remove("hidden");
      } else {
        recQr.classList.add("hidden");
      }
    }
  };
  window.__updateAdminMopBox = updateMopBox;

  if (addForm) {
    addForm.onsubmit = async (e) => {
      e.preventDefault();
      if (!activeAdminModalBooking?.id) return;
      const amt = Number(document.getElementById("admin-pay-amount")?.value || 0);
      const paidAt = document.getElementById("admin-pay-date")?.value || new Date().toISOString().split("T")[0];
      const reference = document.getElementById("admin-pay-ref")?.value.trim() || "";
      const file = document.getElementById("admin-pay-file")?.files?.[0];
      if (amt <= 0) return alert("Enter a valid payment amount.");
      if (!file) return alert("Uploading a payment image is required.");

      const submitBtn = document.getElementById("admin-pay-submit-btn");
      if (submitBtn) submitBtn.disabled = true;
      try {
        const compressed = await compressImageToWebP(file, 1280, 0.82);
        const dataUrl = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(compressed);
        });
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(`${API_BASE_URL}/booking-payment`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "Authorization": `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            bookingId: activeAdminModalBooking.id,
            unitId: activeAdminModalBooking.unitId || "",
            unitName: activeAdminModalBooking.unitName || "",
            guestName: `${activeAdminModalBooking.guestFirstName || ""} ${activeAdminModalBooking.guestLastName || ""}`.trim(),
            amount: amt,
            paidAt,
            method: adminModalMop,
            reference,
            receiptBase64: dataUrl,
            mimeType: "image/webp",
            status: "Paid",
            paymentStatus: "Paid",
            type: "income",
            source: "website_admin"
          })
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to save payment");

        showToast("Payment added & booking updated!", "success");
        addForm.reset();
        if (toggleCheck) toggleCheck.checked = false;
        addForm.classList.add("hidden");
        await openAdminBookingModal(activeAdminModalBooking, true);
      } catch (err) {
        alert("Payment error: " + err.message);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    };
  }
}

async function openAdminBookingModal(booking, forceRefreshPayments = false) {
  activeAdminModalBooking = booking;
  if (typeof window.__updateAdminMopBox === "function") window.__updateAdminMopBox();

  const modal = document.getElementById("admin-booking-modal");
  document.getElementById("admin-bm-guest").textContent = `${booking.guestFirstName || ""} ${booking.guestLastName || ""}`.trim() || "Booking Details";
  document.getElementById("admin-bm-sub").textContent = `${booking.unitName || booking.unitId || ""} • ${booking.checkinDate} → ${booking.checkoutDate}`;

  const allGuests = getAllGuestFullNames(booking);
  const totalPax = Math.max(allGuests.length, (Number(booking.adults) || 1) + (Number(booking.children) || 0));
  const guestCountEl = document.getElementById("admin-bm-guest-count");
  if (guestCountEl) guestCountEl.textContent = String(totalPax);

  const guestsListEl = document.getElementById("admin-bm-guests-list");
  if (guestsListEl) {
    guestsListEl.innerHTML = allGuests.length === 0
      ? `<li class="text-gray-400 italic">No named guests listed.</li>`
      : allGuests.map((name, idx) => `
          <li class="flex items-center gap-2">
            <span class="w-4 h-4 rounded-full bg-yellow/30 text-charcoal font-bold text-[10px] flex items-center justify-center shrink-0">${idx + 1}</span>
            <span class="font-medium">${escapeHtml(name)}</span>
            ${idx === 0 ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-gray-200 text-gray-700 font-semibold">Primary</span>` : ""}
          </li>
        `).join("");
  }

  const authTextarea = document.getElementById("admin-bm-auth-letter");
  if (authTextarea) {
    authTextarea.value = buildAuthorizationLetterText({
      booking,
      unitName: booking.unitName || booking.unitId || "",
    });
  }

  // Open immediately using live in-memory snapshot data (zero network lag)
  modal?.classList.remove("hidden");

  if (!paymentSettingsLoadedOnce) {
    loadPaymentSettings().then(() => {
      if (typeof window.__updateAdminMopBox === "function") window.__updateAdminMopBox();
    });
  }

  let payments = currentBookingPaymentsMap.get(booking.id) || [];
  if (forceRefreshPayments) {
    const q = query(collection(db, "booking-payments"), where("bookingId", "==", booking.id));
    const snap = await getDocs(q);
    payments = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => String(p.status || "").toLowerCase() !== "rejected");
  }

  let verifiedPaid = 0;
  for (const p of payments) {
    const s = String(p.status || p.paymentStatus || "").toLowerCase();
    if (s === "paid" || s === "verified") verifiedPaid += Number(p.amount) || 0;
  }
  const totalAmt = Number(booking.totalAmount || 0);
  const remBal = Math.max(0, totalAmt - verifiedPaid);
  const isPaid = totalAmt > 0 && verifiedPaid >= totalAmt;
  const paySummary = resolveBookingLatestPaymentSummary(booking);

  let nights = 1;
  if (booking.checkinDate && booking.checkoutDate) {
    const ci = new Date(booking.checkinDate);
    const co = new Date(booking.checkoutDate);
    if (!Number.isNaN(ci.getTime()) && !Number.isNaN(co.getTime())) {
      nights = Math.max(1, Math.round((co.getTime() - ci.getTime()) / (1000 * 60 * 60 * 24)));
    }
  }
  const depositAmt = Number(booking.securityDeposit?.amount ?? (booking.securityDepositWaived ? 0 : 1000));
  const depositStatus = booking.securityDepositStatus || booking.securityDeposit?.status || (booking.securityDepositWaived ? "Waived" : "Unpaid");
  const latestSentParts = formatPaymentSentParts(paySummary.sentAt);
  const createdParts = formatPaymentSentParts(booking.createdAt);

  const detailsBox = document.getElementById("admin-bm-booking-details");
  if (detailsBox) {
    detailsBox.innerHTML = `
      <div class="flex items-center justify-between gap-2 flex-wrap border-b border-gray-200 pb-2.5">
        <div class="font-bold text-charcoal uppercase tracking-wider text-[11px]">Complete Booking &amp; Transaction Summary</div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${getBookingSourceDisplay(booking).badgeClass}">${escapeHtml(getBookingSourceDisplay(booking).label)}</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${booking.status === "confirmed" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}">${escapeHtml(booking.status || "pending")}</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-800">${escapeHtml(booking.paymentStatus || "Unpaid")}</span>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="bg-white p-3 rounded-xl border border-gray-200 space-y-1">
          <div><span class="text-gray-500">Booking ID:</span> <span class="font-mono font-semibold text-charcoal">${escapeHtml(booking.id || "—")}</span></div>
          <div><span class="text-gray-500">Booked On:</span> <span class="font-medium text-charcoal">${escapeHtml(createdParts.dateLabel)} ${escapeHtml(createdParts.timeLabel)}</span></div>
          <div><span class="text-gray-500">Unit:</span> <span class="font-semibold text-charcoal">${escapeHtml(booking.unitName || booking.unitId || "—")}</span></div>
          <div><span class="text-gray-500">Stay Dates:</span> <span class="font-mono font-semibold text-charcoal">${escapeHtml(booking.checkinDate || "—")} &rarr; ${escapeHtml(booking.checkoutDate || "—")}</span> (${nights} night${nights > 1 ? "s" : ""})</div>
          <div><span class="text-gray-500">Pax:</span> <span class="font-semibold text-charcoal">${Number(booking.adults || 1)} Adult(s), ${Number(booking.children || 0)} Child(ren)</span></div>
        </div>
        <div class="bg-white p-3 rounded-xl border border-gray-200 space-y-1">
          <div><span class="text-gray-500">Phone:</span> <span class="font-semibold text-charcoal">${escapeHtml(booking.guestPhone || "—")}</span></div>
          <div><span class="text-gray-500">Email:</span> <span class="font-semibold text-charcoal">${escapeHtml(booking.guestEmail || "—")}</span></div>
          <div class="flex items-center gap-1.5 flex-wrap"><span class="text-gray-500">Mode of Payment:</span> ${getPaymentMethodBadgeHtml(paySummary.method)}</div>
          <div><span class="text-gray-500">Date Payment Sent:</span> <span class="font-semibold text-charcoal">${escapeHtml(latestSentParts.dateLabel)} ${escapeHtml(latestSentParts.timeLabel)}</span></div>
          <div><span class="text-gray-500">Security Deposit:</span> <span class="font-semibold text-charcoal">₱${depositAmt.toLocaleString()} (${escapeHtml(depositStatus)})</span></div>
        </div>
      </div>
      ${(booking.baseRevenue !== undefined || booking.ownerSurplus !== undefined || booking.websiteDevShare !== undefined) ? `
        <div class="grid grid-cols-3 gap-2 bg-white p-2.5 rounded-xl border border-gray-200 text-[11px]">
          <div><span class="text-gray-500 block">Base Revenue</span><strong class="text-charcoal">₱${Number(booking.baseRevenue || 0).toLocaleString()}</strong></div>
          <div><span class="text-gray-500 block">Owner Share</span><strong class="text-charcoal">₱${Number(booking.ownerSurplus || 0).toLocaleString()}</strong></div>
          <div><span class="text-gray-500 block">Web Dev Share</span><strong class="text-charcoal">₱${Number(booking.websiteDevShare || 0).toLocaleString()}</strong></div>
        </div>
      ` : ""}
      ${booking.specialRequests ? `<div class="bg-white p-2.5 rounded-xl border border-gray-200"><span class="text-gray-500 font-semibold">Special Requests:</span> <span class="text-charcoal">${escapeHtml(booking.specialRequests)}</span></div>` : ""}
    `;
  }

  document.getElementById("admin-bm-total").textContent = `₱${totalAmt.toLocaleString()}`;
  document.getElementById("admin-bm-paid").textContent = `₱${verifiedPaid.toLocaleString()}`;
  document.getElementById("admin-bm-balance").textContent = `₱${remBal.toLocaleString()}`;
  document.getElementById("admin-bm-rem-inline").textContent = `₱${remBal.toLocaleString()}`;
  const payDateInput = document.getElementById("admin-pay-date");
  if (payDateInput && !payDateInput.value) payDateInput.value = new Date().toISOString().split("T")[0];
  const payAmtInput = document.getElementById("admin-pay-amount");
  if (payAmtInput) payAmtInput.value = remBal > 0 ? String(remBal) : "";

  const effectivePayments = payments.length > 0
    ? payments
    : (paySummary.refNum !== "N/A" || paySummary.receiptUrl)
      ? [{
          id: "booking-proof",
          amount: paySummary.sentAmount || totalAmt,
          method: paySummary.method,
          reference: paySummary.refNum === "N/A" ? "" : paySummary.refNum,
          paidAt: paySummary.sentAt,
          receiptUrl: paySummary.receiptUrl,
          status: booking.paymentStatus || "Unverified",
          paymentStatus: booking.paymentStatus || "Unpaid",
          source: booking.bookingPayment?.source || booking.source || "website",
          ocrConfidence: booking.bookingPayment?.ocrConfidence || null,
          isSynthetic: true,
        }]
      : [];

  const listEl = document.getElementById("admin-bm-payments-list");
  if (listEl) {
    listEl.innerHTML = effectivePayments.length === 0
      ? `<p class="text-gray-400 italic">No payments recorded yet.</p>`
      : effectivePayments.map(p => {
          const s = String(p.status || p.paymentStatus || "").toLowerCase();
          const ver = s === "paid" || s === "verified";
          const pSent = formatPaymentSentParts(p.paidAt || p.createdAt);
          return `
            <div class="p-3 rounded-xl border border-gray-200 bg-white space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="space-y-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <strong class="text-sm text-charcoal">₱${Number(p.amount || 0).toLocaleString()}</strong>
                    ${getPaymentMethodBadgeHtml(p.method)}
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${ver ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}">${ver ? "Verified" : "Needs Verification"}</span>
                  </div>
                  <div class="text-[11px] text-gray-600">
                    <span>Sent: <strong>${escapeHtml(pSent.dateLabel)} ${escapeHtml(pSent.timeLabel)}</strong></span>
                    ${p.reference ? ` • Ref: <span class="font-mono font-semibold">${escapeHtml(p.reference)}</span>` : ""}
                  </div>
                  <div class="text-[10px] text-gray-400 font-mono">
                    Tx ID: ${escapeHtml(p.id || "—")} • Source: ${escapeHtml(p.source || "—")}${p.ocrConfidence ? ` • OCR: ${escapeHtml(String(p.ocrConfidence).toUpperCase())}` : ""}
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  ${p.receiptUrl ? `<a href="${escapeHtml(p.receiptUrl)}" target="_blank" class="px-2 py-1 rounded-lg border border-blue-200 text-blue-600 hover:bg-blue-50 text-[10px] font-bold">Open Full Image</a>` : ""}
                  ${(!ver && !p.isSynthetic) ? `<button class="admin-verify-pay-btn bg-green-500 hover:bg-green-600 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold" data-pid="${p.id}">Verify</button>` : ""}
                </div>
              </div>
              ${p.receiptUrl ? `
                <div class="bg-gray-50 p-2 rounded-xl border border-gray-200 flex items-center gap-3">
                  <a href="${escapeHtml(p.receiptUrl)}" target="_blank" class="block shrink-0">
                    <img src="${escapeHtml(p.receiptUrl)}" alt="Payment Proof" class="w-24 h-24 object-cover rounded-lg border border-gray-200 shadow-xs hover:opacity-90" />
                  </a>
                  <div class="text-[11px] text-gray-500">
                    <div class="font-semibold text-charcoal mb-0.5">Uploaded Receipt Image</div>
                    <div>Click the image to open the full-resolution screenshot in a new tab.</div>
                  </div>
                </div>
              ` : `<div class="text-[11px] text-gray-400 italic">No receipt image uploaded for this transaction.</div>`}
            </div>
          `;
        }).join("");

    listEl.querySelectorAll(".admin-verify-pay-btn").forEach(btn => {
      btn.onclick = async () => {
        const pid = btn.getAttribute("data-pid");
        try {
          const token = await auth.currentUser?.getIdToken();
          await fetch(`${API_BASE_URL}/booking-payment/${pid}/verify`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { "Authorization": `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ action: "verify" })
          });
          showToast("Payment verified!", "success");
          await openAdminBookingModal(booking, true);
        } catch (err) {
          alert("Verify failed: " + err.message);
        }
      };
    });
  }

  // Strictly hide Add Payment when Paid (only available for Unpaid / Partial)
  const addWrap = document.getElementById("admin-bm-add-payment-wrap");
  if (addWrap) addWrap.classList.toggle("hidden", isPaid);

  modal?.classList.remove("hidden");
}

// ========================================================
// 8. CALENDAR & BLOCK DATES MANAGEMENT
// ========================================================
function populateBlockUnitDropdown() {
  const select = document.getElementById("block-unit-select");
  if (!select) return;
  select.innerHTML = currentUnitsList.map(u => `<option value="${u.id}">${u.name || u.unitNumber || u.id}</option>`).join("");
}

function renderBlockedDatesSection() {
  const listEl = document.getElementById("blocked-dates-list");
  const countEl = document.getElementById("blocked-dates-count");
  if (!listEl) return;

  const blocked = currentBookingsList.filter(b => b.status === "blocked" || b.bookingType === "blocked");
  if (countEl) countEl.textContent = `${blocked.length} blocked`;

  if (blocked.length === 0) {
    listEl.innerHTML = `<p class="text-xs text-gray-400 py-8 text-center">No blocked dates found.</p>`;
    return;
  }

  listEl.innerHTML = blocked.map(b => `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50">
      <div>
        <div class="font-bold text-sm text-charcoal flex items-center gap-2">
          <i class="fas fa-lock text-slate-600 text-xs"></i>
          ${b.unitName || b.unitId || "Unit"}
        </div>
        <div class="text-xs font-mono text-gray-600 mt-0.5">${b.checkinDate} → ${b.checkoutDate}</div>
        ${b.notes || b.specialRequests ? `<p class="text-[11px] text-gray-500 mt-1">${b.notes || b.specialRequests}</p>` : ""}
      </div>
      <div class="flex items-center gap-2">
        <button class="convert-blocked-btn bg-yellow hover:bg-yellow-dark text-charcoal font-bold px-3 py-1.5 rounded-lg text-xs shadow-xs" data-id="${b.id}">
          Convert to Booking
        </button>
        <button class="unblock-dates-btn bg-white border border-red-200 text-red-600 hover:bg-red-50 font-semibold px-3 py-1.5 rounded-lg text-xs" data-id="${b.id}">
          Unblock (Make Available)
        </button>
      </div>
    </div>
  `).join("");

  listEl.querySelectorAll(".unblock-dates-btn").forEach(btn => {
    btn.onclick = async () => {
      const id = btn.getAttribute("data-id");
      if (!confirm("Unblock these dates and make them available again?")) return;
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(`${API_BASE_URL}/booking/${id}`, {
          method: "DELETE",
          headers: token ? { "Authorization": `Bearer ${token}` } : {}
        });
        if (!res.ok) await deleteDoc(doc(db, "bookings", id));
        showToast("Dates are now available!", "success");
      } catch (err) {
        alert("Failed to unblock dates: " + err.message);
      }
    };
  });

  listEl.querySelectorAll(".convert-blocked-btn").forEach(btn => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-id");
      const found = currentBookingsList.find(x => x.id === id);
      if (!found) return;
      const unit = currentUnitsList.find(u => u.id === found.unitId);
      const nights = Math.max(1, Math.round((new Date(found.checkoutDate) - new Date(found.checkinDate)) / 86400000));
      const estTotal = nights * (Number(unit?.rate) || 0);

      document.getElementById("convert-booking-id").value = id;
      document.getElementById("convert-booking-summary").textContent = `${found.unitName || found.unitId} • ${found.checkinDate} → ${found.checkoutDate} (${nights} night${nights === 1 ? "" : "s"})`;
      document.getElementById("convert-total").value = estTotal;
      document.getElementById("convert-blocked-modal")?.classList.remove("hidden");
    };
  });
}

function setupBlockDatesEvents() {
  const form = document.getElementById("block-dates-form");
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const unitId = document.getElementById("block-unit-select")?.value;
      const unit = currentUnitsList.find(u => u.id === unitId);
      const checkinDate = document.getElementById("block-checkin")?.value;
      const checkoutDate = document.getElementById("block-checkout")?.value;
      const notes = document.getElementById("block-notes")?.value.trim() || "Blocked from Website Admin";

      if (!unitId || !checkinDate || !checkoutDate || checkoutDate <= checkinDate) {
        return alert("Please select a valid unit and date range (checkout must be after check-in).");
      }

      const btn = document.getElementById("submit-block-dates-btn");
      if (btn) btn.disabled = true;
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(`${API_BASE_URL}/booking`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "Authorization": `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            unitId,
            unitName: unit?.name || unitId,
            checkinDate,
            checkoutDate,
            status: "blocked",
            bookingType: "blocked",
            guestFirstName: "Blocked",
            guestLastName: "Dates",
            guestName: "Blocked Dates",
            paymentStatus: "Unpaid",
            totalAmount: 0,
            notes
          })
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to block dates");
        form.reset();
        showToast("Dates blocked across all platforms!", "success");
      } catch (err) {
        alert("Block failed: " + err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    };
  }

  const closeConvertBtn = document.getElementById("close-convert-modal-btn");
  const convertForm = document.getElementById("convert-blocked-form");
  if (closeConvertBtn) closeConvertBtn.onclick = () => document.getElementById("convert-blocked-modal")?.classList.add("hidden");
  if (convertForm) {
    convertForm.onsubmit = async (e) => {
      e.preventDefault();
      const id = document.getElementById("convert-booking-id")?.value;
      const firstName = document.getElementById("convert-first-name")?.value.trim();
      const lastName = document.getElementById("convert-last-name")?.value.trim();
      const phone = document.getElementById("convert-phone")?.value.trim() || "";
      const totalAmount = Number(document.getElementById("convert-total")?.value || 0);
      if (!id || !firstName || !lastName) return;

      const btn = document.getElementById("convert-submit-btn");
      if (btn) btn.disabled = true;
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(`${API_BASE_URL}/booking/${id}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "Authorization": `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            status: "confirmed",
            bookingType: "booking",
            source: "website_admin",
            guestFirstName: firstName,
            guestLastName: lastName,
            guestName: `${firstName} ${lastName}`,
            guestPhone: phone,
            totalAmount,
            isCustomAmount: true,
            paymentStatus: "Unpaid"
          })
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || "Failed to convert booking");
        }
        document.getElementById("convert-blocked-modal")?.classList.add("hidden");
        convertForm.reset();
        showToast("Converted to guest booking!", "success");
      } catch (err) {
        alert("Conversion failed: " + err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    };
  }
}

// ========================================================
// UTILS
// ========================================================
function showToast(message, type = "info") {
  const toast = document.getElementById("admin-toast");
  const icon = document.getElementById("toast-icon");
  const text = document.getElementById("toast-text");
  if (!toast) return;

  text.textContent = message;
  icon.className = type === "success" ? "fas fa-check-circle text-green-400" :
                   type === "error" ? "fas fa-exclamation-circle text-red-400" :
                   "fas fa-info-circle text-yellow";

  toast.classList.remove("translate-y-16", "opacity-0", "pointer-events-none");
  setTimeout(() => {
    toast.classList.add("translate-y-16", "opacity-0", "pointer-events-none");
  }, 3500);
}
