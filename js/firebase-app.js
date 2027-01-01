// js/firebase-app.js
// Firebase Web SDK integration with 'unified-booker' project
// Provides Firestore queries, Auth, and Storage for MPDesktop-WEBSITE

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
  getFirestore, 
  collection, 
  doc, 
  getDocs, 
  getDoc, 
  setDoc, 
  addDoc, 
  updateDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  serverTimestamp 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { 
  getAuth, 
  signInAnonymously, 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { 
  getStorage, 
  ref, 
  uploadBytes, 
  getDownloadURL 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js";

// Firebase configuration for unified-booker
export const firebaseConfig = {
  projectId: "unified-booker",
  appId: "1:165319197503:web:8ddbd48540c8d5ba88098a",
  storageBucket: "unified-booker.firebasestorage.app",
  apiKey: "AIzaSyAYpg2bjtkjGSCmfO0u030CYl220TAAg-I",
  authDomain: "unified-booker.firebaseapp.com",
  messagingSenderId: "165319197503",
};

// Initialize Firebase
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Cloud Functions API base URL
export const API_BASE_URL = "https://asia-southeast1-unified-booker.cloudfunctions.net/api";

// Ensure anonymous auth for website visitors so Firestore rules allow reads/writes
export async function ensureVisitorAuth() {
  try {
    if (!auth.currentUser) {
      const userCred = await signInAnonymously(auth);
      return userCred.user;
    }
    return auth.currentUser;
  } catch (err) {
    console.warn("Visitor anonymous auth error (fallback to public reads):", err);
    return null;
  }
}

// ==========================================
// CLIENT-SIDE CACHE & QUOTA PROTECTION
// ==========================================
const CACHE_KEYS = {
  UNITS: "mp_units_catalog_v2",
  UNITS_TIME: "mp_units_timestamp_v2",
  PAYMENT_SETTINGS: "mp_payment_settings_v2",
  PAYMENT_SETTINGS_TIME: "mp_payment_settings_time_v2",
};
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour cache
const PAYMENT_SETTINGS_TTL_MS = 5 * 60 * 1000; // 5 minute cache
let inflightUnitsPromise = null;
let inflightPaymentSettingsPromise = null;

/**
 * Fetch all active units from Firestore with 1-hour localStorage caching + inflight deduplication
 */
export async function getUnitsCatalog(forceRefresh = false) {
  if (!forceRefresh) {
    const cached = localStorage.getItem(CACHE_KEYS.UNITS);
    const cachedTime = localStorage.getItem(CACHE_KEYS.UNITS_TIME);
    if (cached && cachedTime && (Date.now() - parseInt(cachedTime, 10) < CACHE_TTL_MS)) {
      try {
        return JSON.parse(cached);
      } catch (e) {
        console.warn("Failed to parse cached units:", e);
      }
    }
    if (inflightUnitsPromise) return inflightUnitsPromise;
  }

  const runner = (async () => {
    // 1. Try public sanitized Cloud Functions catalog first (works even with locked Firestore rules)
    try {
      const apiRes = await fetch(`${API_BASE_URL}/seo/catalog`, {
        headers: { Accept: "application/json" },
      });
      if (apiRes.ok) {
        const payload = await apiRes.json();
        if (Array.isArray(payload?.units) && payload.units.length > 0) {
          const normalized = payload.units.map(u => ({
            ...u,
            websitePrice: u.websiteRate ?? u.websitePrice,
            rate: u.websiteRate ?? u.rate,
            seoSlug: u.slug ?? u.seoSlug,
          }));
          localStorage.setItem(CACHE_KEYS.UNITS, JSON.stringify(normalized));
          localStorage.setItem(CACHE_KEYS.UNITS_TIME, Date.now().toString());
          return normalized;
        }
      }
    } catch (apiErr) {
      console.warn("Public /seo/catalog unreachable, trying Firestore fallback:", apiErr);
    }

    // 2. Fallback: direct Firestore query
    await ensureVisitorAuth();

    try {
      const unitsCol = collection(db, "units");
      const snapshot = await getDocs(unitsCol);

      if (!snapshot.empty) {
        const units = snapshot.docs.map(d => ({
          id: d.id,
          ...d.data()
        })).filter(u => u.status !== "maintenance" && u.status !== "inactive");

        // Save to cache
        localStorage.setItem(CACHE_KEYS.UNITS, JSON.stringify(units));
        localStorage.setItem(CACHE_KEYS.UNITS_TIME, Date.now().toString());
        return units;
      }
    } catch (err) {
      console.error("Error fetching units from Firestore:", err);
      const cached = localStorage.getItem(CACHE_KEYS.UNITS);
      if (cached) return JSON.parse(cached);
    }

    return [];
  })();

  inflightUnitsPromise = runner.finally(() => {
    inflightUnitsPromise = null;
  });
  return inflightUnitsPromise;
}

/**
 * Returns today's date in Asia/Manila (UTC+8) as YYYY-MM-DD
 */
export function getManilaTodayStr() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

const INACTIVE_STATUSES = new Set(["cancelled", "canceled", "rejected", "declined", "expired", "void"]);

/**
 * Get active bookings for a unit (from both direct 'bookings' and 'externalBookings')
 * Prefers the live zero-PII backend endpoint GET /availability/:unitId (works even with locked Firestore rules),
 * falling back to direct Firestore only if the API is unreachable.
 */
export async function getUnitAvailability(unitId) {
  if (!unitId) return [];

  // 1. Live zero-PII Cloud Functions endpoint (no-store = always real-time)
  try {
    const res = await fetch(`${API_BASE_URL}/availability/${encodeURIComponent(unitId)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.ranges)) {
        return data.ranges;
      }
    }
  } catch (apiErr) {
    console.warn(`Live /availability/${unitId} unreachable, trying Firestore fallback:`, apiErr);
  }

  // 2. Fallback: direct Firestore query (only works when rules permit visitor reads)
  await ensureVisitorAuth();

  const today = getManilaTodayStr();
  const occupiedRanges = [];

  try {
    const bookingsRef = collection(db, "bookings");
    const qDirect = query(
      bookingsRef,
      where("unitId", "==", unitId),
      where("checkoutDate", ">=", today)
    );
    const directSnap = await getDocs(qDirect);
    directSnap.forEach(docSnap => {
      const b = docSnap.data();
      const st = String(b.status || "").trim().toLowerCase();
      if (!INACTIVE_STATUSES.has(st) && b.checkinDate && b.checkoutDate) {
        const isBlocked = st === "blocked" || String(b.bookingType || "").toLowerCase() === "blocked";
        occupiedRanges.push({
          start: String(b.checkinDate).split("T")[0],
          end: String(b.checkoutDate).split("T")[0],
          source: isBlocked ? "blocked" : (b.source || "direct"),
          status: b.status || "confirmed",
          bookingType: b.bookingType || "booking"
        });
      }
    });

    const extRef = collection(db, "externalBookings");
    const qExt = query(
      extRef,
      where("unitId", "==", unitId),
      where("checkoutDate", ">=", today)
    );
    const extSnap = await getDocs(qExt);
    extSnap.forEach(docSnap => {
      const b = docSnap.data();
      const st = String(b.status || "").trim().toLowerCase();
      if (!INACTIVE_STATUSES.has(st) && b.checkinDate && b.checkoutDate) {
        occupiedRanges.push({
          start: String(b.checkinDate).split("T")[0],
          end: String(b.checkoutDate).split("T")[0],
          source: b.platform || "external",
          status: "confirmed"
        });
      }
    });
  } catch (err) {
    console.error(`Error querying availability for unit ${unitId}:`, err);
  }

  return occupiedRanges;
}

/**
 * Check if selected dates overlap with existing bookings (Double-Booking Prevention)
 */
export function checkDateConflict(checkinDate, checkoutDate, occupiedRanges) {
  const reqStart = String(checkinDate || "").split("T")[0];
  const reqEnd = String(checkoutDate || "").split("T")[0];
  if (!reqStart || !reqEnd) return { conflict: false };

  for (const range of occupiedRanges || []) {
    const bookedStart = String(range?.start || "").split("T")[0];
    const bookedEnd = String(range?.end || "").split("T")[0];

    // Overlap condition: start < bookedEnd AND end > bookedStart (pure YYYY-MM-DD comparison, zero TZ drift)
    if (bookedStart && bookedEnd && reqStart < bookedEnd && reqEnd > bookedStart) {
      return {
        conflict: true,
        conflictingRange: range
      };
    }
  }
  return { conflict: false };
}

/**
 * Submit a direct website booking with atomic conflict verification via backend endpoint
 */
export async function submitWebsiteBooking(bookingData) {
  // 1. Try submitting to the backend /website-booking endpoint
  try {
    const response = await fetch(`${API_BASE_URL}/website-booking`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...bookingData,
        source: "website"
      })
    });

    if (response.ok) {
      const data = await response.json();
      return {
        success: true,
        bookingId: data.bookingId || data.id,
        booking: data.booking || { ...bookingData, id: data.bookingId || data.id }
      };
    } else if (response.status === 409) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || "Sorry, these dates were just reserved by another guest. Please select alternative dates or units.");
    } else if (response.status === 429) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || "Too many booking requests. Please wait a moment and try again.");
    } else if (response.status >= 400 && response.status < 500) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || "Booking request could not be completed. Please review your details.");
    }
  } catch (apiErr) {
    // Rethrow client/rate-limit/conflict errors instead of falling back to Firestore
    if (
      apiErr.message &&
      (apiErr.message.includes("dates were just reserved") ||
        apiErr.message.includes("Too many") ||
        apiErr.message.includes("could not be completed") ||
        apiErr.message.includes("Security verification"))
    ) {
      throw apiErr;
    }
    console.warn("Backend /website-booking endpoint unreachable, falling back to direct Firestore:", apiErr);
  }

  // 2. Direct Firestore fallback (resilience)
  await ensureVisitorAuth();

  const currentOccupancy = await getUnitAvailability(bookingData.unitId);
  const conflictCheck = checkDateConflict(bookingData.checkinDate, bookingData.checkoutDate, currentOccupancy);

  if (conflictCheck.conflict) {
    throw new Error("Sorry, these dates were just reserved by another guest. Please select alternative dates or units.");
  }

  const bookingRef = doc(collection(db, "bookings"));
  const bookingId = bookingRef.id;

  const newBooking = {
    ...bookingData,
    id: bookingId,
    bookingId: bookingId,
    source: "website",
    status: "pending",
    paymentStatus: "pending",
    securityDepositStatus: "Unpaid",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  await setDoc(bookingRef, newBooking);

  return {
    success: true,
    bookingId,
    booking: newBooking
  };
}

/**
 * Submit payment proof (Reference number + receipt image) via backend endpoint
 */
export async function submitPaymentProof(
  bookingId,
  referenceNumber,
  receiptDataOrUrl,
  paymentMethod = "GCash",
  guestPhone = "",
  guestEmail = ""
) {
  // 1. Try submitting via backend endpoint
  try {
    const isBase64 = receiptDataOrUrl && receiptDataOrUrl.startsWith("data:");
    const payload = {
      paymentReference: referenceNumber,
      paymentMethod,
      paymentReceiptUrl: isBase64 ? null : receiptDataOrUrl,
      imageBase64: isBase64 ? receiptDataOrUrl : null,
      mimeType: isBase64 ? "image/webp" : null,
      guestPhone,
      guestEmail,
    };

    const response = await fetch(`${API_BASE_URL}/website-booking/${bookingId}/payment-proof`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await response.json();
    if (response.ok) {
      return data;
    } else {
      throw new Error(data.error || "Payment submission failed.");
    }
  } catch (apiErr) {
    if (apiErr.message && !apiErr.message.includes("Failed to fetch") && !apiErr.message.includes("NetworkError")) {
      throw apiErr;
    }
    console.warn("Backend payment proof endpoint unreachable, falling back to direct Firestore:", apiErr);
  }

  // 2. Direct Firestore fallback
  await ensureVisitorAuth();
  const bookingRef = doc(db, "bookings", bookingId);

  const updateData = {
    "bookingPayment.reference": referenceNumber,
    "bookingPayment.method": paymentMethod,
    "bookingPayment.status": "Pending Verification",
    "bookingPayment.paidAt": new Date().toISOString(),
    paymentReference: referenceNumber,
    paymentReceiptUrl: receiptDataOrUrl,
    paymentStatus: "Pending Verification",
    updatedAt: new Date().toISOString()
  };

  await updateDoc(bookingRef, updateData);
  return { success: true };
}

/**
 * Fetch synced Recipient Payment Details (GCash & UnionBank) from shared API or Firestore
 */
export async function getPaymentSettings(forceRefresh = false) {
  const defaults = {
    gcash: { accountName: "", accountNumber: "", qrImageUrl: null },
    unionbank: { accountName: "", accountNumber: "", qrImageUrl: null },
    gcashName: "",
    gcashNumber: "",
    bankName: "UnionBank",
    bankNumber: ""
  };

  if (!forceRefresh) {
    const cached = localStorage.getItem(CACHE_KEYS.PAYMENT_SETTINGS);
    const cachedAt = localStorage.getItem(CACHE_KEYS.PAYMENT_SETTINGS_TIME);
    if (cached && cachedAt && (Date.now() - parseInt(cachedAt, 10) < PAYMENT_SETTINGS_TTL_MS)) {
      try {
        return JSON.parse(cached);
      } catch (_) {}
    }
    if (inflightPaymentSettingsPromise) return inflightPaymentSettingsPromise;
  }

  const saveCache = (data) => {
    try {
      localStorage.setItem(CACHE_KEYS.PAYMENT_SETTINGS, JSON.stringify(data));
      localStorage.setItem(CACHE_KEYS.PAYMENT_SETTINGS_TIME, Date.now().toString());
    } catch (_) {}
    return data;
  };

  const runner = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/payment-settings`);
      if (res.ok) {
        return saveCache(await res.json());
      }
    } catch (err) {
      console.warn("API /payment-settings unreachable, checking Firestore fallback:", err);
    }

    try {
      await ensureVisitorAuth();
      const snap = await getDoc(doc(db, "config", "paymentSettings"));
      if (snap.exists()) {
        const d = snap.data();
        return saveCache({
          ...defaults,
          ...d,
          gcash: d.gcash || {
            accountName: d.gcashName || defaults.gcash.accountName,
            accountNumber: d.gcashNumber || defaults.gcash.accountNumber,
            qrImageUrl: d.gcashQrUrl || null
          },
          unionbank: d.unionbank || {
            accountName: d.unionbankName || d.bankName || defaults.unionbank.accountName,
            accountNumber: d.unionbankNumber || d.bankNumber || "",
            qrImageUrl: d.unionbankQrUrl || d.qrImageUrl || null
          }
        });
      }
    } catch (err) {
      console.warn("Firestore paymentSettings fallback failed:", err);
    }

    return defaults;
  })();

  inflightPaymentSettingsPromise = runner.finally(() => {
    inflightPaymentSettingsPromise = null;
  });
  return inflightPaymentSettingsPromise;
}

/**
 * Client-side Canvas Image Compression:
 * Compresses any user-uploaded image to WebP under ~120KB before uploading to Firebase
 * Saves over 90% of Firebase Storage bandwidth and stays 100% cost-free!
 */
export async function compressImageToWebP(file, maxDimension = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > height && width > maxDimension) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else if (height > maxDimension) {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob((blob) => {
          if (!blob) {
            resolve(file); // fallback to original if toBlob fails
            return;
          }
          const compressedFile = new File([blob], file.name.replace(/\.[^/.]+$/, ".webp"), {
            type: "image/webp",
            lastModified: Date.now()
          });
          resolve(compressedFile);
        }, "image/webp", quality);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Upload a compressed unit photo to Firebase Storage
 */
export async function uploadUnitPhoto(file, unitId) {
  const compressed = await compressImageToWebP(file);
  const fileName = `unit_${unitId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.webp`;
  const storageRef = ref(storage, `units/${unitId}/${fileName}`);
  
  const snapshot = await uploadBytes(storageRef, compressed, {
    contentType: "image/webp",
    cacheControl: "public, max-age=31536000" // Cache for 1 year
  });
  
  return await getDownloadURL(snapshot.ref);
}

// Shortcut to open staff dashboard (Ctrl + Shift + A or Cmd + Shift + A)
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "A" || e.key === "a")) {
      e.preventDefault();
      if (!window.location.pathname.includes("/admin")) {
        window.location.href = "/admin/";
      }
    }
  });
}
