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
  DEFAULT_WEB_DEV_MARKUP_PER_NIGHT,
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
let activeDashboardPeriod = "all";
let dashboardPeriodBound = false;
let bookingVisibleLimit = 50;
let bookingRenderRaf = 0;
let paymentSettingsLoadedOnce = false;
let currentChatsList = [];
let activeChatId = null;
let activeProofBooking = null;
let activeProofItems = [];
let activeProofIndex = 0;
let proofZoom = 1;
let proofRotation = 0;

// Temporary gallery images & preserved calendar links for the unit modal currently being edited
let modalUnitImages = [];
let modalCoverImage = "";
let editingUnitExistingCalendars = {};
let replaceImageIndex = -1;
let siteContentFaqs = [];
let siteContentLoadedOnce = false;

// Initialize safely whether DOM is already ready or still loading
function refreshLucideIcons() {
  try {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      window.lucide.createIcons();
    }
  } catch (_) {}
}

function openDialogEl(el) {
  if (!el) return;
  if (typeof el.showModal === "function") {
    if (!el.open) el.showModal();
  } else {
    el.classList.remove("hidden");
  }
}

function closeDialogEl(el) {
  if (!el) return;
  if (typeof el.close === "function") {
    if (el.open) {
      el.close();
      el.returnValue = "";
    }
  } else {
    el.classList.add("hidden");
  }
}

function initDialogOverlays() {
  const dialogs = document.querySelectorAll("dialog");
  dialogs.forEach((d) => {
    d.addEventListener("close", () => {
      d.returnValue = "";
    });
  });

  // Progressive fallback for browsers without native <dialog closedby="any">
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e, dialog)) closeDialogEl(dialog);
      });
    });
  }
}

function initThemeSwitcher() {
  const STORAGE_KEY = "mp-admin-theme";
  const mql = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const meta = document.querySelector('meta[name="color-scheme"]');
  const btns = document.querySelectorAll(".theme-choice-btn");
  const systemLabelEl = document.getElementById("theme-system-label");

  const getStoredPref = () => {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      return val === "light" || val === "dark" ? val : "system";
    } catch (_) {
      return "system";
    }
  };

  const applyTheme = (pref) => {
    const systemDark = Boolean(mql?.matches);
    const resolvedDark = pref === "dark" || (pref === "system" && systemDark);
    if (meta) {
      meta.content = pref === "light" || pref === "dark" ? pref : "light dark";
    }
    document.documentElement.classList.toggle("dark", resolvedDark);

    if (systemLabelEl) {
      systemLabelEl.textContent = systemDark ? "Auto" : "Auto";
      const sysBtn = systemLabelEl.closest("button");
      if (sysBtn) {
        sysBtn.title = `System (Currently ${systemDark ? "dark" : "light"})`;
      }
    }

    btns.forEach((btn) => {
      const choice = btn.getAttribute("data-theme-choice");
      const active = choice === pref;
      btn.classList.toggle("bg-white", active);
      btn.classList.toggle("dark:bg-zinc-900", active);
      btn.classList.toggle("text-zinc-900", active);
      btn.classList.toggle("dark:text-zinc-50", active);
      btn.classList.toggle("shadow-xs", active);
      btn.classList.toggle("text-zinc-600", !active);
      btn.classList.toggle("dark:text-zinc-400", !active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  };

  const setPref = (nextPref) => {
    try {
      if (nextPref === "light" || nextPref === "dark") {
        localStorage.setItem(STORAGE_KEY, nextPref);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (_) {}
    applyTheme(nextPref);
  };

  btns.forEach((btn) => {
    btn.onclick = () => {
      const choice = btn.getAttribute("data-theme-choice") || "system";
      setPref(choice);
    };
  });

  // React cleanly when OS preference changes without wiping explicit user pins
  mql?.addEventListener?.("change", () => {
    applyTheme(getStoredPref());
  });

  // Stay synced across tabs
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) applyTheme(getStoredPref());
  });

  applyTheme(getStoredPref());
}

function initShellNavigationExtras() {
  const sidebar = document.getElementById("admin-sidebar");
  const openBtn = document.getElementById("mobile-sidebar-open-btn");
  const closeBtn = document.getElementById("mobile-sidebar-close-btn");
  const backdrop = document.getElementById("mobile-sidebar-backdrop");

  const isDrawerOpen = () => sidebar && !sidebar.classList.contains("-translate-x-full") && window.innerWidth < 768;

  const closeSidebar = (restoreFocus = false) => {
    const wasOpen = isDrawerOpen();
    sidebar?.classList.add("-translate-x-full");
    backdrop?.classList.add("hidden");
    openBtn?.setAttribute("aria-expanded", "false");
    if (restoreFocus && wasOpen && openBtn && typeof openBtn.focus === "function") {
      openBtn.focus();
    }
  };
  const openSidebar = () => {
    sidebar?.classList.remove("-translate-x-full");
    backdrop?.classList.remove("hidden");
    openBtn?.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => closeBtn?.focus?.());
  };

  if (openBtn) openBtn.onclick = openSidebar;
  if (closeBtn) closeBtn.onclick = () => closeSidebar(true);
  if (backdrop) backdrop.onclick = () => closeSidebar(true);

  const focusBookingsSearch = () => {
    const bookingsTabBtn = document.querySelector('.nav-tab-btn[data-tab="tab-bookings"]');
    if (bookingsTabBtn && !bookingsTabBtn.classList.contains("active")) {
      bookingsTabBtn.click();
    }
    requestAnimationFrame(() => {
      const input = document.getElementById("admin-bookings-search");
      input?.focus();
      input?.select();
    });
  };

  const cmdkBtn = document.getElementById("admin-cmdk-btn");
  if (cmdkBtn) cmdkBtn.onclick = focusBookingsSearch;

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isDrawerOpen() && !document.querySelector("dialog[open]")) {
      e.preventDefault();
      closeSidebar(true);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      focusBookingsSearch();
    }
  });

  window.__closeAdminMobileSidebar = () => closeSidebar(false);
}

function initAdmin() {
  console.log("[MP Admin] Initializing Admin Portal...");
  try { initDialogOverlays(); } catch(e) { console.error("[MP Admin] initDialogOverlays error:", e); }
  try { initThemeSwitcher(); } catch(e) { console.error("[MP Admin] initThemeSwitcher error:", e); }
  try { initShellNavigationExtras(); } catch(e) { console.error("[MP Admin] initShellNavigationExtras error:", e); }
  try { setupAuthListeners(); } catch(e) { console.error("[MP Admin] setupAuthListeners error:", e); }
  try { setupTabNavigation(); } catch(e) { console.error("[MP Admin] setupTabNavigation error:", e); }
  try { setupUnitModalEvents(); } catch(e) { console.error("[MP Admin] setupUnitModalEvents error:", e); }
  try { setupBookingEvents(); } catch(e) { console.error("[MP Admin] setupBookingEvents error:", e); }
  try { setupAdminBookingModalEvents(); } catch(e) { console.error("[MP Admin] setupAdminBookingModalEvents error:", e); }
  try { setupBlockDatesEvents(); } catch(e) { console.error("[MP Admin] setupBlockDatesEvents error:", e); }
  try { setupLiveChatEvents(); } catch(e) { console.error("[MP Admin] setupLiveChatEvents error:", e); }
  try { setupPaymentSettingsEvents(); } catch(e) { console.error("[MP Admin] setupPaymentSettingsEvents error:", e); }
  try { setupAdminAuditEvents(); } catch(e) { console.error("[MP Admin] setupAdminAuditEvents error:", e); }
  try { setupCalendarMatrixAndPricingEvents(); } catch(e) { console.error("[MP Admin] setupCalendarMatrixAndPricingEvents error:", e); }
  try { setupSiteContentEvents(); } catch(e) { console.error("[MP Admin] setupSiteContentEvents error:", e); }
  refreshLucideIcons();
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
    try { loadSiteContent(); } catch(e) { console.error("loadSiteContent error:", e); }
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
        errorMsg.innerHTML = `<i data-lucide="alert-circle" class="w-4 h-4 shrink-0 mt-0.5"></i> <span>${escapeHtml(errText)}</span>`;
        errorMsg.classList.remove("hidden");
        errorMsg.style.display = "flex";
        refreshLucideIcons();
      } else {
        errorMsg.classList.add("hidden");
        errorMsg.style.display = "none";
      }
    }

    if (successMsg) {
      if (successText) {
        successMsg.innerHTML = `<i data-lucide="check-circle-2" class="w-4 h-4 shrink-0 mt-0.5"></i> <span>${escapeHtml(successText)}</span>`;
        successMsg.classList.remove("hidden");
        successMsg.style.display = "flex";
        refreshLucideIcons();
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
    submitBtn.textContent = isRegisterMode ? "Creating Account..." : "Verifying Credentials...";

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
        t.classList.remove("bg-zinc-100", "dark:bg-zinc-800/90", "text-zinc-900", "dark:text-zinc-50", "border-prime-blue", "active");
        t.classList.add("text-zinc-600", "dark:text-zinc-400", "border-transparent");
      });
      tab.classList.add("bg-zinc-100", "dark:bg-zinc-800/90", "text-zinc-900", "dark:text-zinc-50", "border-prime-blue", "active");
      tab.classList.remove("text-zinc-600", "dark:text-zinc-400", "border-transparent");

      contents.forEach(c => c.classList.add("hidden"));
      const targetContent = document.getElementById(targetId);
      if (targetContent) targetContent.classList.remove("hidden");
      if (typeof window.__closeAdminMobileSidebar === "function") window.__closeAdminMobileSidebar();

      // Update titles and header button
      if (targetId === "tab-dashboard") {
        pageTitle.textContent = "Developer Earnings Dashboard";
        topActionBtn.classList.add("hidden");
        renderDevDashboard();
      } else if (targetId === "tab-units") {
        pageTitle.textContent = "Units & Photo Management";
        topActionBtn.classList.remove("hidden");
        topActionBtn.innerHTML = `<i data-lucide="plus" class="w-3.5 h-3.5"></i><span>Add New Unit</span>`;
        topActionBtn.onclick = () => openUnitEditModal(null);
        refreshLucideIcons();
      } else if (targetId === "tab-bookings") {
        pageTitle.textContent = "Bookings & Payments";
        topActionBtn.classList.add("hidden");
      } else if (targetId === "tab-calendar") {
        pageTitle.textContent = "Calendar & Block Dates";
        topActionBtn.classList.add("hidden");
        populateBlockUnitDropdown();
        renderBlockedDatesSection();
        renderAdminAvailabilityMatrix();
        renderCalendarSyncStatus();
        renderPriceOverridesSection();
      } else if (targetId === "tab-content") {
        pageTitle.textContent = "Site Content & FAQs";
        topActionBtn.classList.add("hidden");
        if (!siteContentLoadedOnce) loadSiteContent();
      } else if (targetId === "tab-chats") {
        pageTitle.textContent = "Live Guest Support & AI Chats";
        topActionBtn.classList.add("hidden");
      } else if (targetId === "tab-audit") {
        pageTitle.textContent = "Money Audit Log";
        topActionBtn.classList.add("hidden");
        loadAdminAuditLogs();
      } else if (targetId === "tab-settings") {
        pageTitle.textContent = "Payment QR & Bank Details";
        topActionBtn.classList.add("hidden");
      }
    };
  });

  // Top Action default (hidden on Dashboard tab)
  if (topActionBtn) {
    topActionBtn.onclick = () => openUnitEditModal(null);
  }
  setupDashboardPeriodButtons();
}

// ========================================================
// 3. UNITS & PHOTO MANAGEMENT (CRUD + WebP Canvas Compression)
// ========================================================
async function loadUnits() {
  const grid = document.getElementById("admin-units-grid");
  if (!grid) return;

  grid.innerHTML = `
    <div class="col-span-full py-12 text-center text-zinc-400">
      <i data-lucide="loader-2" class="w-6 h-6 mx-auto mb-2 animate-spin text-prime-blue dark:text-[#60A5FA]"></i>
      <p class="text-xs">Loading units from Firestore...</p>
    </div>
  `;
  refreshLucideIcons();

  try {
    const snap = await getDocs(collection(db, "units"));
    currentUnitsList = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    populateBlockUnitDropdown();
    renderCalendarSyncStatus();

    if (currentUnitsList.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full py-16 text-center bg-white dark:bg-[#18181B] rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-8">
          <i data-lucide="building-2" class="w-8 h-8 mx-auto text-zinc-300 dark:text-zinc-600 mb-3"></i>
          <h3 class="font-semibold text-sm text-zinc-800 dark:text-zinc-200">No units setup yet</h3>
          <p class="text-xs text-zinc-400 mt-1 mb-4">Click below to add your first staycation unit.</p>
          <button class="bg-prime-blue hover:bg-harbor-blue text-white text-xs font-semibold px-4 py-2 rounded-lg" onclick="document.getElementById('top-action-btn').click()">
            + Add First Unit
          </button>
        </div>
      `;
      refreshLucideIcons();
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
        <div class="bg-white dark:bg-[#18181B] rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col group transition-colors">
          <div class="relative aspect-[16/10] bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
            <img src="${cover}" alt="${escapeHtml(unit.name)}" class="w-full h-full object-cover" onerror="this.src='/images/living_room.jpg'" />
            <div class="absolute top-2.5 left-2.5">
              <span class="text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-wide ${isAvailable ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}">
                ${escapeHtml(unit.status || 'available')}
              </span>
            </div>
            <div class="absolute bottom-2.5 right-2.5 bg-midnight-navy/90 text-white font-semibold text-xs tabular-nums px-2.5 py-1 rounded-md border border-zinc-700/70">
              Website: ₱${websitePrice.toLocaleString()} / night
            </div>
          </div>

          <div class="p-4 flex-1 flex flex-col justify-between">
            <div>
              <span class="text-[11px] text-zinc-400 font-medium uppercase tracking-wider block mb-0.5">${escapeHtml(unit.tower || "Shore Residences")}</span>
              <h3 class="font-semibold text-zinc-900 dark:text-zinc-50 text-base mb-2">${escapeHtml(unit.name)}</h3>
              <div class="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400 mb-3">
                <span class="inline-flex items-center gap-1"><i data-lucide="users" class="w-3.5 h-3.5"></i> Max ${unit.maxOccupancy || 4} guests</span>
                <span class="inline-flex items-center gap-1"><i data-lucide="images" class="w-3.5 h-3.5"></i> ${(unit.images || []).length} photos</span>
              </div>

              <div class="bg-zinc-50 dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-lg p-3 mb-4 space-y-2">
                <div class="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>Base Price (API):</span>
                  <strong class="text-zinc-900 dark:text-zinc-100 tabular-nums">₱${basePrice.toLocaleString()}/night</strong>
                </div>
                <div class="flex items-center gap-2">
                  <div class="flex-1">
                    <label class="block text-[10px] font-medium text-amber-700 dark:text-amber-400 uppercase mb-0.5">Website Price (₱)</label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value="${websitePrice}"
                      data-id="${unit.id}"
                      class="quick-website-price-input w-full h-8 bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-700 rounded-md px-2.5 text-xs font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-yellow/50 outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    data-id="${unit.id}"
                    class="save-website-price-btn mt-4 h-8 px-3 rounded-md bg-prime-blue hover:bg-harbor-blue text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Save
                  </button>
                </div>
                <div class="text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums flex flex-wrap gap-x-2 gap-y-0.5">
                  <span>Rev: <strong class="text-zinc-800 dark:text-zinc-200">₱${basePrice.toLocaleString()}</strong></span>
                  <span>·</span>
                  <span>Owner: <strong class="text-zinc-800 dark:text-zinc-200">₱${ownerShare.toLocaleString()}</strong></span>
                  <span>·</span>
                  <span>Web Dev: <strong class="text-zinc-800 dark:text-zinc-200">₱${webDevShare.toLocaleString()}</strong></span>
                </div>
              </div>
            </div>

            <div class="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <button
                class="edit-unit-btn h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#111113] hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                data-id="${unit.id}"
              >
                <i data-lucide="pencil" class="w-3.5 h-3.5"></i> Edit Details &amp; Photos
              </button>
              <button
                class="delete-unit-btn text-zinc-400 hover:text-red-600 dark:hover:text-red-400 p-1.5 rounded-md text-xs transition-colors cursor-pointer"
                data-id="${unit.id}"
                title="Delete unit"
                aria-label="Delete unit"
              >
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join("");
    refreshLucideIcons();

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
  const imgReplacer = document.getElementById("form-image-replacer");
  const imgUrlInput = document.getElementById("form-image-url-input");
  const addImgUrlBtn = document.getElementById("form-add-image-url-btn");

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

  closeBtn.onclick = () => closeDialogEl(modal);
  cancelBtn.onclick = () => closeDialogEl(modal);

  async function uploadCompressedUnitImage(file) {
    const compressedBlob = await compressImageToWebP(file, 1280, 0.82);
    const fileName = `unit_img_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.webp`;
    const storageReference = ref(storage, `units/${fileName}`);
    const snapshot = await uploadBytes(storageReference, compressedBlob, {
      contentType: "image/webp",
      cacheControl: "public, max-age=31536000"
    });
    return await getDownloadURL(snapshot.ref);
  }

  // Add photo by URL (no re-upload needed)
  if (addImgUrlBtn && imgUrlInput) {
    addImgUrlBtn.onclick = () => {
      const url = imgUrlInput.value.trim();
      if (!url || (!/^https?:\/\//i.test(url) && !url.startsWith("/"))) {
        showToast("Enter a valid image URL starting with https:// or /", "error");
        imgUrlInput.focus();
        return;
      }
      modalUnitImages.push(url);
      if (!modalCoverImage) modalCoverImage = url;
      imgUrlInput.value = "";
      renderModalGallery();
      showToast("Photo URL added! Click Save Unit to publish.", "success");
    };
  }

  // Replace existing photo in-place
  if (imgReplacer) {
    imgReplacer.onchange = async (e) => {
      const file = e.target.files?.[0];
      const targetIdx = replaceImageIndex;
      replaceImageIndex = -1;
      imgReplacer.value = "";
      if (!file || targetIdx < 0 || targetIdx >= modalUnitImages.length) return;

      const oldUrl = modalUnitImages[targetIdx];
      showToast("Compressing & replacing photo...", "info");
      try {
        const downloadUrl = await uploadCompressedUnitImage(file);
        modalUnitImages[targetIdx] = downloadUrl;
        if (modalCoverImage === oldUrl) modalCoverImage = downloadUrl;
        renderModalGallery();
        showToast("Photo replaced! Click Save Unit to publish.", "success");
      } catch (err) {
        console.error("Photo replace upload failed, using data URL fallback:", err);
        const reader = new FileReader();
        reader.onload = () => {
          modalUnitImages[targetIdx] = reader.result;
          if (modalCoverImage === oldUrl) modalCoverImage = reader.result;
          renderModalGallery();
          showToast("Photo replaced locally — click Save Unit.", "info");
        };
        reader.readAsDataURL(file);
      }
    };
  }

  // In-Browser WebP Image Compression and Upload Handler
  imgUploader.onchange = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    showToast(`Optimizing & uploading ${files.length} photo(s)...`, "info");

    for (const file of files) {
      try {
        const downloadUrl = await uploadCompressedUnitImage(file);
        modalUnitImages.push(downloadUrl);
        if (!modalCoverImage) modalCoverImage = downloadUrl;

        renderModalGallery();
        showToast("Photo uploaded successfully (WebP optimized)!", "success");
      } catch (err) {
        console.error("Image upload failed, fallback to base64 preview:", err);
        const reader = new FileReader();
        reader.onload = () => {
          modalUnitImages.push(reader.result);
          if (!modalCoverImage) modalCoverImage = reader.result;
          renderModalGallery();
        };
        reader.readAsDataURL(file);
      }
    }
    imgUploader.value = "";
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
      const bookingcomIcal = document.getElementById("form-unit-bookingcom-ical")?.value.trim() || "";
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
          ...editingUnitExistingCalendars,
          airbnb: airbnbIcal || "",
          bookingcom: bookingcomIcal || "",
          bookingCom: bookingcomIcal || "",
        },
        updatedAt: serverTimestamp()
      };

      await setDoc(doc(db, "units", unitId), unitPayload, { merge: true });

      // Invalidate website catalog cache
      localStorage.removeItem("mp_units_catalog_v2");
      localStorage.removeItem("mp_units_timestamp_v2");

      showToast("Unit saved successfully!", "success");
      closeDialogEl(modal);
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
      rateInput.classList.add("bg-zinc-100", "dark:bg-zinc-800/80", "cursor-not-allowed");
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
    const bookingcomEl = document.getElementById("form-unit-bookingcom-ical");
    if (bookingcomEl) {
      bookingcomEl.value = unit.calendars?.bookingcom || unit.calendars?.bookingCom || "";
    }
    editingUnitExistingCalendars = unit.calendars && typeof unit.calendars === "object" ? { ...unit.calendars } : {};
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
      rateInput.classList.remove("bg-zinc-100", "dark:bg-zinc-800/80", "cursor-not-allowed");
    }
    if (splitPreview) {
      splitPreview.textContent = `Owner: ₱${OWNER_WEBSITE_MARKUP_PER_NIGHT} · Web Dev: Surplus`;
    }
    editingUnitExistingCalendars = {};
    modalUnitImages = [];
    modalCoverImage = "";
  }

  renderModalGallery();
  openDialogEl(modal);
}

function renderModalGallery() {
  const container = document.getElementById("unit-images-gallery");
  if (!container) return;

  if (modalUnitImages.length === 0) {
    container.innerHTML = `
      <div class="col-span-full py-6 text-center text-zinc-400 text-xs">
        <i data-lucide="image" class="w-6 h-6 mx-auto mb-1 text-zinc-300 dark:text-zinc-600"></i>
        <p>No photos uploaded yet. Click "Upload Photos" above.</p>
      </div>
    `;
    refreshLucideIcons();
    return;
  }

  container.innerHTML = modalUnitImages.map((src, idx) => {
    const isCover = src === modalCoverImage;
    const safeSrc = escapeHtml(src);
    return `
      <div class="rounded-lg overflow-hidden bg-white dark:bg-[#111113] border-2 ${isCover ? 'border-prime-blue' : 'border-zinc-200 dark:border-zinc-700'} flex flex-col">
        <div class="relative aspect-square bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
          <img src="${safeSrc}" alt="Unit photo ${idx + 1}" class="w-full h-full object-cover" onerror="this.src='/images/living_room.jpg'" />
          ${isCover ? '<span class="absolute top-1 left-1 bg-prime-blue text-white text-[9px] font-semibold px-1.5 py-0.5 rounded shadow-xs">Cover</span>' : `<span class="absolute top-1 left-1 bg-black/60 text-white text-[9px] font-mono px-1.5 py-0.5 rounded">#${idx + 1}</span>`}
        </div>
        <div class="flex items-center justify-between gap-0.5 p-1 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B]">
          <div class="flex items-center gap-0.5">
            <button type="button" class="move-photo-left-btn p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30 cursor-pointer" title="Move left" data-index="${idx}" ${idx === 0 ? "disabled" : ""}>
              <i data-lucide="arrow-left" class="w-3 h-3"></i>
            </button>
            <button type="button" class="move-photo-right-btn p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30 cursor-pointer" title="Move right" data-index="${idx}" ${idx === modalUnitImages.length - 1 ? "disabled" : ""}>
              <i data-lucide="arrow-right" class="w-3 h-3"></i>
            </button>
          </div>
          <div class="flex items-center gap-0.5">
            ${!isCover ? `
              <button type="button" class="set-cover-btn p-1 rounded text-prime-blue hover:bg-morning-blue dark:hover:bg-prime-blue/20 cursor-pointer" title="Set as cover photo" data-index="${idx}">
                <i data-lucide="star" class="w-3 h-3"></i>
              </button>
            ` : ''}
            <button type="button" class="replace-photo-btn p-1 rounded text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer" title="Replace photo" data-index="${idx}">
              <i data-lucide="refresh-cw" class="w-3 h-3"></i>
            </button>
            <button type="button" class="del-photo-btn p-1 rounded text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer" title="Delete photo" data-index="${idx}">
              <i data-lucide="trash-2" class="w-3 h-3"></i>
            </button>
          </div>
        </div>
      </div>
    `;
  }).join("");
  refreshLucideIcons();

  container.querySelectorAll(".move-photo-left-btn").forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.getAttribute("data-index"), 10);
      if (idx <= 0) return;
      [modalUnitImages[idx - 1], modalUnitImages[idx]] = [modalUnitImages[idx], modalUnitImages[idx - 1]];
      renderModalGallery();
    };
  });

  container.querySelectorAll(".move-photo-right-btn").forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.getAttribute("data-index"), 10);
      if (idx >= modalUnitImages.length - 1) return;
      [modalUnitImages[idx + 1], modalUnitImages[idx]] = [modalUnitImages[idx], modalUnitImages[idx + 1]];
      renderModalGallery();
    };
  });

  container.querySelectorAll(".replace-photo-btn").forEach(btn => {
    btn.onclick = () => {
      replaceImageIndex = parseInt(btn.getAttribute("data-index"), 10);
      document.getElementById("form-image-replacer")?.click();
    };
  });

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
      const removed = modalUnitImages[idx];
      modalUnitImages.splice(idx, 1);
      if (modalCoverImage === removed) {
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
    return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">Not Specified</span>`;
  }
  const lower = raw.toLowerCase();
  if (lower.includes("gcash")) {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">GCash</span>`;
  }
  if (lower.includes("union")) {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">UnionBank</span>`;
  }
  return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">${escapeHtml(raw)}</span>`;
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

function isOtaSourceValue(src) {
  const low = String(src || "").trim().toLowerCase();
  return low.includes("airbnb") || low.includes("booking");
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
      badgeClass: "text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800",
      lucideIcon: "globe",
    };
  }
  if (!raw || low === "direct" || low === "direct booking") {
    return {
      label: "Direct Booking",
      badgeClass: "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800",
      lucideIcon: "building-2",
    };
  }
  if (low.includes("airbnb")) {
    return {
      label: "Airbnb",
      badgeClass: "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800",
      lucideIcon: "home",
    };
  }
  if (low.includes("booking")) {
    return {
      label: "Booking.com",
      badgeClass: "text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800",
      lucideIcon: "hotel",
    };
  }
  return {
    label: raw,
    badgeClass: "text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700",
    lucideIcon: "tag",
  };
}

function getPaymentReceiptUrl(p) {
  if (!p) return "";
  return p.receiptUrl || p.paymentReceiptUrl || p.imageUrl || p.proofUrl || "";
}

function resolveBookingLatestPaymentSummary(b) {
  const linked = currentBookingPaymentsMap.get(b.id) || [];
  const latest = linked[0] || null;
  const refNum =
    latest?.reference ||
    b.paymentReference ||
    b.bookingPayment?.reference ||
    b.reservationCode ||
    "N/A";
  const method =
    latest?.method ||
    b.paymentMethod ||
    b.bookingPayment?.method ||
    "";
  const receiptUrl =
    getPaymentReceiptUrl(latest) ||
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
    renderDevDashboard();
    renderBlockedDatesSection();
    renderAdminAvailabilityMatrix();
  }, (err) => {
    console.warn("Bookings listener error:", err);
  });
}

async function quickApproveBookingById(bId, fallbackBooking = null) {
  const token = await auth.currentUser?.getIdToken();
  const paymentsQuery = query(collection(db, "booking-payments"), where("bookingId", "==", bId));
  const pSnap = await getDocs(paymentsQuery);

  let latestSummary = null;
  let verifiedCount = 0;

  for (const pDoc of pSnap.docs) {
    const pData = pDoc.data() || {};
    const statusLower = String(pData.status || "").trim().toLowerCase();
    if (statusLower === "rejected" || statusLower === "paid" || statusLower === "verified") {
      continue;
    }

    const res = await fetch(`${API_BASE_URL}/booking-payment/${pDoc.id}/verify`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action: "verify" }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || `Failed to verify payment ${pDoc.id}`);
    }
    latestSummary = json.summary || latestSummary;
    verifiedCount += 1;
  }

  const bookingRef = doc(db, "bookings", bId);
  if (verifiedCount > 0) {
    const nextPaymentStatus = latestSummary?.paymentStatus || "Paid";
    await updateDoc(bookingRef, {
      status: "confirmed",
      updatedAt: serverTimestamp(),
    });
    showToast(`Booking approved & deposit waterfall applied (${nextPaymentStatus}).`, "success");
    return nextPaymentStatus;
  }

  const bDoc = currentBookingsById.get(bId) || fallbackBooking;
  const currentPaymentStatus = String(bDoc?.paymentStatus || "Unpaid");
  await updateDoc(bookingRef, {
    status: "confirmed",
    updatedAt: serverTimestamp(),
  });
  showToast(
    pSnap.empty
      ? `Booking confirmed (no linked payment records to verify — payment remains ${currentPaymentStatus}).`
      : `Booking confirmed (${currentPaymentStatus}).`,
    pSnap.empty ? "info" : "success"
  );
  return currentPaymentStatus;
}

async function cancelBookingById(bId) {
  await updateDoc(doc(db, "bookings", bId), {
    status: "cancelled",
    paymentStatus: "Cancelled",
    updatedAt: serverTimestamp()
  });
  showToast("Booking has been cancelled.", "info");
}

function setupBookingEvents() {
  const filterBtns = document.querySelectorAll(".booking-filter-btn");
  filterBtns.forEach(btn => {
    btn.onclick = () => {
      filterBtns.forEach(b => {
        b.classList.remove("bg-white", "dark:bg-zinc-800", "text-zinc-900", "dark:text-zinc-50", "shadow-xs", "active");
        b.classList.add("text-zinc-600", "dark:text-zinc-400");
      });
      btn.classList.add("bg-white", "dark:bg-zinc-800", "text-zinc-900", "dark:text-zinc-50", "shadow-xs", "active");
      btn.classList.remove("text-zinc-600", "dark:text-zinc-400");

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
        if (bId) quickApproveBookingById(bId).catch((err) => alert("Approval failed: " + err.message));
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

  // Sync Calendars Button (Bookings tab)
  const syncCalendarsBtn = document.getElementById("admin-sync-calendars-btn");
  if (syncCalendarsBtn) {
    syncCalendarsBtn.onclick = () =>
      runGlobalCalendarSync(syncCalendarsBtn, document.getElementById("admin-sync-icon"));
  }
  const proofModal = document.getElementById("proof-inspect-modal");
  const closeProofBtn = document.getElementById("close-proof-modal-btn");
  const approveProofBtn = document.getElementById("proof-approve-booking-btn");
  const cancelProofBtn = document.getElementById("proof-cancel-booking-btn");
  const prevProofBtn = document.getElementById("proof-prev-btn");
  const nextProofBtn = document.getElementById("proof-next-btn");
  const zoomOutBtn = document.getElementById("proof-zoom-out-btn");
  const zoomInBtn = document.getElementById("proof-zoom-in-btn");
  const zoomResetBtn = document.getElementById("proof-zoom-reset-btn");
  const rotateBtn = document.getElementById("proof-rotate-btn");
  const proofImg = document.getElementById("proof-modal-img");
  const proofViewport = document.getElementById("proof-viewport");

  if (closeProofBtn) closeProofBtn.onclick = () => closeDialogEl(proofModal);
  if (prevProofBtn) prevProofBtn.onclick = () => stepProofViewer(-1);
  if (nextProofBtn) nextProofBtn.onclick = () => stepProofViewer(1);
  if (zoomOutBtn) zoomOutBtn.onclick = () => setProofZoom(proofZoom - 0.35);
  if (zoomInBtn) zoomInBtn.onclick = () => setProofZoom(proofZoom + 0.35);
  if (zoomResetBtn) {
    zoomResetBtn.onclick = () => {
      proofRotation = 0;
      setProofZoom(1);
    };
  }
  if (rotateBtn) {
    rotateBtn.onclick = () => {
      proofRotation = (proofRotation + 90) % 360;
      applyProofImageTransform();
    };
  }
  if (proofImg) {
    proofImg.onclick = () => {
      setProofZoom(proofZoom > 1.05 ? 1 : 2);
    };
  }
  if (proofViewport) {
    proofViewport.addEventListener("wheel", (e) => {
      if (!proofModal?.open) return;
      if (e.ctrlKey || e.metaKey || proofZoom > 1) {
        e.preventDefault();
        setProofZoom(proofZoom + (e.deltaY < 0 ? 0.2 : -0.2));
      }
    }, { passive: false });
  }

  document.addEventListener("keydown", (e) => {
    if (!proofModal?.open) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepProofViewer(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepProofViewer(1);
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      setProofZoom(proofZoom + 0.35);
    } else if (e.key === "-") {
      e.preventDefault();
      setProofZoom(proofZoom - 0.35);
    } else if (e.key === "0") {
      e.preventDefault();
      proofRotation = 0;
      setProofZoom(1);
    } else if (e.key.toLowerCase() === "r") {
      e.preventDefault();
      proofRotation = (proofRotation + 90) % 360;
      applyProofImageTransform();
    }
  });

  if (approveProofBtn) approveProofBtn.onclick = async () => {
    if (!activeProofBooking) return;
    const targetBookingId = activeProofBooking.id;
    approveProofBtn.disabled = true;
    try {
      await quickApproveBookingById(targetBookingId, activeProofBooking);
      closeDialogEl(proofModal);
      const drawerEl = document.getElementById("admin-booking-modal");
      if (drawerEl?.open && activeAdminModalBooking?.id === targetBookingId) {
        const refreshedSnap = await getDoc(doc(db, "bookings", targetBookingId));
        const updated = refreshedSnap.exists()
          ? { id: refreshedSnap.id, ...refreshedSnap.data() }
          : { ...activeAdminModalBooking, status: "confirmed", paymentStatus: "Paid" };
        await openAdminBookingModal(updated, true);
      }
    } catch (e) {
      alert("Approval error: " + e.message);
    } finally {
      approveProofBtn.disabled = false;
    }
  };

  if (cancelProofBtn) cancelProofBtn.onclick = async () => {
    if (!activeProofBooking) return;
    const targetBookingId = activeProofBooking.id;
    if (confirm("Are you sure you want to decline this booking? Dates will be freed up.")) {
      try {
        await cancelBookingById(targetBookingId);
        closeDialogEl(proofModal);
        const drawerEl = document.getElementById("admin-booking-modal");
        if (drawerEl?.open && activeAdminModalBooking?.id === targetBookingId) {
          closeDialogEl(drawerEl);
        }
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
  } else if (filter === "direct") {
    filtered = activeBookingsList.filter(b => getBookingSourceDisplay(b).label === "Direct Booking");
  } else if (filter === "airbnb") {
    filtered = activeBookingsList.filter(b => getBookingSourceDisplay(b).label === "Airbnb");
  } else if (filter === "booking.com") {
    filtered = activeBookingsList.filter(b => getBookingSourceDisplay(b).label === "Booking.com");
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
      const haystack = `${b.bookingRef || ""} ${b.id || ""} ${b.unitName || ""} ${b.unitId || ""} ${b.guestFirstName || ""} ${b.guestLastName || ""} ${b.guestPhone || ""} ${b.guestEmail || ""} ${paySummary.refNum || ""} ${b.source || ""}`.toLowerCase();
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
        <td colspan="9" class="py-12 text-center text-zinc-400 text-xs">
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
      <tr class="booking-row cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors" data-id="${b.id}">
        <td class="py-3 px-4 text-xs">
          <span class="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md ${srcInfo.badgeClass}">
            <i data-lucide="${srcInfo.lucideIcon}" class="w-3 h-3"></i> ${escapeHtml(srcInfo.label)}
          </span>
          <div class="font-mono text-[10px] text-zinc-400 mt-1">${b.bookingRef ? `<strong class="text-prime-blue dark:text-[#60A5FA]">${escapeHtml(b.bookingRef)}</strong>` : (b.id ? escapeHtml(b.id.substring(0, 10) + "...") : "N/A")}</div>
        </td>
        <td class="py-3 px-4 font-medium text-zinc-900 dark:text-zinc-100 text-xs">
          <div>${escapeHtml(b.unitName || b.unitId || "Unit")}</div>
          <div class="text-[11px] font-semibold tabular-nums text-zinc-600 dark:text-zinc-400 mt-0.5">₱${totalAmt.toLocaleString()}</div>
        </td>
        <td class="py-3 px-4 text-xs tabular-nums">
          <span class="font-medium text-zinc-900 dark:text-zinc-100 block">${escapeHtml(sentParts.dateLabel)}</span>
          ${sentParts.timeLabel ? `<span class="text-[11px] text-zinc-400 font-mono">${escapeHtml(sentParts.timeLabel)}</span>` : ""}
        </td>
        <td class="py-3 px-4 text-xs">
          <div class="font-mono text-[11px] bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 px-2 py-0.5 rounded-md inline-block tabular-nums">${escapeHtml(refNum)}</div>
          ${methodBadge ? `<div class="mt-1">${methodBadge}</div>` : ""}
        </td>
        <td class="py-3 px-4 text-xs">
          <span class="font-semibold text-zinc-900 dark:text-zinc-100 block">${escapeHtml(b.guestFirstName || "")} ${escapeHtml(b.guestLastName || "")}</span>
          <span class="text-zinc-500 dark:text-zinc-400 text-[11px]">${escapeHtml(b.guestPhone || b.guestEmail || "")}</span>
        </td>
        <td class="py-3 px-4 text-xs tabular-nums">
          <span class="font-medium text-zinc-900 dark:text-zinc-100 block">${escapeHtml(bookedParts.dateLabel)}</span>
          <span class="text-[10px] text-zinc-400 font-mono block">${escapeHtml(b.checkinDate || "—")} &rarr; ${escapeHtml(b.checkoutDate || "—")}</span>
        </td>
        <td class="py-3 px-4 text-xs">
          <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold inline-block border ${
            b.status === 'confirmed' ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' :
            b.status === 'cancelled' ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700' :
            'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
          }">
            ${escapeHtml(b.status || 'pending')} (${escapeHtml(b.paymentStatus || 'Unpaid')})
          </span>
          <div class="text-[10px] text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            Paid: <strong class="text-emerald-700 dark:text-emerald-400">₱${paidAmt.toLocaleString()}</strong>${remBal > 0 ? ` • Bal: <strong class="text-amber-700 dark:text-amber-400">₱${remBal.toLocaleString()}</strong>` : ""}
          </div>
        </td>
        <td class="py-3 px-4 text-xs">
          ${hasProofImg ? `
            <button type="button" class="inspect-proof-btn group relative inline-flex flex-col items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-1 hover:border-prime-blue cursor-pointer" data-id="${b.id}" title="View Payment Proof Image">
              <img loading="lazy" decoding="async" src="${escapeHtml(paySummary.receiptUrl)}" alt="Payment Proof" class="w-12 h-12 object-cover rounded" />
              <span class="text-[10px] font-medium text-blue-600 dark:text-blue-400 group-hover:underline">View</span>
            </button>
          ` : `<span class="text-[11px] text-zinc-400 italic">No image</span>`}
        </td>
        <td class="py-3 px-4 text-right text-xs whitespace-nowrap">
          ${isPending ? `
            <button type="button" class="quick-approve-btn bg-prime-blue hover:bg-harbor-blue text-white font-semibold px-2.5 py-1 rounded-md mr-1 text-[11px] transition-colors cursor-pointer" data-id="${b.id}">
              Approve
            </button>
          ` : ''}
          <button type="button" class="view-booking-details-btn border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 font-medium px-2.5 py-1 rounded-md text-[11px] transition-colors cursor-pointer" data-id="${b.id}">
            Inspect
          </button>
        </td>
      </tr>
    `;
  }).join("");
  refreshLucideIcons();
}

function applyProofImageTransform() {
  const imgDisplay = document.getElementById("proof-modal-img");
  const viewport = document.getElementById("proof-viewport");
  const zoomLabel = document.getElementById("proof-zoom-reset-btn");
  if (imgDisplay) {
    const isFit = Math.abs(proofZoom - 1) < 0.01;
    if (isFit) {
      imgDisplay.style.width = "";
      imgDisplay.style.maxWidth = "";
      imgDisplay.style.maxHeight = "";
    } else {
      const baseW = Math.max(260, (viewport?.clientWidth || 560) - 32);
      const targetW = Math.round(baseW * 0.55 * proofZoom);
      imgDisplay.style.maxWidth = "none";
      imgDisplay.style.maxHeight = "none";
      imgDisplay.style.width = `${targetW}px`;
    }
    imgDisplay.style.transform = proofRotation ? `rotate(${proofRotation}deg)` : "";
    imgDisplay.style.transformOrigin = "center center";
    imgDisplay.classList.toggle("cursor-zoom-out", proofZoom > 1.05);
    imgDisplay.classList.toggle("cursor-zoom-in", proofZoom <= 1.05);
  }
  if (zoomLabel) {
    zoomLabel.textContent = `${Math.round(proofZoom * 100)}%`;
  }
}

function setProofZoom(nextZoom) {
  proofZoom = Math.min(4, Math.max(0.5, Math.round(nextZoom * 100) / 100));
  applyProofImageTransform();
}

function stepProofViewer(delta) {
  if (!activeProofItems.length) return;
  activeProofIndex = (activeProofIndex + delta + activeProofItems.length) % activeProofItems.length;
  proofZoom = 1;
  proofRotation = 0;
  renderActiveProofSlide();
}

function renderActiveProofSlide() {
  const booking = activeProofBooking;
  if (!booking) return;

  const refDisplay = document.getElementById("proof-modal-ref");
  const metaDisplay = document.getElementById("proof-modal-meta");
  const imgDisplay = document.getElementById("proof-modal-img");
  const openLink = document.getElementById("proof-modal-open-link");
  const pagerWrap = document.getElementById("proof-pager-wrap");
  const counterEl = document.getElementById("proof-counter");

  const currentItem = activeProofItems[activeProofIndex] || null;
  const summary = resolveBookingLatestPaymentSummary(booking);
  const method = currentItem?.method || summary.method || "Pending Method";
  const refNum = currentItem?.reference || summary.refNum || "None submitted";
  const sentAt = currentItem?.paidAt || currentItem?.createdAt || summary.sentAt;
  const sentParts = formatPaymentSentParts(sentAt);
  const receiptUrl = getPaymentReceiptUrl(currentItem) || summary.receiptUrl || "";
  const amount = Number(currentItem?.amount ?? summary.sentAmount ?? booking.totalAmount ?? 0);

  if (refDisplay) {
    refDisplay.textContent = `Ref: ${refNum} • Mode: ${method} • Amount: ₱${amount.toLocaleString()}`;
  }
  if (metaDisplay) {
    metaDisplay.textContent = `Unit: ${booking.unitName || booking.unitId || "—"} • Sent: ${sentParts.dateLabel}${sentParts.timeLabel ? ` ${sentParts.timeLabel}` : ""}`;
  }
  if (imgDisplay) {
    imgDisplay.src = receiptUrl || "/brand/app-icon-512px.png";
  }
  if (openLink) {
    if (receiptUrl) {
      openLink.href = receiptUrl;
      openLink.classList.remove("hidden");
      openLink.classList.add("inline-flex");
    } else {
      openLink.classList.add("hidden");
      openLink.classList.remove("inline-flex");
    }
  }

  if (pagerWrap) {
    const showPager = activeProofItems.length > 1;
    pagerWrap.classList.toggle("hidden", !showPager);
    pagerWrap.classList.toggle("inline-flex", showPager);
  }
  if (counterEl) {
    counterEl.textContent = `${activeProofIndex + 1} / ${Math.max(1, activeProofItems.length)}`;
  }

  applyProofImageTransform();
  refreshLucideIcons();
}

function openProofModal(booking, specificPayment = null, allPayments = null) {
  activeProofBooking = booking;
  const modal = document.getElementById("proof-inspect-modal");
  const titleDisplay = document.getElementById("proof-modal-title");
  const viewport = document.getElementById("proof-viewport");

  if (titleDisplay) {
    titleDisplay.textContent = `Payment Proof — ${booking.guestFirstName || ""} ${booking.guestLastName || ""}`.trim();
  }

  const candidatePayments = Array.isArray(allPayments) && allPayments.length > 0
    ? allPayments
    : (currentBookingPaymentsMap.get(booking.id) || []);
  const itemsWithReceipts = candidatePayments.filter((p) => Boolean(getPaymentReceiptUrl(p)));

  if (itemsWithReceipts.length > 0) {
    activeProofItems = itemsWithReceipts;
  } else if (specificPayment && getPaymentReceiptUrl(specificPayment)) {
    activeProofItems = [specificPayment];
  } else {
    const summary = resolveBookingLatestPaymentSummary(booking);
    activeProofItems = summary.receiptUrl
      ? [{
          id: "booking-proof",
          method: summary.method,
          reference: summary.refNum,
          paidAt: summary.sentAt,
          receiptUrl: summary.receiptUrl,
          amount: summary.sentAmount || booking.totalAmount || 0,
        }]
      : [];
  }

  let startIdx = 0;
  if (specificPayment && activeProofItems.length > 0) {
    const targetUrl = getPaymentReceiptUrl(specificPayment);
    const idx = activeProofItems.findIndex((p) =>
      (specificPayment.id && p.id === specificPayment.id) ||
      (targetUrl && getPaymentReceiptUrl(p) === targetUrl)
    );
    if (idx >= 0) startIdx = idx;
  }

  activeProofIndex = startIdx;
  proofZoom = 1;
  proofRotation = 0;
  if (viewport) viewport.scrollTo(0, 0);

  renderActiveProofSlide();
  openDialogEl(modal);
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
      <div class="p-3.5 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors ${isActive ? 'bg-zinc-100 dark:bg-zinc-800 border-l-2 border-prime-blue' : 'border-l-2 border-transparent'} chat-item-btn" data-id="${c.id}">
        <div class="flex items-center justify-between mb-1">
          <span class="font-semibold text-xs text-zinc-900 dark:text-zinc-100 truncate">Guest (${c.id.substring(c.id.length - 5)})</span>
          ${isNeedsHuman ? `
            <span class="bg-red-600 text-white text-[9px] font-semibold px-1.5 py-0.5 rounded">Needs Staff</span>
          ` : `
            <span class="text-[10px] text-zinc-400">${c.status === 'needs_human' ? 'Needs Staff' : c.status === 'human_active' ? 'Staff Active' : 'Chat Assistant'}</span>
          `}
        </div>
        <p class="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">${escapeHtml(c.lastMessage || 'Started conversation')}</p>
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
      <h3 class="font-semibold text-sm text-zinc-900 dark:text-zinc-50">Conversation: ${escapeHtml(chat.id)}</h3>
      <span class="text-[11px] text-zinc-500 dark:text-zinc-400">Status: <strong class="uppercase text-amber-600 dark:text-amber-400">${escapeHtml(chat.status)}</strong></span>
    </div>
    <div class="flex items-center gap-2">
      <button class="resolve-chat-btn text-xs border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300 text-zinc-700 dark:text-zinc-200 px-3 py-1 rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer" data-id="${chat.id}">
        <i data-lucide="check" class="w-3.5 h-3.5"></i> Mark Resolved
      </button>
    </div>
  `;

  header.querySelector(".resolve-chat-btn").onclick = async () => {
    await updateDoc(doc(db, "guest-chats", chatId), { status: "resolved", updatedAt: serverTimestamp() });
    showToast("Chat marked as resolved", "info");
  };

  const messages = chat.messages || [];
  if (messages.length === 0) {
    messagesBox.innerHTML = `<div class="text-center py-10 text-zinc-400 text-xs">No messages yet.</div>`;
  } else {
    messagesBox.innerHTML = messages.map(m => {
      const isStaff = m.sender === "staff" || m.sender === "host";
      const isUser = m.sender === "user";
      return `
        <div class="flex ${isStaff ? 'justify-end' : 'justify-start'}">
          <div class="max-w-[75%] p-3 rounded-xl text-xs ${
            isStaff ? 'bg-prime-blue text-white font-medium' :
            isUser ? 'bg-zinc-900 dark:bg-zinc-800 text-white border border-zinc-800 dark:border-zinc-700' :
            'bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200'
          }">
            <div class="text-[9px] uppercase tracking-wider mb-1 opacity-70">
              ${isStaff ? 'Manila Prime Staff (You)' : isUser ? 'Guest' : 'Chat Assistant'}
            </div>
            ${escapeHtml(m.text)}
          </div>
        </div>
      `;
    }).join("");
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }
  refreshLucideIcons();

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
    card.className = "p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#111113] space-y-4";

    const header = document.createElement("div");
    header.className = "flex items-center justify-between gap-2";

    const title = document.createElement("div");
    title.className = "font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2";
    const isG = String(mode.label || "").toLowerCase().includes("gcash");
    title.innerHTML = `<i data-lucide="${isG ? "smartphone" : "landmark"}" class="w-4 h-4 ${isG ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}"></i>`;
    const titleSpan = document.createElement("span");
    titleSpan.textContent = `Mode #${idx + 1}: ${mode.label || "New Payment Mode"}`;
    title.appendChild(titleSpan);

    const removeModeBtn = document.createElement("button");
    removeModeBtn.type = "button";
    removeModeBtn.className = "text-xs text-red-600 dark:text-red-400 font-medium hover:underline inline-flex items-center gap-1 cursor-pointer";
    removeModeBtn.innerHTML = `<i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Remove Mode`;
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
      lbl.className = "block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1";
      lbl.textContent = labelText;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.value = value || "";
      inp.placeholder = placeholder;
      inp.className = `w-full h-9 bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-yellow/50 ${extraClass}`;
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
    qrLabel.className = "block text-xs font-medium text-zinc-700 dark:text-zinc-300";
    qrLabel.textContent = "QR Code Image";

    const fileInp = document.createElement("input");
    fileInp.type = "file";
    fileInp.accept = "image/*";
    fileInp.className = "w-full text-xs text-zinc-500 dark:text-zinc-400 file:mr-4 file:py-1.5 file:px-3 file:rounded-md file:border file:border-zinc-200 dark:file:border-zinc-700 file:text-xs file:font-medium file:bg-zinc-900 dark:file:bg-zinc-800 file:text-white cursor-pointer";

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
  refreshLucideIcons();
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

  if (closeBtn) closeBtn.onclick = () => closeDialogEl(modal);
  const drawerApproveBtn = document.getElementById("drawer-approve-booking-btn");
  const drawerDeclineBtn = document.getElementById("drawer-decline-booking-btn");
  if (drawerApproveBtn) {
    drawerApproveBtn.onclick = async () => {
      if (!activeAdminModalBooking?.id) return;
      drawerApproveBtn.disabled = true;
      try {
        await quickApproveBookingById(activeAdminModalBooking.id, activeAdminModalBooking);
        const refreshedSnap = await getDoc(doc(db, "bookings", activeAdminModalBooking.id));
        const updated = refreshedSnap.exists()
          ? { id: refreshedSnap.id, ...refreshedSnap.data() }
          : { ...activeAdminModalBooking, status: "confirmed", paymentStatus: "Paid" };
        await openAdminBookingModal(updated, true);
      } catch (err) {
        alert("Approval failed: " + err.message);
      } finally {
        drawerApproveBtn.disabled = false;
      }
    };
  }
  if (drawerDeclineBtn) {
    drawerDeclineBtn.onclick = async () => {
      if (!activeAdminModalBooking?.id) return;
      if (!confirm("Are you sure you want to decline this booking? Dates will be freed up.")) return;
      drawerDeclineBtn.disabled = true;
      try {
        await cancelBookingById(activeAdminModalBooking.id);
        closeDialogEl(modal);
      } catch (err) {
        alert("Cancellation error: " + err.message);
      } finally {
        drawerDeclineBtn.disabled = false;
      }
    };
  }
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
  const pdfAuthBtn = document.getElementById("admin-bm-pdf-auth-btn");
  if (pdfAuthBtn) {
    pdfAuthBtn.onclick = () => {
      const authText = document.getElementById("admin-bm-auth-letter")?.value || "";
      if (!authText || !activeAdminModalBooking) return;
      const b = activeAdminModalBooking;
      const ids = Array.isArray(b.guestIds) ? b.guestIds : [];
      const win = window.open("", "_blank", "width=850,height=900");
      if (!win) {
        alert("Please allow pop-ups to print or save the Authorization Letter PDF.");
        return;
      }
      const idsHtml = ids.length
        ? `<div style="margin-top:24px;page-break-inside:avoid;">
            <h3 style="font-size:13px;text-transform:uppercase;letter-spacing:0.06em;border-bottom:1px solid #d4d4d8;padding-bottom:6px;margin-bottom:12px;">Attached Valid Guest IDs (${ids.length})</h3>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:14px;">
              ${ids.map((item) => `
                <div style="border:1px solid #d4d4d8;border-radius:8px;padding:8px;text-align:center;">
                  <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.guestName || "Guest ID")}" style="max-width:100%;max-height:200px;object-fit:contain;border-radius:4px;" />
                  <div style="font-size:11px;font-weight:600;margin-top:6px;">${escapeHtml(item.guestName || "Guest ID")}</div>
                </div>
              `).join("")}
            </div>
          </div>`
        : "";
      win.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Authorization Letter - ${escapeHtml(b.unitName || b.id)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #18181b; max-width: 720px; margin: 32px auto; padding: 0 24px; line-height: 1.55; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #286DB2; padding-bottom: 14px; margin-bottom: 24px; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .badge { width: 38px; height: 38px; background: #286DB2; color: #18181b; font-weight: 700; display: flex; align-items: center; justify-content: center; border-radius: 8px; }
    pre { white-space: pre-wrap; font-family: inherit; font-size: 13px; margin: 0; }
    .print-bar { margin-bottom: 20px; text-align: right; }
    .print-btn { background: #18181b; color: #fff; border: 0; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; }
    @media print { .print-bar { display: none; } body { margin: 0 auto; } }
  </style>
</head>
<body>
  <div class="print-bar"><button class="print-btn" onclick="window.print()">Print / Save as PDF</button></div>
  <div class="header">
    <div class="brand">
      <div class="badge">MP</div>
      <div>
        <div style="font-size:16px;font-weight:700;">Manila Prime Staycation</div>
        <div style="font-size:11px;color:#52525b;">Shore Residences • Pasay City</div>
      </div>
    </div>
    <div style="text-align:right;font-size:11px;color:#52525b;">
      <div><strong>Ref:</strong> ${escapeHtml(b.bookingId || b.id)}</div>
      <div><strong>Unit:</strong> ${escapeHtml(b.unitName || b.unitId || "—")}</div>
      <div>${escapeHtml(b.checkinDate || "")} → ${escapeHtml(b.checkoutDate || "")}</div>
    </div>
  </div>
  <pre>${escapeHtml(authText)}</pre>
  ${idsHtml}
</body>
</html>`);
      win.document.close();
      setTimeout(() => { try { win.focus(); } catch (_) {} }, 200);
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
            ? "px-3 py-2 rounded-lg border-2 border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 text-xs font-semibold cursor-pointer"
            : "px-3 py-2 rounded-lg border-2 border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-xs font-semibold cursor-pointer"
          : "px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#09090B] text-zinc-700 dark:text-zinc-300 text-xs font-medium cursor-pointer";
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
        const compressed = await compressImageToWebP(file, 1080, 0.65);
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
      ? `<li class="text-zinc-400 italic">No named guests listed.</li>`
      : allGuests.map((name, idx) => `
          <li class="flex items-center gap-2">
            <span class="w-4 h-4 rounded-full bg-morning-blue text-harbor-blue dark:bg-prime-blue/25 dark:text-[#93C5FD] font-semibold text-[10px] flex items-center justify-center shrink-0 tabular-nums">${idx + 1}</span>
            <span class="font-medium text-zinc-900 dark:text-zinc-100">${escapeHtml(name)}</span>
            ${idx === 0 ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-medium">Primary</span>` : ""}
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

  const guestIdsEl = document.getElementById("admin-bm-guest-ids-section");
  if (guestIdsEl) {
    const guestIds = Array.isArray(booking.guestIds) ? booking.guestIds : [];
    const portalLink = `${window.location.origin}/my-booking?ref=${encodeURIComponent(booking.bookingRef || booking.id)}`;
    guestIdsEl.innerHTML = `
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h4 class="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Uploaded Valid IDs (${guestIds.length})</h4>
        <button type="button" id="admin-bm-copy-portal-btn" class="h-6 px-2 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[10px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer">
          Copy /my-booking Link
        </button>
      </div>
      ${guestIds.length === 0
        ? `<p class="text-[11px] text-zinc-400 italic">No valid IDs uploaded yet. Share the /my-booking link with the guest (IDs auto-delete from R2 after 30 days).</p>`
        : `<div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            ${guestIds.map((gId, idx) => `
              <button type="button" class="admin-guest-id-view-btn p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#09090B] text-left hover:border-prime-blue cursor-pointer" data-idx="${idx}">
                <img src="${escapeHtml(gId.url)}" alt="${escapeHtml(gId.guestName || "Guest ID")}" class="w-full h-20 object-cover rounded border border-zinc-200 dark:border-zinc-800" />
                <div class="text-[10px] font-semibold text-zinc-800 dark:text-zinc-200 truncate mt-1">${escapeHtml(gId.guestName || "Guest ID")}</div>
              </button>
            `).join("")}
          </div>`
      }
    `;
    const copyPortalBtn = document.getElementById("admin-bm-copy-portal-btn");
    if (copyPortalBtn) {
      copyPortalBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(portalLink);
          showToast("Guest /my-booking link copied!", "success");
        } catch (_) {
          prompt("Copy Guest Portal link:", portalLink);
        }
      };
    }
    guestIdsEl.querySelectorAll(".admin-guest-id-view-btn").forEach((btn) => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute("data-idx") || "0", 10);
        const mapped = guestIds.map((item, i) => ({
          id: `guest-id-${i}`,
          method: `Valid ID — ${item.guestName || "Guest"}`,
          reference: booking.id,
          paidAt: item.uploadedAt || "",
          receiptUrl: item.url,
          amount: 0,
        }));
        openProofModal(booking, mapped[idx] || mapped[0], mapped);
      };
    });
  }

  const isDrawerPending =
    booking.status === "pending" ||
    booking.paymentStatus === "Pending Verification" ||
    booking.paymentStatus === "pending";
  const quickActionsBar = document.getElementById("admin-bm-quick-actions");
  if (quickActionsBar) {
    quickActionsBar.classList.toggle("hidden", !isDrawerPending);
    quickActionsBar.classList.toggle("flex", isDrawerPending);
  }

  // Open immediately using live in-memory snapshot data (zero network lag)
  openDialogEl(modal);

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
  if (payments.length === 0 && (String(booking.paymentStatus || "").toLowerCase() === "paid" || Number(booking.paidTotal || 0) > 0)) {
    verifiedPaid = Math.max(verifiedPaid, Number(booking.paidTotal || 0) || totalAmt);
  }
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
  const isOtaBooking = isOtaSourceValue(booking.source || booking.channel);
  const isWaivedDeposit = Boolean(booking.securityDepositWaived) || isOtaBooking;
  const depositAmt = isWaivedDeposit ? 0 : Number(booking.securityDeposit?.amount ?? 1000);
  const depositStatus = isOtaBooking
    ? "Waived (OTA — No Security Deposit)"
    : booking.securityDepositStatus || booking.securityDeposit?.status || (isWaivedDeposit ? "Waived" : "Unpaid");
  const latestSentParts = formatPaymentSentParts(paySummary.sentAt);
  const createdParts = formatPaymentSentParts(booking.createdAt);

  const detailsBox = document.getElementById("admin-bm-booking-details");
  if (detailsBox) {
    detailsBox.innerHTML = `
      <div class="flex items-center justify-between gap-2 flex-wrap border-b border-zinc-200 dark:border-zinc-800 pb-2.5">
        <div class="font-semibold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider text-[11px]">Complete Booking &amp; Transaction Summary</div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="px-2 py-0.5 rounded-md text-[10px] font-medium ${getBookingSourceDisplay(booking).badgeClass}">${escapeHtml(getBookingSourceDisplay(booking).label)}</span>
          <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold ${booking.status === "confirmed" ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"}">${escapeHtml(booking.status || "pending")}</span>
          <span class="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-200/70 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">${escapeHtml(booking.paymentStatus || "Unpaid")}</span>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="bg-white dark:bg-[#09090B] p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-1">
          <div><span class="text-zinc-500 dark:text-zinc-400">Booking Code:</span> <span class="font-mono font-bold text-prime-blue dark:text-[#60A5FA]">${escapeHtml(booking.bookingRef || "Legacy (auto-assigns on lookup)")}</span></div>
          <div><span class="text-zinc-500 dark:text-zinc-400">Internal ID:</span> <span class="font-mono font-medium text-zinc-900 dark:text-zinc-100">${escapeHtml(booking.id || "—")}</span></div>
          <div><span class="text-zinc-500 dark:text-zinc-400">Booked On:</span> <span class="font-medium text-zinc-900 dark:text-zinc-100">${escapeHtml(createdParts.dateLabel)} ${escapeHtml(createdParts.timeLabel)}</span></div>
          <div><span class="text-zinc-500 dark:text-zinc-400">Unit:</span> <span class="font-semibold text-zinc-900 dark:text-zinc-100">${escapeHtml(booking.unitName || booking.unitId || "—")}</span></div>
          <div><span class="text-zinc-500 dark:text-zinc-400">Stay Dates:</span> <span class="font-mono font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">${escapeHtml(booking.checkinDate || "—")} &rarr; ${escapeHtml(booking.checkoutDate || "—")}</span> (${nights} night${nights > 1 ? "s" : ""})</div>
          <div><span class="text-zinc-500 dark:text-zinc-400">Pax:</span> <span class="font-medium text-zinc-900 dark:text-zinc-100">${Number(booking.adults || 1)} Adult(s), ${Number(booking.children || 0)} Child(ren)</span></div>
        </div>
        <div class="bg-white dark:bg-[#09090B] p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-1">
          <div><span class="text-zinc-500 dark:text-zinc-400">Phone:</span> <span class="font-medium text-zinc-900 dark:text-zinc-100">${escapeHtml(booking.guestPhone || "—")}</span></div>
          <div><span class="text-zinc-500 dark:text-zinc-400">Email:</span> <span class="font-medium text-zinc-900 dark:text-zinc-100">${escapeHtml(booking.guestEmail || "—")}</span></div>
          <div class="flex items-center gap-1.5 flex-wrap"><span class="text-zinc-500 dark:text-zinc-400">Mode of Payment:</span> ${getPaymentMethodBadgeHtml(paySummary.method)}</div>
          <div><span class="text-zinc-500 dark:text-zinc-400">Date Payment Sent:</span> <span class="font-medium text-zinc-900 dark:text-zinc-100">${escapeHtml(latestSentParts.dateLabel)} ${escapeHtml(latestSentParts.timeLabel)}</span></div>
          <div><span class="text-zinc-500 dark:text-zinc-400">Security Deposit:</span> <span class="font-medium tabular-nums text-zinc-900 dark:text-zinc-100">₱${depositAmt.toLocaleString()} (${escapeHtml(depositStatus)})</span></div>
        </div>
      </div>
      ${(booking.baseRevenue !== undefined || booking.ownerSurplus !== undefined || booking.websiteDevShare !== undefined) ? `
        <div class="grid grid-cols-3 gap-2 bg-white dark:bg-[#09090B] p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-[11px] tabular-nums">
          <div><span class="text-zinc-500 dark:text-zinc-400 block">Base Revenue</span><strong class="text-zinc-900 dark:text-zinc-100">₱${Number(booking.baseRevenue || 0).toLocaleString()}</strong></div>
          <div><span class="text-zinc-500 dark:text-zinc-400 block">Owner Share</span><strong class="text-zinc-900 dark:text-zinc-100">₱${Number(booking.ownerSurplus || 0).toLocaleString()}</strong></div>
          <div><span class="text-zinc-500 dark:text-zinc-400 block">Web Dev Share</span><strong class="text-zinc-900 dark:text-zinc-100">₱${Number(booking.websiteDevShare || 0).toLocaleString()}</strong></div>
        </div>
      ` : ""}
      ${booking.specialRequests ? `<div class="bg-white dark:bg-[#09090B] p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800"><span class="text-zinc-500 dark:text-zinc-400 font-semibold">Notes:</span> <span class="text-zinc-900 dark:text-zinc-100">${escapeHtml(booking.specialRequests)}</span></div>` : ""}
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

  // Render Security Deposit & Refund Proof card (with required screenshot upload for refunds)
  const depSectionEl = document.getElementById("admin-bm-deposit-section");
  if (depSectionEl) {
    let depositDocs = [];
    try {
      const depSnap = await getDocs(query(collection(db, "security-deposits"), where("bookingId", "==", booking.id)));
      depositDocs = depSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (depErr) {
      console.warn("Could not load security-deposits:", depErr);
    }

    let depReceived = 0;
    let depRefunded = 0;
    let hasRefundedRow = false;
    let depReceiveReceipt = booking.securityDepositReceipt?.receiptUrl || "";
    let depRefundReceipt = booking.securityDepositReceipt?.refundReceiptUrl || "";
    for (const d of depositDocs) {
      const t = String(d.type || "").toLowerCase();
      const s = String(d.status || "").toLowerCase();
      const amt = Number(d.amount) || 0;
      if (t === "receive") {
        depReceived += amt;
        if (d.receiptUrl && !depReceiveReceipt) depReceiveReceipt = d.receiptUrl;
        if (s === "refunded") hasRefundedRow = true;
      }
      if (t === "refund") {
        depRefunded += amt;
        hasRefundedRow = true;
        if (d.receiptUrl && !depRefundReceipt) depRefundReceipt = d.receiptUrl;
      }
      if (d.refundReceiptUrl) depRefundReceipt = d.refundReceiptUrl;
    }

    const effectivePaidDep = Math.max(depReceived, Number(booking.depositPaidTotal || 0));
    const depStatusLower = String(depositStatus || "").toLowerCase();
    const isDepRefunded = depStatusLower === "refunded" || hasRefundedRow || (effectivePaidDep > 0 && depRefunded >= effectivePaidDep);
    const depHeld = isDepRefunded ? 0 : Math.max(0, effectivePaidDep - depRefunded);
    const todayStr = new Date().toISOString().split("T")[0];

    if (effectivePaidDep > 0 || depRefundReceipt || isDepRefunded) {
      depSectionEl.innerHTML = `
        <h4 class="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Security Deposit &amp; Refund Proof</h4>
        <div class="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2">
              <strong class="text-sm tabular-nums text-zinc-900 dark:text-zinc-50">₱${(depHeld > 0 ? depHeld : effectivePaidDep || depositAmt).toLocaleString()}</strong>
              <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                isDepRefunded
                  ? "bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800"
                  : depHeld > 0
                  ? "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                  : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700"
              }">${isDepRefunded ? "Refunded" : depHeld > 0 ? "Held · Not Refunded" : escapeHtml(depositStatus)}</span>
            </div>
            ${depHeld > 0 && !isDepRefunded ? `
              <button type="button" id="admin-bm-toggle-refund-btn" class="h-7 px-3 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-semibold cursor-pointer">
                Refund Deposit
              </button>
            ` : ""}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            ${depReceiveReceipt ? `
              <div class="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] flex items-center gap-2.5">
                <button type="button" class="admin-dep-view-btn shrink-0 rounded border border-zinc-200 dark:border-zinc-700 overflow-hidden cursor-pointer hover:border-prime-blue" data-url="${escapeHtml(depReceiveReceipt)}" data-label="Deposit Received Proof">
                  <img src="${escapeHtml(depReceiveReceipt)}" alt="Deposit received proof" class="w-12 h-12 object-cover" />
                </button>
                <div class="min-w-0 text-[11px]">
                  <div class="font-semibold text-zinc-900 dark:text-zinc-100">Deposit Received</div>
                  <button type="button" class="admin-dep-view-btn text-blue-600 dark:text-blue-400 hover:underline cursor-pointer" data-url="${escapeHtml(depReceiveReceipt)}" data-label="Deposit Received Proof">View proof</button>
                </div>
              </div>
            ` : ""}
            ${depRefundReceipt ? `
              <div class="p-2 rounded-lg border border-purple-200 dark:border-purple-900 bg-white dark:bg-[#09090B] flex items-center gap-2.5">
                <button type="button" class="admin-dep-view-btn shrink-0 rounded border border-purple-200 dark:border-purple-800 overflow-hidden cursor-pointer hover:border-prime-blue" data-url="${escapeHtml(depRefundReceipt)}" data-label="Deposit Refund Proof">
                  <img src="${escapeHtml(depRefundReceipt)}" alt="Deposit refund proof" class="w-12 h-12 object-cover" />
                </button>
                <div class="min-w-0 text-[11px]">
                  <div class="font-semibold text-purple-800 dark:text-purple-200">Refund Sent Proof</div>
                  <button type="button" class="admin-dep-view-btn text-purple-700 dark:text-purple-300 hover:underline cursor-pointer" data-url="${escapeHtml(depRefundReceipt)}" data-label="Deposit Refund Proof">View proof</button>
                </div>
              </div>
            ` : ""}
          </div>

          ${depHeld > 0 && !isDepRefunded ? `
            <form id="admin-bm-refund-form" class="hidden space-y-2.5 pt-2.5 border-t border-zinc-200 dark:border-zinc-800">
              <div class="grid grid-cols-2 gap-2.5">
                <div>
                  <label class="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">Refund Amount (₱) *</label>
                  <input type="number" id="admin-refund-amount" min="1" max="${depHeld}" value="${depHeld}" required class="w-full h-8 bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-md px-2.5 text-xs tabular-nums text-zinc-900 dark:text-zinc-100 outline-none" />
                </div>
                <div>
                  <label class="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">Refund Date *</label>
                  <input type="date" id="admin-refund-date" value="${todayStr}" required class="w-full h-8 bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-md px-2 text-xs text-zinc-900 dark:text-zinc-100 outline-none" />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <div>
                  <label class="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">Method</label>
                  <select id="admin-refund-method" class="w-full h-8 bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-md px-2 text-xs text-zinc-900 dark:text-zinc-100 outline-none">
                    <option value="GCASH">GCash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CASH">Cash</option>
                  </select>
                </div>
                <div>
                  <label class="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">Reference / Notes</label>
                  <input type="text" id="admin-refund-notes" placeholder="Optional ref or note" class="w-full h-8 bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-md px-2.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none" />
                </div>
              </div>
              <div>
                <label class="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">Refund Screenshot Proof *</label>
                <input type="file" id="admin-refund-file" accept="image/*" required class="w-full text-[11px] text-zinc-500 file:mr-2.5 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-[11px] file:font-semibold file:bg-purple-600 file:text-white cursor-pointer" />
              </div>
              <div class="flex justify-end gap-2">
                <button type="button" id="admin-refund-cancel-btn" class="h-7 px-3 rounded-md border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">Cancel</button>
                <button type="submit" id="admin-refund-submit-btn" class="h-7 px-3.5 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-semibold cursor-pointer">Confirm Refund</button>
              </div>
            </form>
          ` : ""}
        </div>
      `;

      depSectionEl.querySelectorAll(".admin-dep-view-btn").forEach((btn) => {
        btn.onclick = () => {
          const url = btn.getAttribute("data-url") || "";
          const label = btn.getAttribute("data-label") || "Deposit Proof";
          if (!url) return;
          openProofModal(
            booking,
            { id: `dep-${label}`, method: label, reference: booking.paymentReference || "Security Deposit", paidAt: booking.updatedAt || "", receiptUrl: url, amount: depHeld || effectivePaidDep || depositAmt },
            [{ id: `dep-${label}`, method: label, reference: booking.paymentReference || "Security Deposit", paidAt: booking.updatedAt || "", receiptUrl: url, amount: depHeld || effectivePaidDep || depositAmt }]
          );
        };
      });

      const refundToggleBtn = document.getElementById("admin-bm-toggle-refund-btn");
      const refundFormEl = document.getElementById("admin-bm-refund-form");
      const refundCancelBtn = document.getElementById("admin-refund-cancel-btn");
      if (refundToggleBtn && refundFormEl) {
        refundToggleBtn.onclick = () => refundFormEl.classList.toggle("hidden");
      }
      if (refundCancelBtn && refundFormEl) {
        refundCancelBtn.onclick = () => refundFormEl.classList.add("hidden");
      }
      if (refundFormEl) {
        refundFormEl.onsubmit = async (e) => {
          e.preventDefault();
          const refAmt = Number(document.getElementById("admin-refund-amount")?.value || 0);
          const refDate = document.getElementById("admin-refund-date")?.value || todayStr;
          const refMethod = document.getElementById("admin-refund-method")?.value || "GCASH";
          const refNotes = document.getElementById("admin-refund-notes")?.value.trim() || "Security deposit refunded from Website Admin.";
          const file = document.getElementById("admin-refund-file")?.files?.[0];
          if (refAmt <= 0 || refAmt > depHeld) return alert(`Enter a valid refund amount up to ₱${depHeld.toLocaleString()}.`);
          if (!file) return alert("Uploading the refund screenshot image is required.");

          const submitBtn = document.getElementById("admin-refund-submit-btn");
          if (submitBtn) submitBtn.disabled = true;
          try {
            const compressed = await compressImageToWebP(file, 1080, 0.65);
            const dataUrl = await new Promise((resolve, reject) => {
              const r = new FileReader();
              r.onload = () => resolve(r.result);
              r.onerror = reject;
              r.readAsDataURL(compressed);
            });
            const token = await auth.currentUser?.getIdToken();
            const res = await fetch(`${API_BASE_URL}/security-deposit`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { "Authorization": `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                bookingId: booking.id,
                unitId: booking.unitId || "",
                unitName: booking.unitName || "Unknown Unit",
                guestName: `${booking.guestFirstName || ""} ${booking.guestLastName || ""}`.trim(),
                type: "refund",
                amount: refAmt,
                paidAt: refDate,
                method: refMethod,
                notes: refNotes,
                refundReceiptBase64: dataUrl,
                mimeType: "image/webp",
                source: "website_admin",
                status: "Refunded",
              }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.error || "Refund failed");
            showToast("Security deposit refunded with proof attached!", "success");
            const refreshedSnap = await getDoc(doc(db, "bookings", booking.id));
            const updated = refreshedSnap.exists() ? { id: refreshedSnap.id, ...refreshedSnap.data() } : { ...booking, securityDepositStatus: "Refunded" };
            await openAdminBookingModal(updated, true);
          } catch (err) {
            alert("Refund error: " + err.message);
          } finally {
            if (submitBtn) submitBtn.disabled = false;
          }
        };
      }
    } else {
      depSectionEl.innerHTML = "";
    }
  }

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
      ? `<p class="text-zinc-400 italic">No payments recorded yet.</p>`
      : effectivePayments.map((p, pIdx) => {
          const s = String(p.status || p.paymentStatus || "").toLowerCase();
          const ver = s === "paid" || s === "verified";
          const pSent = formatPaymentSentParts(p.paidAt || p.createdAt);
          const pReceiptUrl = getPaymentReceiptUrl(p);
          return `
            <div class="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="space-y-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <strong class="text-sm tabular-nums text-zinc-900 dark:text-zinc-50">₱${Number(p.amount || 0).toLocaleString()}</strong>
                    ${getPaymentMethodBadgeHtml(p.method)}
                    <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold border ${ver ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800" : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800"}">${ver ? "Verified" : "Needs Verification"}</span>
                  </div>
                  <div class="text-[11px] text-zinc-600 dark:text-zinc-400">
                    <span>Sent: <strong class="text-zinc-900 dark:text-zinc-200">${escapeHtml(pSent.dateLabel)} ${escapeHtml(pSent.timeLabel)}</strong></span>
                    ${p.reference ? ` • Ref: <span class="font-mono font-semibold text-zinc-900 dark:text-zinc-100">${escapeHtml(p.reference)}</span>` : ""}
                  </div>
                  <div class="text-[10px] text-zinc-400 font-mono">
                    Tx ID: ${escapeHtml(p.id || "—")} • Source: ${escapeHtml(p.source || "—")}${p.ocrConfidence ? ` • OCR: ${escapeHtml(String(p.ocrConfidence).toUpperCase())}` : ""}
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  ${pReceiptUrl ? `<button type="button" class="drawer-view-proof-btn px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:border-prime-blue text-[10px] font-medium cursor-pointer" data-pidx="${pIdx}">View Image</button>` : ""}
                  ${(!ver && !p.isSynthetic) ? `<button class="admin-verify-pay-btn bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded-md text-[10px] font-semibold cursor-pointer" data-pid="${p.id}">Verify</button>` : ""}
                </div>
              </div>
              ${pReceiptUrl ? `
                <div class="bg-zinc-50 dark:bg-[#111113] p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center gap-3">
                  <button type="button" class="drawer-view-proof-btn group relative block shrink-0 rounded border border-zinc-200 dark:border-zinc-700 overflow-hidden cursor-pointer hover:border-prime-blue" data-pidx="${pIdx}" title="Click to inspect full image">
                    <img src="${escapeHtml(pReceiptUrl)}" alt="Payment Proof" class="w-24 h-24 object-cover group-hover:opacity-90" />
                  </button>
                  <div class="text-[11px] text-zinc-500 dark:text-zinc-400 space-y-1">
                    <div class="font-semibold text-zinc-900 dark:text-zinc-100">Uploaded Receipt Image</div>
                    <div>Click thumbnail to open in the zoom/rotate viewer, or <a href="${escapeHtml(pReceiptUrl)}" target="_blank" class="text-blue-600 dark:text-blue-400 hover:underline">open in new tab</a>.</div>
                  </div>
                </div>
              ` : `<div class="text-[11px] text-zinc-400 italic">No receipt image uploaded for this transaction.</div>`}
            </div>
          `;
        }).join("");

    listEl.querySelectorAll(".drawer-view-proof-btn").forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute("data-pidx") || "0", 10);
        const targetPayment = effectivePayments[idx] || null;
        openProofModal(booking, targetPayment, effectivePayments);
      };
    });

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
let adminMatrixYear = new Date().getFullYear();
let adminMatrixMonth = new Date().getMonth();

function populateBlockUnitDropdown() {
  const optionsHtml = currentUnitsList.map(u => `<option value="${u.id}">${escapeHtml(u.name || u.unitNumber || u.id)}</option>`).join("");
  const select = document.getElementById("block-unit-select");
  if (select) select.innerHTML = optionsHtml;
  const poSelect = document.getElementById("po-unit-select");
  if (poSelect) poSelect.innerHTML = optionsHtml;
  renderPriceOverridesSection();
  renderAdminAvailabilityMatrix();
}

function renderAdminAvailabilityMatrix() {
  const container = document.getElementById("admin-matrix-container");
  const labelEl = document.getElementById("matrix-month-label");
  if (!container) return;

  const monthDate = new Date(adminMatrixYear, adminMatrixMonth, 1);
  if (labelEl) {
    labelEl.textContent = monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }

  const daysInMonth = new Date(adminMatrixYear, adminMatrixMonth + 1, 0).getDate();
  if (!currentUnitsList.length) {
    container.innerHTML = `<div class="p-6 text-center text-xs text-zinc-400">Load units to view availability matrix.</div>`;
    return;
  }

  const activeBookings = currentBookingsList.filter((b) => String(b.status || "").toLowerCase() !== "cancelled");
  const pad = (n) => String(n).padStart(2, "0");
  const ym = `${adminMatrixYear}-${pad(adminMatrixMonth + 1)}`;

  const headerCells = Array.from({ length: daysInMonth }, (_, i) => {
    const d = i + 1;
    const dt = new Date(adminMatrixYear, adminMatrixMonth, d);
    const isWknd = dt.getDay() === 0 || dt.getDay() === 6;
    return `<th class="min-w-[26px] py-1.5 text-center text-[10px] font-mono border-l border-zinc-200 dark:border-zinc-800 ${isWknd ? "bg-amber-50/60 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300" : "text-zinc-500 dark:text-zinc-400"}">${d}</th>`;
  }).join("");

  const bodyRows = currentUnitsList.map((u) => {
    const uBookings = activeBookings.filter((b) => String(b.unitId || "") === String(u.id));
    const dayCells = Array.from({ length: daysInMonth }, (_, i) => {
      const ymd = `${ym}-${pad(i + 1)}`;
      const match = uBookings.find((b) => {
        const ci = String(b.checkinDate || "").split("T")[0];
        const co = String(b.checkoutDate || "").split("T")[0];
        return ci && co && ymd >= ci && ymd < co;
      });
      if (!match) {
        return `<td class="border-l border-zinc-100 dark:border-zinc-800/70 h-8"></td>`;
      }
      const st = String(match.status || "").toLowerCase();
      const src = String(match.source || match.channel || "").toLowerCase();
      const isBlocked = st === "blocked" || match.bookingType === "blocked";
      let bg = "bg-emerald-500/85 hover:bg-emerald-600";
      if (isBlocked) bg = "bg-zinc-500/80 hover:bg-zinc-600";
      else if (src.includes("airbnb")) bg = "bg-rose-500/85 hover:bg-rose-600";
      else if (src.includes("booking")) bg = "bg-blue-500/85 hover:bg-blue-600";
      else if (st === "pending") bg = "bg-amber-400/90 hover:bg-amber-500";
      const tip = `${match.guestFirstName || ""} ${match.guestLastName || ""} (${match.status || ""}) ${match.checkinDate}→${match.checkoutDate}`.trim();
      return `<td class="border-l border-zinc-100 dark:border-zinc-800/70 p-0.5 h-8"><button type="button" class="matrix-booking-bar w-full h-full rounded-sm ${bg} cursor-pointer block" data-id="${match.id}" title="${escapeHtml(tip)}"></button></td>`;
    }).join("");

    return `
      <tr class="border-t border-zinc-200 dark:border-zinc-800">
        <td class="sticky left-0 z-10 bg-white dark:bg-[#18181B] px-3 py-1.5 text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap border-r border-zinc-200 dark:border-zinc-800">${escapeHtml(u.name || u.id)}</td>
        ${dayCells}
      </tr>`;
  }).join("");

  container.innerHTML = `
    <table class="w-full border-collapse">
      <thead class="bg-zinc-50 dark:bg-[#111113]">
        <tr>
          <th class="sticky left-0 z-10 bg-zinc-50 dark:bg-[#111113] px-3 py-1.5 text-left text-[10px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 border-r border-zinc-200 dark:border-zinc-800">Unit</th>
          ${headerCells}
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>`;

  container.querySelectorAll(".matrix-booking-bar").forEach((bar) => {
    bar.onclick = () => {
      const bId = bar.getAttribute("data-id");
      const found = bId ? currentBookingsById.get(bId) : null;
      if (found) openAdminBookingModal(found);
    };
  });
}

function renderPriceOverridesSection() {
  const listEl = document.getElementById("price-overrides-list");
  if (!listEl) return;

  const all = [];
  currentUnitsList.forEach((u) => {
    (Array.isArray(u.priceOverrides) ? u.priceOverrides : []).forEach((ov) => {
      all.push({ unitId: u.id, unitName: u.name || u.id, ...ov });
    });
  });

  if (all.length === 0) {
    listEl.innerHTML = `<p class="text-xs text-zinc-400 py-8 text-center">No dynamic weekend or event price overrides configured yet.</p>`;
    return;
  }

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  listEl.innerHTML = all.map((ov) => {
    const daysLabel = Array.isArray(ov.daysOfWeek) && ov.daysOfWeek.length
      ? ov.daysOfWeek.map((d) => dayNames[d] || "").filter(Boolean).join("/")
      : "Every night";
    return `
      <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113]">
        <div>
          <div class="font-semibold text-zinc-900 dark:text-zinc-100">${escapeHtml(ov.unitName)} — ${escapeHtml(ov.label || "Event Rate")}</div>
          <div class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">${escapeHtml(ov.startDate)} → ${escapeHtml(ov.endDate)} • ${escapeHtml(daysLabel)}</div>
        </div>
        <div class="flex items-center gap-2.5">
          <strong class="text-sm tabular-nums text-emerald-700 dark:text-emerald-400">₱${Number(ov.nightlyPrice || 0).toLocaleString()}/nt</strong>
          <button type="button" class="delete-po-btn text-[11px] text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 px-2.5 py-1 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer" data-unit-id="${escapeHtml(ov.unitId)}" data-ov-id="${escapeHtml(ov.id)}">Remove</button>
        </div>
      </div>`;
  }).join("");

  listEl.querySelectorAll(".delete-po-btn").forEach((btn) => {
    btn.onclick = async () => {
      const unitId = btn.getAttribute("data-unit-id");
      const ovId = btn.getAttribute("data-ov-id");
      const unit = currentUnitsList.find((u) => String(u.id) === String(unitId));
      if (!unit) return;
      const next = (unit.priceOverrides || []).filter((x) => String(x.id) !== String(ovId));
      try {
        await updateDoc(doc(db, "units", unitId), { priceOverrides: next, updatedAt: serverTimestamp() });
        unit.priceOverrides = next;
        localStorage.removeItem("mp_units_catalog_v2");
        localStorage.removeItem("mp_units_timestamp_v2");
        showToast("Price override removed.", "info");
        renderPriceOverridesSection();
      } catch (err) {
        alert("Failed to remove override: " + err.message);
      }
    };
  });
}

function setupCalendarMatrixAndPricingEvents() {
  const syncTabBtn = document.getElementById("calendar-tab-sync-btn");
  if (syncTabBtn) {
    syncTabBtn.onclick = () =>
      runGlobalCalendarSync(syncTabBtn, document.getElementById("calendar-tab-sync-icon"));
  }

  const prevBtn = document.getElementById("matrix-prev-month-btn");
  const nextBtn = document.getElementById("matrix-next-month-btn");
  if (prevBtn) {
    prevBtn.onclick = () => {
      adminMatrixMonth--;
      if (adminMatrixMonth < 0) { adminMatrixMonth = 11; adminMatrixYear--; }
      renderAdminAvailabilityMatrix();
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      adminMatrixMonth++;
      if (adminMatrixMonth > 11) { adminMatrixMonth = 0; adminMatrixYear++; }
      renderAdminAvailabilityMatrix();
    };
  }

  const poForm = document.getElementById("price-override-form");
  if (poForm) {
    poForm.onsubmit = async (e) => {
      e.preventDefault();
      const unitId = document.getElementById("po-unit-select")?.value;
      const label = document.getElementById("po-label")?.value.trim();
      const startDate = document.getElementById("po-start-date")?.value;
      const endDate = document.getElementById("po-end-date")?.value;
      const nightlyPrice = Number(document.getElementById("po-price")?.value || 0);
      const preset = document.getElementById("po-days-preset")?.value || "all";
      if (!unitId || !label || !startDate || !endDate || endDate < startDate || nightlyPrice <= 0) {
        return alert("Please enter a valid unit, label, date range, and nightly rate.");
      }

      const unit = currentUnitsList.find((u) => String(u.id) === String(unitId));
      const daysOfWeek = preset === "all" ? [] : preset.split(",").map(Number);
      const entry = {
        id: `po_${Date.now()}`,
        label,
        startDate,
        endDate,
        nightlyPrice,
        ...(daysOfWeek.length ? { daysOfWeek } : {}),
      };
      const nextOverrides = [...(Array.isArray(unit?.priceOverrides) ? unit.priceOverrides : []), entry];
      const submitBtn = document.getElementById("po-submit-btn");
      if (submitBtn) submitBtn.disabled = true;
      try {
        await setDoc(doc(db, "units", unitId), { priceOverrides: nextOverrides, updatedAt: serverTimestamp() }, { merge: true });
        if (unit) unit.priceOverrides = nextOverrides;
        localStorage.removeItem("mp_units_catalog_v2");
        localStorage.removeItem("mp_units_timestamp_v2");
        poForm.reset();
        showToast("Dynamic price override saved!", "success");
        renderPriceOverridesSection();
      } catch (err) {
        alert("Failed to save price override: " + err.message);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    };
  }
}

function renderBlockedDatesSection() {
  const listEl = document.getElementById("blocked-dates-list");
  const countEl = document.getElementById("blocked-dates-count");
  if (!listEl) return;

  const blocked = currentBookingsList.filter(b => b.status === "blocked" || b.bookingType === "blocked");
  if (countEl) countEl.textContent = `${blocked.length} blocked`;

  if (blocked.length === 0) {
    listEl.innerHTML = `<p class="text-xs text-zinc-400 py-8 text-center">No blocked dates found.</p>`;
    return;
  }

  listEl.innerHTML = blocked.map(b => `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113]">
      <div>
        <div class="font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <i data-lucide="lock" class="w-3.5 h-3.5 text-zinc-500"></i>
          ${escapeHtml(b.unitName || b.unitId || "Unit")}
        </div>
        <div class="text-xs font-mono text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">${escapeHtml(b.checkinDate)} → ${escapeHtml(b.checkoutDate)}</div>
        ${b.notes || b.specialRequests ? `<p class="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">${escapeHtml(b.notes || b.specialRequests)}</p>` : ""}
      </div>
      <div class="flex items-center gap-2">
        <button class="convert-blocked-btn bg-prime-blue hover:bg-harbor-blue text-white font-semibold px-3 py-1.5 rounded-md text-xs cursor-pointer" data-id="${b.id}">
          Convert to Booking
        </button>
        <button class="unblock-dates-btn bg-white dark:bg-[#09090B] border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 font-medium px-3 py-1.5 rounded-md text-xs cursor-pointer" data-id="${b.id}">
          Unblock
        </button>
      </div>
    </div>
  `).join("");
  refreshLucideIcons();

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
      openDialogEl(document.getElementById("convert-blocked-modal"));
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
  const convertSourceSelect = document.getElementById("convert-source");
  const convertCustomCheck = document.getElementById("convert-custom-amount");
  const convertWaiveCheck = document.getElementById("convert-waive-deposit");
  const convertWaiveLabel = document.getElementById("convert-waive-deposit-label");

  const syncConvertSourceDefaults = () => {
    const src = convertSourceSelect?.value || "direct";
    const ota = isOtaSourceValue(src);
    if (convertWaiveCheck) {
      convertWaiveCheck.checked = ota;
      convertWaiveCheck.disabled = ota;
    }
    if (convertWaiveLabel) {
      convertWaiveLabel.textContent = ota
        ? "No Security Deposit (Airbnb / Booking.com)"
        : "Waive Security Deposit (₱1,000)";
    }
    if (convertCustomCheck) {
      convertCustomCheck.checked = true;
    }
  };

  if (convertSourceSelect) {
    convertSourceSelect.onchange = syncConvertSourceDefaults;
    syncConvertSourceDefaults();
  }

  if (closeConvertBtn) closeConvertBtn.onclick = () => closeDialogEl(document.getElementById("convert-blocked-modal"));
  if (convertForm) {
    convertForm.onsubmit = async (e) => {
      e.preventDefault();
      const id = document.getElementById("convert-booking-id")?.value;
      const sourceVal = convertSourceSelect?.value || "direct";
      const ota = isOtaSourceValue(sourceVal);
      const waived = ota || Boolean(convertWaiveCheck?.checked);
      const isCustom = Boolean(convertCustomCheck?.checked);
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
            source: sourceVal,
            guestFirstName: firstName,
            guestLastName: lastName,
            guestName: `${firstName} ${lastName}`,
            guestPhone: phone,
            totalAmount,
            isCustomAmount: isCustom,
            securityDepositWaived: waived,
            securityDepositStatus: waived ? "Waived" : "Unpaid",
            securityDeposit: {
              amount: waived ? 0 : 1000,
              status: waived ? "Waived" : "Unpaid",
            },
            paymentStatus: "Unpaid"
          })
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || "Failed to convert booking");
        }
        closeDialogEl(document.getElementById("convert-blocked-modal"));
        convertForm.reset();
        syncConvertSourceDefaults();
        showToast("Converted to guest booking!", "success");
      } catch (err) {
        alert("Conversion failed: " + err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    };
  }
}

let adminAuditLogsList = [];
let activeAuditFilter = "all";
let activeAuditSearch = "";

function renderAdminAuditLogs() {
  const tbody = document.getElementById("admin-audit-tbody");
  if (!tbody) return;
  const q = activeAuditSearch.trim().toLowerCase();
  const rows = adminAuditLogsList.filter((e) => {
    if (activeAuditFilter !== "all" && e.entityType !== activeAuditFilter) return false;
    if (!q) return true;
    const hay = `${e.action || ""} ${e.summary || ""} ${e.actorEmail || ""} ${e.unitName || ""} ${e.guestName || ""} ${e.bookingId || ""}`.toLowerCase();
    return hay.includes(q);
  });

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-10 text-center text-zinc-400 text-xs">No money audit events recorded yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((e) => {
    const dt = e.createdAt ? new Date(e.createdAt).toLocaleString("en-PH") : "—";
    return `
      <tr class="hover:bg-zinc-50 dark:hover:bg-zinc-900/50">
        <td class="py-3 px-4 font-mono text-[11px] whitespace-nowrap text-zinc-500 dark:text-zinc-400">${escapeHtml(dt)}</td>
        <td class="py-3 px-4">
          <span class="inline-block px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[10px] font-semibold text-zinc-800 dark:text-zinc-200">${escapeHtml(e.action || "event")}</span>
          <div class="text-zinc-600 dark:text-zinc-300 mt-1">${escapeHtml(e.summary || "")}</div>
        </td>
        <td class="py-3 px-4">
          <div class="font-medium text-zinc-900 dark:text-zinc-100">${escapeHtml(e.unitName || "—")}</div>
          <div class="text-[11px] text-zinc-500 dark:text-zinc-400">${escapeHtml(e.guestName || e.bookingId || "")}</div>
        </td>
        <td class="py-3 px-4 font-semibold tabular-nums whitespace-nowrap text-zinc-900 dark:text-zinc-100">${typeof e.amount === "number" ? "₱" + e.amount.toLocaleString() : "—"}</td>
        <td class="py-3 px-4 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">${escapeHtml(e.actorEmail || e.actorUid || "system")}</td>
        <td class="py-3 px-4 font-mono text-[10px] text-zinc-500 dark:text-zinc-400 max-w-[260px] break-all">
          ${e.before ? `<div>Before: ${escapeHtml(JSON.stringify(e.before))}</div>` : ""}
          ${e.after ? `<div class="text-zinc-800 dark:text-zinc-200">After: ${escapeHtml(JSON.stringify(e.after))}</div>` : ""}
        </td>
      </tr>`;
  }).join("");
}

async function loadAdminAuditLogs() {
  const tbody = document.getElementById("admin-audit-tbody");
  if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="py-10 text-center text-zinc-400 text-xs">Loading audit logs...</td></tr>`;
  try {
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch(`${API_BASE_URL}/audit-logs?limit=200`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    adminAuditLogsList = await res.json();
    renderAdminAuditLogs();
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="py-10 text-center text-red-500 text-xs">Could not load audit logs: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function setupAdminAuditEvents() {
  document.querySelectorAll(".audit-filter-btn").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".audit-filter-btn").forEach((b) => {
        b.classList.remove("bg-white", "dark:bg-zinc-900", "text-zinc-900", "dark:text-zinc-50", "shadow-xs");
        b.classList.add("text-zinc-600", "dark:text-zinc-400");
      });
      btn.classList.add("bg-white", "dark:bg-zinc-900", "text-zinc-900", "dark:text-zinc-50", "shadow-xs");
      btn.classList.remove("text-zinc-600", "dark:text-zinc-400");
      activeAuditFilter = btn.getAttribute("data-audit-filter") || "all";
      renderAdminAuditLogs();
    };
  });
  const searchInp = document.getElementById("admin-audit-search");
  if (searchInp) {
    searchInp.addEventListener("input", () => {
      activeAuditSearch = searchInp.value;
      renderAdminAuditLogs();
    });
  }
  const refBtn = document.getElementById("admin-audit-refresh-btn");
  if (refBtn) refBtn.onclick = loadAdminAuditLogs;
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
  const lucideName = type === "success" ? "check-circle-2" : type === "error" ? "alert-circle" : "info";
  const colorClass = type === "success" ? "text-emerald-400" : type === "error" ? "text-red-400" : "text-[#93C5FD]";
  icon.innerHTML = `<i data-lucide="${lucideName}" class="w-4 h-4 ${colorClass}"></i>`;
  refreshLucideIcons();

  toast.classList.remove("translate-y-16", "opacity-0", "pointer-events-none");
  setTimeout(() => {
    toast.classList.add("translate-y-16", "opacity-0", "pointer-events-none");
  }, 3500);
}

// ========================================================
// DEVELOPER EARNINGS DASHBOARD
// ========================================================
function setupDashboardPeriodButtons() {
  if (dashboardPeriodBound) return;
  dashboardPeriodBound = true;
  document.querySelectorAll(".dash-period-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeDashboardPeriod = btn.getAttribute("data-dash-period") || "all";
      document.querySelectorAll(".dash-period-btn").forEach((b) => {
        const active = b === btn;
        b.className = active
          ? "dash-period-btn px-3 py-1 rounded-md font-semibold bg-white dark:bg-[#18181B] text-zinc-900 dark:text-zinc-50 shadow-xs cursor-pointer"
          : "dash-period-btn px-3 py-1 rounded-md font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer";
      });
      renderDevDashboard();
    });
  });
}

function getBookingNightsCount(b) {
  if (b?.checkinDate && b?.checkoutDate) {
    const ci = new Date(`${String(b.checkinDate).split("T")[0]}T00:00:00Z`);
    const co = new Date(`${String(b.checkoutDate).split("T")[0]}T00:00:00Z`);
    if (!Number.isNaN(ci.getTime()) && !Number.isNaN(co.getTime())) {
      return Math.max(1, Math.round((co.getTime() - ci.getTime()) / 86400000));
    }
  }
  return 1;
}

function computeBookingRevenueSplit(b) {
  const nights = getBookingNightsCount(b);
  const totalAmount = Math.max(0, Number(b?.totalAmount || 0) || 0);
  const hasExplicitSplit =
    b?.websiteDevShare !== undefined && b?.websiteDevShare !== null && b?.websiteDevShare !== "";

  if (hasExplicitSplit) {
    const devShare = Math.max(0, Number(b.websiteDevShare) || 0);
    const ownerSurplus = Math.max(0, Number(b.ownerSurplus ?? OWNER_WEBSITE_MARKUP_PER_NIGHT * nights) || 0);
    const baseRevenue = Math.max(0, Number(b.baseRevenue ?? (totalAmount - ownerSurplus - devShare)) || 0);
    return { nights, totalAmount, baseRevenue, ownerSurplus, devShare };
  }

  // Fallback for legacy website bookings missing stored split fields
  const devShare = Math.min(totalAmount, DEFAULT_WEB_DEV_MARKUP_PER_NIGHT * nights);
  const remaining = Math.max(0, totalAmount - devShare);
  const ownerSurplus = Math.min(remaining, OWNER_WEBSITE_MARKUP_PER_NIGHT * nights);
  const baseRevenue = Math.max(0, totalAmount - devShare - ownerSurplus);
  return { nights, totalAmount, baseRevenue, ownerSurplus, devShare };
}

function matchesDashboardPeriod(b, period) {
  if (period === "all") return true;
  const rawDate = String(b?.checkinDate || b?.createdAt || "").split("T")[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return false;
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const curMonthPrefix = `${y}-${String(m).padStart(2, "0")}`;
  if (period === "this-month") return rawDate.startsWith(curMonthPrefix);
  if (period === "this-year") return rawDate.startsWith(`${y}-`);
  if (period === "last-month") {
    const ly = m === 1 ? y - 1 : y;
    const lm = m === 1 ? 12 : m - 1;
    return rawDate.startsWith(`${ly}-${String(lm).padStart(2, "0")}`);
  }
  return true;
}

function renderDevDashboard() {
  const earnedEl = document.getElementById("dash-dev-earned");
  if (!earnedEl) return;

  const phpFmt = (n) => `₱${Math.round(Number(n) || 0).toLocaleString("en-PH")}`;
  const allWebBookings = currentBookingsList.filter((b) => {
    if (!isWebsiteBookingRecord(b)) return false;
    const st = String(b.status || "").toLowerCase();
    return st !== "cancelled" && st !== "blocked" && b.bookingType !== "blocked";
  });
  const periodBookings = allWebBookings.filter((b) => matchesDashboardPeriod(b, activeDashboardPeriod));

  let earnedTotal = 0;
  let earnedCount = 0;
  let pendingTotal = 0;
  let pendingCount = 0;
  let totalNights = 0;
  let totalVolume = 0;
  let totalBase = 0;
  let totalOwner = 0;
  let totalDev = 0;
  const unitMap = new Map();

  const rows = periodBookings.map((b) => {
    const split = computeBookingRevenueSplit(b);
    const payStatus = String(b.paymentStatus || b.bookingPaymentStatus || "").trim().toLowerCase();
    const isPaid = payStatus === "paid";

    if (isPaid) {
      earnedTotal += split.devShare;
      earnedCount += 1;
    } else {
      pendingTotal += split.devShare;
      pendingCount += 1;
    }

    totalNights += split.nights;
    totalVolume += split.totalAmount;
    totalBase += split.baseRevenue;
    totalOwner += split.ownerSurplus;
    totalDev += split.devShare;

    const unitLabel = b.unitName || currentUnitsList.find((u) => u.id === b.unitId)?.name || b.unitId || "Unit";
    const curUnit = unitMap.get(unitLabel) || { name: unitLabel, devShare: 0, earned: 0, nights: 0, count: 0 };
    curUnit.devShare += split.devShare;
    if (isPaid) curUnit.earned += split.devShare;
    curUnit.nights += split.nights;
    curUnit.count += 1;
    unitMap.set(unitLabel, curUnit);

    return { b, split, isPaid, payStatus, unitLabel };
  });

  // Update KPI Cards
  earnedEl.textContent = phpFmt(earnedTotal);
  const earnedSub = document.getElementById("dash-dev-earned-sub");
  if (earnedSub) earnedSub.textContent = `${earnedCount} paid booking${earnedCount === 1 ? "" : "s"}`;

  const pendingEl = document.getElementById("dash-dev-pending");
  if (pendingEl) pendingEl.textContent = phpFmt(pendingTotal);
  const pendingSub = document.getElementById("dash-dev-pending-sub");
  if (pendingSub) pendingSub.textContent = `${pendingCount} unpaid / partial`;

  const nightsEl = document.getElementById("dash-web-nights");
  if (nightsEl) nightsEl.textContent = totalNights.toLocaleString("en-PH");
  const avgEl = document.getElementById("dash-web-avg");
  const avgPerNight = totalNights > 0 ? totalDev / totalNights : 0;
  if (avgEl) avgEl.textContent = `Avg ${phpFmt(avgPerNight)} / night dev`;

  const volEl = document.getElementById("dash-web-volume");
  if (volEl) volEl.textContent = phpFmt(totalVolume);
  const countEl = document.getElementById("dash-web-bookings-count");
  if (countEl) countEl.textContent = `${periodBookings.length} website booking${periodBookings.length === 1 ? "" : "s"}`;

  // Update 3-Way Split Bar
  const splitSum = totalBase + totalOwner + totalDev;
  const pct = (v) => (splitSum > 0 ? `${Math.round((v / splitSum) * 1000) / 10}%` : "0%");
  const barBase = document.getElementById("dash-bar-base");
  const barOwner = document.getElementById("dash-bar-owner");
  const barDev = document.getElementById("dash-bar-dev");
  if (barBase) barBase.style.width = pct(totalBase);
  if (barOwner) barOwner.style.width = pct(totalOwner);
  if (barDev) barDev.style.width = pct(totalDev);

  const sBase = document.getElementById("dash-split-base");
  const sOwner = document.getElementById("dash-split-owner");
  const sDev = document.getElementById("dash-split-dev");
  if (sBase) sBase.textContent = `${phpFmt(totalBase)} (${pct(totalBase)})`;
  if (sOwner) sOwner.textContent = `${phpFmt(totalOwner)} (${pct(totalOwner)})`;
  if (sDev) sDev.textContent = `${phpFmt(totalDev)} (${pct(totalDev)})`;

  // Monthly Chart (last 6 months across all website bookings)
  const chartEl = document.getElementById("dash-monthly-chart");
  if (chartEl) {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      months.push({
        key,
        label: dt.toLocaleDateString("en-US", { month: "short" }),
        earned: 0,
        pending: 0,
      });
    }
    const monthByKey = new Map(months.map((m) => [m.key, m]));
    for (const b of allWebBookings) {
      const ym = String(b.checkinDate || b.createdAt || "").slice(0, 7);
      const bucket = monthByKey.get(ym);
      if (!bucket) continue;
      const split = computeBookingRevenueSplit(b);
      const isPaid = String(b.paymentStatus || b.bookingPaymentStatus || "").trim().toLowerCase() === "paid";
      if (isPaid) bucket.earned += split.devShare;
      else bucket.pending += split.devShare;
    }
    const maxMonthTotal = Math.max(1, ...months.map((m) => m.earned + m.pending));
    chartEl.innerHTML = months
      .map((m) => {
        const tot = m.earned + m.pending;
        const earnedH = Math.round((m.earned / maxMonthTotal) * 100);
        const pendingH = Math.round((m.pending / maxMonthTotal) * 100);
        return `
          <div class="flex-1 h-full flex flex-col justify-end items-center gap-1.5 min-w-0" title="${m.label}: ${phpFmt(m.earned)} earned, ${phpFmt(m.pending)} pending">
            <span class="text-[10px] font-semibold tabular-nums text-zinc-600 dark:text-zinc-400 truncate">${tot > 0 ? phpFmt(tot) : "—"}</span>
            <div class="w-full max-w-[44px] h-[125px] flex flex-col justify-end rounded-t-md overflow-hidden bg-zinc-100 dark:bg-zinc-800/70">
              ${pendingH > 0 ? `<div class="w-full bg-amber-400" style="height:${pendingH}%"></div>` : ""}
              ${earnedH > 0 ? `<div class="w-full bg-emerald-500" style="height:${earnedH}%"></div>` : ""}
            </div>
            <span class="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 pb-1">${m.label}</span>
          </div>`;
      })
      .join("");
  }

  // Earnings by Unit
  const unitListEl = document.getElementById("dash-by-unit-list");
  if (unitListEl) {
    const unitRows = Array.from(unitMap.values()).sort((a, b) => b.devShare - a.devShare);
    if (unitRows.length === 0) {
      unitListEl.innerHTML = `<div class="text-xs text-zinc-500 dark:text-zinc-400 py-8 text-center">No website bookings in this period yet.</div>`;
    } else {
      const maxU = Math.max(1, unitRows[0].devShare);
      unitListEl.innerHTML = unitRows
        .map(
          (u) => `
          <div class="space-y-1">
            <div class="flex items-center justify-between gap-2">
              <span class="font-medium text-zinc-800 dark:text-zinc-200 truncate">${escapeHtml(u.name)}</span>
              <strong class="tabular-nums text-prime-blue dark:text-[#60A5FA] shrink-0">${phpFmt(u.devShare)}</strong>
            </div>
            <div class="w-full h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div class="h-full rounded-full bg-prime-blue" style="width:${Math.max(4, Math.round((u.devShare / maxU) * 100))}%"></div>
            </div>
            <div class="text-[10px] text-zinc-500 dark:text-zinc-400">${u.count} booking${u.count === 1 ? "" : "s"} • ${u.nights} night${u.nights === 1 ? "" : "s"} • ${phpFmt(u.earned)} paid</div>
          </div>`
        )
        .join("");
    }
  }

  // Bookings Breakdown Table
  const tbody = document.getElementById("dash-bookings-tbody");
  const tblCount = document.getElementById("dash-table-count");
  if (tblCount) tblCount.textContent = `${rows.length} booking${rows.length === 1 ? "" : "s"}`;
  if (tbody) {
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="px-4 py-8 text-center text-zinc-500 dark:text-zinc-400">No website bookings found for this period.</td></tr>`;
    } else {
      rows.sort((a, b) => String(b.b.checkinDate || b.b.createdAt || "").localeCompare(String(a.b.checkinDate || a.b.createdAt || "")));
      tbody.innerHTML = rows
        .map(({ b, split, isPaid, payStatus, unitLabel }) => {
          const guest = `${b.guestFirstName || ""} ${b.guestLastName || ""}`.trim() || b.guestName || "Guest";
          const statusLabel = isPaid ? "Paid" : payStatus === "partial" ? "Partial" : (b.paymentStatus || "Pending");
          const badgeCls = isPaid
            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
            : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30";
          return `
            <tr class="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors">
              <td class="px-4 py-2.5 font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">${escapeHtml(unitLabel)}</td>
              <td class="px-4 py-2.5 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">${escapeHtml(guest)}</td>
              <td class="px-4 py-2.5 text-zinc-500 dark:text-zinc-400 whitespace-nowrap font-mono text-[11px]">${escapeHtml(b.checkinDate || "")} → ${escapeHtml(b.checkoutDate || "")}</td>
              <td class="px-4 py-2.5 text-right tabular-nums text-zinc-700 dark:text-zinc-300">${split.nights}</td>
              <td class="px-4 py-2.5 text-right tabular-nums text-zinc-700 dark:text-zinc-300">${phpFmt(split.totalAmount)}</td>
              <td class="px-4 py-2.5 text-right tabular-nums font-semibold text-prime-blue dark:text-[#60A5FA]">${phpFmt(split.devShare)}</td>
              <td class="px-4 py-2.5 text-right"><span class="inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${badgeCls}">${escapeHtml(statusLabel)}</span></td>
            </tr>`;
        })
        .join("");
    }
  }

  refreshLucideIcons();
}


// ========================================================
// LIVE ICAL SYNC STATUS & GLOBAL / PER-UNIT SYNC
// ========================================================
async function runGlobalCalendarSync(btnEl, iconEl) {
  if (btnEl) btnEl.disabled = true;
  if (iconEl) iconEl.classList.add("animate-spin");
  try {
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch(`${API_BASE_URL}/calendar-sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    const totalUnits = Number(data.totalUnits ?? currentUnitsList.length);
    const totalSynced = Number(data.totalSynced ?? 0);
    const totalEvents = Number(data.totalEvents ?? 0);
    const conflicts = Number(data.conflictsFound ?? 0);
    const msg = `Synced ${totalSynced}/${totalUnits} units · ${totalEvents} event${totalEvents === 1 ? "" : "s"}${conflicts > 0 ? ` · ${conflicts} conflict${conflicts === 1 ? "" : "s"}` : ""}`;
    showToast(msg, conflicts > 0 ? "info" : "success");
    await loadUnits();
    renderAdminAvailabilityMatrix();
  } catch (err) {
    console.error("Calendar sync error:", err);
    showToast(`Calendar sync failed: ${err.message || "Check connection or auth"}`, "error");
  } finally {
    if (btnEl) btnEl.disabled = false;
    if (iconEl) iconEl.classList.remove("animate-spin");
  }
}

async function runSingleUnitCalendarSync(unitId, btnEl) {
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = "Syncing...";
  }
  try {
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch(`${API_BASE_URL}/calendar-sync/${encodeURIComponent(unitId)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const imported = Number(data.totalImported ?? 0);
    const conflicts = Number(data.conflictsFound ?? 0);
    showToast(`${data.unitName || unitId}: ${imported} events synced${conflicts ? ` (${conflicts} conflict)` : ""}`, "success");
    await loadUnits();
    renderAdminAvailabilityMatrix();
  } catch (err) {
    showToast(`Sync failed for unit: ${err.message}`, "error");
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = "Sync";
    }
  }
}

function formatManilaDateTimeShort(isoStr) {
  if (!isoStr) return "Never synced";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  try {
    return new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(d) + " PHT";
  } catch {
    return d.toLocaleString();
  }
}

function renderSourceSyncPill(label, url, sourceResult) {
  if (!url) {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-[10px] font-medium">${escapeHtml(label)}: Not linked</span>`;
  }
  if (!sourceResult) {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-medium">${escapeHtml(label)}: Pending sync</span>`;
  }
  if (sourceResult.ok) {
    const cnt = Number(sourceResult.count ?? 0);
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold">${escapeHtml(label)}: OK (${cnt})</span>`;
  }
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 text-[10px] font-semibold" title="${escapeHtml(sourceResult.error || "Sync error")}">${escapeHtml(label)}: Error</span>`;
}

function renderCalendarSyncStatus() {
  const listEl = document.getElementById("calendar-sync-status-list");
  const summaryBadge = document.getElementById("calendar-sync-summary-badge");
  if (!listEl) return;

  if (!currentUnitsList.length) {
    listEl.innerHTML = `<div class="col-span-full text-xs text-zinc-400 py-4 text-center">No units loaded yet.</div>`;
    if (summaryBadge) summaryBadge.textContent = "0 units";
    return;
  }

  let linkedCount = 0;
  let errorCount = 0;

  listEl.innerHTML = currentUnitsList.map((u) => {
    const airbnbUrl = u.calendars?.airbnb || "";
    const bookingUrl = u.calendars?.bookingcom || u.calendars?.bookingCom || "";
    if (airbnbUrl || bookingUrl) linkedCount += 1;

    const airbnbRes = u.calendarSync?.sources?.airbnb;
    const bookingRes = u.calendarSync?.sources?.bookingcom;
    if ((airbnbUrl && airbnbRes && !airbnbRes.ok) || (bookingUrl && bookingRes && !bookingRes.ok)) {
      errorCount += 1;
    }

    const lastSyncedLabel = formatManilaDateTimeShort(u.calendarSync?.lastSyncedAt);

    return `
      <div class="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] flex items-start justify-between gap-2">
        <div class="min-w-0 space-y-1.5">
          <div class="font-semibold text-zinc-900 dark:text-zinc-100 truncate">${escapeHtml(u.name || u.id)}</div>
          <div class="flex flex-wrap items-center gap-1.5">
            ${renderSourceSyncPill("Airbnb", airbnbUrl, airbnbRes)}
            ${renderSourceSyncPill("Booking.com", bookingUrl, bookingRes)}
          </div>
          <div class="text-[10px] text-zinc-500 dark:text-zinc-400">Last synced: ${escapeHtml(lastSyncedLabel)}</div>
        </div>
        <button type="button" class="sync-single-unit-btn h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#18181B] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 shrink-0 cursor-pointer" data-unit-id="${escapeHtml(u.id)}">
          Sync
        </button>
      </div>
    `;
  }).join("");

  if (summaryBadge) {
    summaryBadge.textContent = errorCount > 0
      ? `${linkedCount}/${currentUnitsList.length} linked · ${errorCount} error`
      : `${linkedCount}/${currentUnitsList.length} units linked`;
    summaryBadge.className = errorCount > 0
      ? "text-[11px] font-semibold px-2.5 py-1 rounded-md bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800"
      : "text-[11px] font-medium px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800";
  }

  listEl.querySelectorAll(".sync-single-unit-btn").forEach((btn) => {
    btn.onclick = () => {
      const uid = btn.getAttribute("data-unit-id");
      if (uid) runSingleUnitCalendarSync(uid, btn);
    };
  });
}

// ========================================================
// SITE CONTENT & FAQS EDITOR (config/siteContent)
// ========================================================
const DEFAULT_SITE_FAQS = [
  {
    q: "What are the check-in and check-out times?",
    a: "Standard check-in is at 2:00 PM and check-out is at 12:00 PM at Shore Residences, Pasay City. Early check-in or late check-out may be arranged subject to unit availability.",
  },
  {
    q: "Is there a security deposit required upon check-in?",
    a: "Yes. A refundable ₱1,000 security deposit is payable upon check-in for direct website bookings and returned after check-out inspection.",
  },
  {
    q: "How far is Shore Residences from SM Mall of Asia and MOA Arena?",
    a: "Shore Residences sits right beside the Mall of Asia Complex — roughly a 5-minute walk to SM Mall of Asia and around 7 minutes to MOA Arena and SMX Convention Center.",
  },
  {
    q: "Is swimming pool access free?",
    a: "Resort pool access requires building admin pool vouchers paid separately at the admin office (typically ₱150 per guest on regular days and ₱300 on holidays; pools are closed on Mondays for maintenance).",
  },
  {
    q: "Is parking available at Shore Residences?",
    a: "Yes, paid guest parking is available at Shore Residences and nearby Mall of Asia parking areas. Rates follow building management schedules.",
  },
  {
    q: "Why book directly instead of Airbnb or Booking.com?",
    a: "Direct website bookings skip third-party guest service fees, give you live unit availability, and include self-service ID upload and check-in pass access via our My Booking portal.",
  },
  {
    q: "Are pets or smoking allowed inside the units?",
    a: "Condo building rules prohibit pets and strictly forbid smoking or vaping inside the units. Designated smoking areas are located outside the towers.",
  },
  {
    q: "How close is Shore Residences to NAIA Airport?",
    a: "Via the NAIA Expressway (NAIAX), Shore Residences is about 15 to 20 minutes from NAIA Terminals 1, 2, 3, and 4 depending on traffic.",
  },
];

function updateSiteBannerPreview() {
  const enabled = Boolean(document.getElementById("sc-banner-enabled")?.checked);
  const text = document.getElementById("sc-banner-text")?.value.trim() || "";
  const ctaLabel = document.getElementById("sc-banner-cta-label")?.value.trim() || "";
  const preview = document.getElementById("sc-banner-preview");
  const prevText = document.getElementById("sc-banner-preview-text");
  const prevCta = document.getElementById("sc-banner-preview-cta");
  if (!preview || !prevText || !prevCta) return;

  if (!enabled || !text) {
    preview.classList.add("hidden");
    return;
  }
  prevText.textContent = text;
  if (ctaLabel) {
    prevCta.textContent = ctaLabel;
    prevCta.classList.remove("hidden");
  } else {
    prevCta.classList.add("hidden");
  }
  preview.classList.remove("hidden");
}

function renderSiteContentFaqs() {
  const listEl = document.getElementById("sc-faqs-list");
  if (!listEl) return;

  if (siteContentFaqs.length === 0) {
    listEl.innerHTML = `<div class="p-6 text-center rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400">Using built-in default FAQs. Click <strong>Load Default FAQs</strong> or <strong>Add FAQ</strong> to customize them live.</div>`;
    return;
  }

  listEl.innerHTML = siteContentFaqs.map((faq, idx) => `
    <div class="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] space-y-2" data-faq-idx="${idx}">
      <div class="flex items-center justify-between gap-2">
        <span class="font-semibold text-[11px] text-zinc-500 dark:text-zinc-400">FAQ #${idx + 1}</span>
        <div class="flex items-center gap-1">
          <button type="button" class="sc-faq-up-btn p-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#18181B] text-zinc-600 dark:text-zinc-300 disabled:opacity-30 cursor-pointer" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Move up">
            <i data-lucide="arrow-up" class="w-3 h-3"></i>
          </button>
          <button type="button" class="sc-faq-down-btn p-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#18181B] text-zinc-600 dark:text-zinc-300 disabled:opacity-30 cursor-pointer" data-idx="${idx}" ${idx === siteContentFaqs.length - 1 ? "disabled" : ""} title="Move down">
            <i data-lucide="arrow-down" class="w-3 h-3"></i>
          </button>
          <button type="button" class="sc-faq-del-btn p-1 rounded border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer" data-idx="${idx}" title="Delete FAQ">
            <i data-lucide="trash-2" class="w-3 h-3"></i>
          </button>
        </div>
      </div>
      <input type="text" class="sc-faq-q-input w-full h-9 bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 text-zinc-900 dark:text-zinc-100 font-medium outline-none focus:ring-2 focus:ring-prime-blue/40" placeholder="Question" data-idx="${idx}" value="${escapeHtml(faq.q || "")}" />
      <textarea rows="2" class="sc-faq-a-input w-full bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-lg p-2.5 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-prime-blue/40" placeholder="Answer" data-idx="${idx}">${escapeHtml(faq.a || "")}</textarea>
    </div>
  `).join("");
  refreshLucideIcons();

  listEl.querySelectorAll(".sc-faq-q-input").forEach((inp) => {
    inp.addEventListener("input", () => {
      const i = parseInt(inp.getAttribute("data-idx"), 10);
      if (siteContentFaqs[i]) siteContentFaqs[i].q = inp.value;
    });
  });
  listEl.querySelectorAll(".sc-faq-a-input").forEach((ta) => {
    ta.addEventListener("input", () => {
      const i = parseInt(ta.getAttribute("data-idx"), 10);
      if (siteContentFaqs[i]) siteContentFaqs[i].a = ta.value;
    });
  });
  listEl.querySelectorAll(".sc-faq-up-btn").forEach((btn) => {
    btn.onclick = () => {
      const i = parseInt(btn.getAttribute("data-idx"), 10);
      if (i <= 0) return;
      [siteContentFaqs[i - 1], siteContentFaqs[i]] = [siteContentFaqs[i], siteContentFaqs[i - 1]];
      renderSiteContentFaqs();
    };
  });
  listEl.querySelectorAll(".sc-faq-down-btn").forEach((btn) => {
    btn.onclick = () => {
      const i = parseInt(btn.getAttribute("data-idx"), 10);
      if (i >= siteContentFaqs.length - 1) return;
      [siteContentFaqs[i + 1], siteContentFaqs[i]] = [siteContentFaqs[i], siteContentFaqs[i + 1]];
      renderSiteContentFaqs();
    };
  });
  listEl.querySelectorAll(".sc-faq-del-btn").forEach((btn) => {
    btn.onclick = () => {
      const i = parseInt(btn.getAttribute("data-idx"), 10);
      siteContentFaqs.splice(i, 1);
      renderSiteContentFaqs();
    };
  });
}

async function loadSiteContent() {
  try {
    const snap = await getDoc(doc(db, "config", "siteContent"));
    const data = snap.exists() ? snap.data() : {};
    siteContentLoadedOnce = true;

    const bEnabled = document.getElementById("sc-banner-enabled");
    const bText = document.getElementById("sc-banner-text");
    const bCtaLabel = document.getElementById("sc-banner-cta-label");
    const bCtaUrl = document.getElementById("sc-banner-cta-url");
    if (bEnabled) bEnabled.checked = Boolean(data.announcement?.enabled);
    if (bText) bText.value = data.announcement?.text || "";
    if (bCtaLabel) bCtaLabel.value = data.announcement?.ctaLabel || "";
    if (bCtaUrl) bCtaUrl.value = data.announcement?.ctaUrl || "/book";

    const hBadge = document.getElementById("sc-hero-badge");
    const hHead = document.getElementById("sc-hero-headline");
    const hSub = document.getElementById("sc-hero-subtitle");
    if (hBadge) hBadge.value = data.hero?.badge || "";
    if (hHead) hHead.value = data.hero?.headline || "";
    if (hSub) hSub.value = data.hero?.subtitle || "";

    const cPhone = document.getElementById("sc-contact-phone");
    const cEmail = document.getElementById("sc-contact-email");
    const cIn = document.getElementById("sc-contact-checkin");
    const cOut = document.getElementById("sc-contact-checkout");
    const cDep = document.getElementById("sc-contact-deposit");
    if (cPhone) cPhone.value = data.contact?.phone || "";
    if (cEmail) cEmail.value = data.contact?.email || "";
    if (cIn) cIn.value = data.contact?.checkinLabel || "";
    if (cOut) cOut.value = data.contact?.checkoutLabel || "";
    if (cDep) cDep.value = data.contact?.depositNote || "";

    siteContentFaqs = Array.isArray(data.faqs)
      ? data.faqs.filter((f) => f && typeof f.q === "string" && typeof f.a === "string").map((f) => ({ q: f.q, a: f.a }))
      : [];

    const savedEl = document.getElementById("sc-last-saved");
    if (savedEl && data.updatedAt) {
      savedEl.textContent = `Saved ${formatManilaDateTimeShort(data.updatedAt)}`;
    }

    updateSiteBannerPreview();
    renderSiteContentFaqs();
  } catch (err) {
    console.warn("Could not load siteContent:", err);
  }
}

function setupSiteContentEvents() {
  ["sc-banner-enabled", "sc-banner-text", "sc-banner-cta-label"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", updateSiteBannerPreview);
    document.getElementById(id)?.addEventListener("change", updateSiteBannerPreview);
  });

  const addFaqBtn = document.getElementById("sc-add-faq-btn");
  if (addFaqBtn) {
    addFaqBtn.onclick = () => {
      siteContentFaqs.push({ q: "", a: "" });
      renderSiteContentFaqs();
    };
  }

  const loadDefaultsBtn = document.getElementById("sc-load-default-faqs-btn");
  if (loadDefaultsBtn) {
    loadDefaultsBtn.onclick = () => {
      if (siteContentFaqs.length > 0 && !confirm("Replace the current FAQ list with the default FAQs?")) return;
      siteContentFaqs = DEFAULT_SITE_FAQS.map((f) => ({ ...f }));
      renderSiteContentFaqs();
      showToast("Default FAQs loaded — edit and click Save All Changes.", "info");
    };
  }

  const clearCacheBtn = document.getElementById("sc-clear-cache-btn");
  if (clearCacheBtn) {
    clearCacheBtn.onclick = () => {
      [
        "mp_units_catalog_v2",
        "mp_units_timestamp_v2",
        "mp_payment_settings_v2",
        "mp_payment_settings_time_v2",
      ].forEach((k) => {
        try { localStorage.removeItem(k); } catch (_) {}
      });
      try { sessionStorage.removeItem("mp_site_content_v1"); } catch (_) {}
      showToast("Local browser caches cleared! Reload the live site to see fresh data.", "success");
    };
  }

  const saveBtn = document.getElementById("sc-save-btn");
  if (saveBtn) {
    saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      const oldHtml = saveBtn.innerHTML;
      saveBtn.textContent = "Saving...";
      try {
        const cleanedFaqs = siteContentFaqs
          .map((f) => ({ q: String(f.q || "").trim(), a: String(f.a || "").trim() }))
          .filter((f) => f.q && f.a);

        const rawCtaUrl = document.getElementById("sc-banner-cta-url")?.value.trim() || "/book";
        const safeCtaUrl = (/^(https?:\/\/|\/)/i.test(rawCtaUrl)) ? rawCtaUrl : "/book";
        const nowIso = new Date().toISOString();

        const payload = {
          announcement: {
            enabled: Boolean(document.getElementById("sc-banner-enabled")?.checked),
            text: document.getElementById("sc-banner-text")?.value.trim() || "",
            ctaLabel: document.getElementById("sc-banner-cta-label")?.value.trim() || "",
            ctaUrl: safeCtaUrl,
          },
          hero: {
            badge: document.getElementById("sc-hero-badge")?.value.trim() || "",
            headline: document.getElementById("sc-hero-headline")?.value.trim() || "",
            subtitle: document.getElementById("sc-hero-subtitle")?.value.trim() || "",
          },
          contact: {
            phone: document.getElementById("sc-contact-phone")?.value.trim() || "",
            email: document.getElementById("sc-contact-email")?.value.trim() || "",
            checkinLabel: document.getElementById("sc-contact-checkin")?.value.trim() || "",
            checkoutLabel: document.getElementById("sc-contact-checkout")?.value.trim() || "",
            depositNote: document.getElementById("sc-contact-deposit")?.value.trim() || "",
          },
          faqs: cleanedFaqs,
          updatedAt: nowIso,
        };

        await setDoc(doc(db, "config", "siteContent"), payload, { merge: true });
        try { sessionStorage.removeItem("mp_site_content_v1"); } catch (_) {}

        siteContentFaqs = cleanedFaqs;
        renderSiteContentFaqs();
        const savedEl = document.getElementById("sc-last-saved");
        if (savedEl) savedEl.textContent = `Saved ${formatManilaDateTimeShort(nowIso)}`;
        showToast("Website content & FAQs saved! Public pages update within ~1–5 min.", "success");
      } catch (err) {
        console.error("Save siteContent error:", err);
        showToast("Failed to save site content: " + err.message, "error");
      } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = oldHtml;
        refreshLucideIcons();
      }
    };
  }

  renderSiteContentFaqs();
}
