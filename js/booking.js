// js/booking.js
// Live Availability Calendar, Double-Booking Prevention, and Option A Payment Flow

import { 
  getUnitsCatalog, 
  getUnitAvailability, 
  getManilaTodayStr,
  checkDateConflict, 
  submitWebsiteBooking, 
  submitPaymentProof,
  getPaymentSettings,
  compressImageToWebP
} from "./firebase-app.js";
import {
  getWebsiteNightlyRate,
  calculateWebsiteBookingPricing,
  normalizeAdditionalGuests,
  syncAdultsForNamedGuests,
} from "./website-pricing.js";

let selectedUnit = null;
let occupiedDates = []; // [{start, end, source}]
let checkInDate = null;
let checkOutDate = null;
let selectedDates = [];
let selectedPaymentMethod = "GCash";
let paymentSettingsCache = null;
let additionalGuests = []; // [{ firstName, lastName }]

let calendarMonth = new Date().getMonth();
let calendarYear = new Date().getFullYear();

const monthNames = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => initBookingSection());
} else {
  initBookingSection();
}

// Listen for external unit selections (e.g. from units list or AI chat)
window.addEventListener("mp:unitSelected", async (e) => {
  const detail = e.detail || {};
  const unitId = detail.unitId;
  if (!unitId) return;

  const units = await getUnitsCatalog();
  const found = units.find(u => u.id === unitId);
  if (!found) return;

  const unitSelect = document.getElementById("booking-unit-select");
  if (unitSelect) unitSelect.value = found.id;

  const adultsInput = document.getElementById("booking-adults");
  const childrenInput = document.getElementById("booking-children");
  if (detail.adults && adultsInput) {
    adultsInput.value = String(Math.max(1, parseInt(detail.adults, 10) || 2));
  }
  if (detail.children !== undefined && childrenInput) {
    childrenInput.value = String(Math.max(0, parseInt(detail.children, 10) || 0));
  }

  await onUnitChanged(found);

  if (detail.checkinDate && detail.checkoutDate && detail.checkoutDate > detail.checkinDate) {
    const conflict = checkDateConflict(detail.checkinDate, detail.checkoutDate, occupiedDates);
    if (!conflict.conflict) {
      checkInDate = detail.checkinDate;
      checkOutDate = detail.checkoutDate;
      selectedDates = [];
      let cur = new Date(`${checkInDate}T00:00:00Z`);
      const end = new Date(`${checkOutDate}T00:00:00Z`);
      while (cur <= end) {
        selectedDates.push(cur.toISOString().split("T")[0]);
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      const ciParts = checkInDate.split("-");
      if (ciParts.length === 3) {
        calendarYear = parseInt(ciParts[0], 10);
        calendarMonth = parseInt(ciParts[1], 10) - 1;
      }
      renderCalendar();
      updatePriceBreakdown();
    }
  }

  const bookingSection = document.getElementById("booking");
  if (bookingSection && detail.scroll !== false) {
    bookingSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});

function notifyToast(msg, type = "info") {
  if (typeof window.mpToast === "function") window.mpToast(msg, type);
}

function showInlineError(boxId, textId, message, focusEl = null) {
  const box = document.getElementById(boxId);
  const txt = document.getElementById(textId);
  if (txt) txt.textContent = message;
  if (box) {
    box.classList.remove("hidden");
    box.scrollIntoView({ behavior: "smooth", block: "center" });
    box.focus?.();
  }
  if (focusEl && typeof focusEl.focus === "function") {
    setTimeout(() => focusEl.focus(), 120);
  }
}

function clearInlineError(boxId) {
  document.getElementById(boxId)?.classList.add("hidden");
}

function updateBookingStepper(activeStep) {
  document.querySelectorAll("#booking-stepper [data-step]").forEach((li) => {
    const step = parseInt(li.getAttribute("data-step") || "1", 10);
    const num = li.querySelector("span:first-child");
    if (step === activeStep) {
      li.className = "flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-full bg-prime-blue text-white font-bold shadow-card";
      if (num) num.className = "w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[11px] shrink-0";
    } else if (step < activeStep) {
      li.className = "flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold";
      if (num) num.className = "w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[11px] shrink-0";
    } else {
      li.className = "flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-full bg-white border border-brand-border text-brand-ink-secondary font-semibold";
      if (num) num.className = "w-5 h-5 rounded-full bg-mist flex items-center justify-center text-[11px] shrink-0";
    }
  });
}

function renderSelectedUnitPreview(unit) {
  const wrap = document.getElementById("selected-unit-preview");
  const thumb = document.getElementById("selected-unit-thumb");
  const title = document.getElementById("selected-unit-preview-title");
  const meta = document.getElementById("selected-unit-preview-meta");
  if (!wrap || !unit) return;
  const rawImg = unit.coverImage || (unit.images && unit.images[0]) || "/images/living_room.webp";
  const src = /^(https?:|data:|\/)/i.test(rawImg) ? rawImg : `/${rawImg}`;
  if (thumb) {
    thumb.src = src;
    thumb.alt = unit.name || "Selected unit";
  }
  if (title) title.textContent = unit.name || "Shore Residences Suite";
  if (meta) meta.textContent = `${unit.tower || "Shore Residences"} • Max ${unit.maxOccupancy || 4} guests • ₱${getWebsiteNightlyRate(unit).toLocaleString()}/night`;
  wrap.classList.remove("hidden");
}

function applyPreselectedDates(checkin, checkout) {
  checkInDate = checkin;
  checkOutDate = checkout;
  selectedDates = [];
  let cur = new Date(`${checkInDate}T00:00:00Z`);
  const end = new Date(`${checkOutDate}T00:00:00Z`);
  while (cur <= end) {
    selectedDates.push(cur.toISOString().split("T")[0]);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  const ciParts = checkInDate.split("-");
  calendarYear = parseInt(ciParts[0], 10);
  calendarMonth = parseInt(ciParts[1], 10) - 1;
  renderCalendar();
  updatePriceBreakdown();
}

export async function initBookingSection() {
  const units = await getUnitsCatalog();
  const unitSelect = document.getElementById("booking-unit-select");
  if (!unitSelect) return;

  // Parse URL query parameters BEFORE defaulting to units[0] to avoid double Firestore availability fetch
  const params = new URLSearchParams(window.location.search);
  const paramUnit = params.get("unit");
  const paramCheckin = params.get("checkin");
  const paramCheckout = params.get("checkout");
  const paramAdults = params.get("adults");
  const paramChildren = params.get("children");
  const paramEvent = params.get("event");

  if (paramAdults) {
    const adultsInput = document.getElementById("booking-adults");
    if (adultsInput) adultsInput.value = String(Math.max(1, parseInt(paramAdults, 10) || 2));
  }
  if (paramChildren !== null && paramChildren !== "") {
    const childrenInput = document.getElementById("booking-children");
    if (childrenInput) childrenInput.value = String(Math.max(0, parseInt(paramChildren, 10) || 0));
  }
  if (paramEvent) {
    const banner = document.getElementById("event-banner");
    const bannerText = document.getElementById("event-banner-text");
    if (banner && bannerText) {
      const prettyEvent = paramEvent.replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
      bannerText.textContent = `Event dates pre-filled: ${prettyEvent}`;
      banner.classList.remove("hidden");
    }
  }

  // Initialize with matched URL unit, smart availability search, or first unit
  if (units.length > 0) {
    const slugify = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
    const hasDateQuery = isIsoDate(paramCheckin) && isIsoDate(paramCheckout) && paramCheckout > paramCheckin;

    // Restore Step 2 payment screen if guest accidentally refreshed mid-payment
    try {
      const savedRaw = sessionStorage.getItem("mp_active_booking_v1");
      if (savedRaw && !paramUnit && !hasDateQuery) {
        const saved = JSON.parse(savedRaw);
        if (saved && saved.bookingId && saved.booking) {
          showPaymentStep(saved.bookingId, saved.booking);
          notifyToast("Resumed your pending reservation.", "info");
        }
      }
    } catch (_) {}

    const matchedUnit = paramUnit
      ? units.find(u => u.id === paramUnit || u.seoSlug === paramUnit || slugify(u.name) === slugify(paramUnit))
      : null;

    let initialUnit = matchedUnit || units[0];
    let preloadedRanges = null;

    // Smart multi-unit availability check when coming from Home quick search (?checkin=&checkout= without ?unit=)
    if (hasDateQuery && !matchedUnit) {
      showCalendarLoading(true);
      const checks = await Promise.all(
        units.map(async (u) => {
          const ranges = await getUnitAvailability(u.id);
          const conflict = checkDateConflict(paramCheckin, paramCheckout, ranges);
          return { unit: u, ranges, available: !conflict.conflict };
        })
      );
      showCalendarLoading(false);

      const availableList = checks.filter(c => c.available);
      const strip = document.getElementById("availability-strip");

      if (availableList.length > 0) {
        initialUnit = availableList[0].unit;
        preloadedRanges = availableList[0].ranges;
        if (strip) {
          strip.classList.remove("hidden");
          strip.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <strong class="text-midnight-navy">
                <i class="fas fa-check-circle text-emerald-600 mr-1" aria-hidden="true"></i>
                ${availableList.length} of ${units.length} unit${units.length > 1 ? "s" : ""} available for ${paramCheckin} → ${paramCheckout}
              </strong>
              <span class="text-brand-ink-secondary">Tap a unit to switch:</span>
            </div>
            <div class="flex flex-wrap gap-2">
              ${availableList.map(({ unit: u }) => `
                <button type="button" data-avail-unit="${u.id}" class="avail-pill px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${u.id === initialUnit.id ? "bg-prime-blue text-white border-prime-blue" : "bg-morning-blue text-harbor-blue border-brand-border hover:bg-prime-blue hover:text-white"}">
                  ${u.name} · ₱${getWebsiteNightlyRate(u).toLocaleString()}
                </button>
              `).join("")}
            </div>
          `;
          strip.querySelectorAll(".avail-pill").forEach((pill) => {
            pill.addEventListener("click", async () => {
              const uid = pill.getAttribute("data-avail-unit");
              const found = units.find(x => x.id === uid);
              if (!found) return;
              unitSelect.value = found.id;
              strip.querySelectorAll(".avail-pill").forEach(p => {
                const active = p === pill;
                p.className = active
                  ? "avail-pill px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer bg-prime-blue text-white border-prime-blue"
                  : "avail-pill px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer bg-morning-blue text-harbor-blue border-brand-border hover:bg-prime-blue hover:text-white";
              });
              await onUnitChanged(found);
              const newConflict = checkDateConflict(paramCheckin, paramCheckout, occupiedDates);
              if (!newConflict.conflict) applyPreselectedDates(paramCheckin, paramCheckout);
            });
          });
        }
      } else {
        showInlineError(
          "booking-error-summary",
          "booking-error-text",
          `All units appear booked for ${paramCheckin} to ${paramCheckout}. Please pick alternative dates below or message our team via Chat.`
        );
      }
    }

    unitSelect.innerHTML = units.map(u => `
      <option value="${u.id}" ${u.id === initialUnit.id ? "selected" : ""}>
        ${u.name} — ₱${getWebsiteNightlyRate(u).toLocaleString()}/night
      </option>
    `).join("");

    await onUnitChanged(initialUnit, preloadedRanges);

    // Apply pre-filled dates from query string if valid and conflict-free
    if (hasDateQuery) {
      const conflict = checkDateConflict(paramCheckin, paramCheckout, occupiedDates);
      if (!conflict.conflict) {
        applyPreselectedDates(paramCheckin, paramCheckout);
      } else if (matchedUnit) {
        showInlineError(
          "booking-error-summary",
          "booking-error-text",
          `${initialUnit.name} is already booked for ${paramCheckin} to ${paramCheckout}. Please choose different dates or switch units.`
        );
      }
    }

    // Wire Copy Booking Ref button
    const copyRefBtn = document.getElementById("copy-booking-ref-btn");
    if (copyRefBtn) {
      copyRefBtn.addEventListener("click", async () => {
        const refVal = document.getElementById("payment-booking-ref")?.textContent?.trim();
        if (!refVal) return;
        try {
          await navigator.clipboard.writeText(refVal);
          notifyToast(`Booking reference copied: ${refVal}`, "success");
        } catch {
          notifyToast("Could not copy automatically — please copy the ref manually.", "error");
        }
      });
    }
  } else {
    const unitNameEl = document.getElementById("cal-selected-unit-name");
    const unitRateEl = document.getElementById("cal-selected-unit-rate");
    if (unitNameEl) unitNameEl.textContent = "No units available";
    if (unitRateEl) unitRateEl.textContent = "—";
  }

  unitSelect.addEventListener("change", () => {
    const unitId = unitSelect.value;
    const found = units.find(u => u.id === unitId);
    if (found) onUnitChanged(found);
  });

  // Calendar month buttons
  const prevBtn = document.getElementById("cal-prev-month");
  const nextBtn = document.getElementById("cal-next-month");
  const refreshBtn = document.getElementById("cal-refresh-btn");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      if (!selectedUnit) return;
      const icon = document.getElementById("cal-refresh-icon");
      refreshBtn.disabled = true;
      icon?.classList.add("fa-spin");
      try {
        occupiedDates = await getUnitAvailability(selectedUnit.id);
        // Clear selection if a chosen date became booked during refresh
        if (checkInDate && checkOutDate) {
          const conflict = checkDateConflict(checkInDate, checkOutDate, occupiedDates);
          if (conflict.conflict) {
            checkInDate = null;
            checkOutDate = null;
            selectedDates = [];
            showInlineError(
              "booking-error-summary",
              "booking-error-text",
              "One or more of your selected dates were just booked. Please pick new available dates."
            );
          }
        }
        renderCalendar();
        updatePriceBreakdown();
        updateCalLastSyncedLabel();
        notifyToast("Live availability refreshed!", "success");
      } catch (err) {
        notifyToast("Could not refresh availability right now.", "error");
      } finally {
        refreshBtn.disabled = false;
        icon?.classList.remove("fa-spin");
      }
    });
  }
  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      calendarMonth--;
      if (calendarMonth < 0) {
        calendarMonth = 11;
        calendarYear--;
      }
      renderCalendar();
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      calendarMonth++;
      if (calendarMonth > 11) {
        calendarMonth = 0;
        calendarYear++;
      }
      renderCalendar();
    });
  }

  // Adult / Children count change updates pricing
  const adultsInput = document.getElementById("booking-adults");
  const childrenInput = document.getElementById("booking-children");
  if (adultsInput) adultsInput.addEventListener("input", updatePriceBreakdown);
  if (childrenInput) {
    childrenInput.addEventListener("input", () => {
      syncNamedGuestsPax(false);
    });
  }

  // Additional Guests ("+ Add Guest")
  const addGuestBtn = document.getElementById("add-guest-btn");
  if (addGuestBtn) {
    addGuestBtn.addEventListener("click", () => {
      additionalGuests.push({ firstName: "", lastName: "" });
      renderAdditionalGuestsRows();
      syncNamedGuestsPax(false);
    });
  }
  renderAdditionalGuestsRows();
  syncNamedGuestsPax(false);

  // Booking Form Submission
  const bookingForm = document.getElementById("direct-booking-form");
  if (bookingForm) {
    bookingForm.addEventListener("submit", handleBookingSubmission);
  }

  // Payment Proof Form Submission
  const paymentProofForm = document.getElementById("payment-proof-form");
  if (paymentProofForm) {
    paymentProofForm.addEventListener("submit", handlePaymentProofSubmission);
  }

  // Load synced recipient payment details (dynamic payment modes)
  paymentSettingsCache = await getPaymentSettings();
  renderRecipientPaymentChannel();

  const copyBtn = document.getElementById("copy-account-number-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const numEl = document.getElementById("display-gcash-number");
      const val = numEl?.textContent?.trim();
      if (!val || val === "Not set") return;
      try {
        await navigator.clipboard.writeText(val);
        const oldText = copyBtn.textContent;
        copyBtn.textContent = "Copied!";
        setTimeout(() => { copyBtn.textContent = oldText; }, 1500);
      } catch (_) {}
    });
  }

  const receiptInput = document.getElementById("payment-receipt-file");
  if (receiptInput) {
    receiptInput.addEventListener("change", () => {
      const box = document.getElementById("payment-receipt-preview-box");
      const img = document.getElementById("payment-receipt-preview-img");
      const f = receiptInput.files?.[0];
      if (f && box && img) {
        img.src = URL.createObjectURL(f);
        box.classList.remove("hidden");
      } else if (box) {
        box.classList.add("hidden");
      }
    });
  }
}

function getEnabledWebsitePaymentMethods(settings) {
  const s = settings || {};
  if (Array.isArray(s.methods) && s.methods.length > 0) {
    const enabled = s.methods.filter((m) => m && m.enabled !== false);
    if (enabled.length > 0) return enabled;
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

function renderRecipientPaymentChannel() {
  const methods = getEnabledWebsitePaymentMethods(paymentSettingsCache);
  const currentNorm = String(selectedPaymentMethod || "").trim().toLowerCase();
  let activeChannel = methods.find(
    (m) =>
      m.label.toLowerCase() === currentNorm ||
      m.id.toLowerCase() === currentNorm ||
      (currentNorm && (currentNorm.includes(m.id.toLowerCase()) || m.label.toLowerCase().includes(currentNorm)))
  );
  if (!activeChannel) {
    activeChannel = methods[0];
    if (activeChannel) selectedPaymentMethod = activeChannel.label;
  }

  const tabsContainer = document.getElementById("mop-tabs-container");
  if (tabsContainer) {
    tabsContainer.innerHTML = "";
    methods.forEach((m) => {
      const isSelected = activeChannel && activeChannel.id === m.id;
      const isGcash = m.label.toLowerCase().includes("gcash");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = isSelected
        ? isGcash
          ? "px-4 py-2.5 rounded-xl border-2 border-blue-500 bg-blue-50 text-blue-800 font-bold text-xs flex items-center justify-center gap-2 transition-all"
          : "px-4 py-2.5 rounded-xl border-2 border-amber-500 bg-amber-50 text-amber-900 font-bold text-xs flex items-center justify-center gap-2 transition-all"
        : "px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 font-bold text-xs flex items-center justify-center gap-2 transition-all";
      const iconEl = document.createElement("i");
      iconEl.className = isGcash ? "fas fa-mobile-alt" : "fas fa-university";
      const labelEl = document.createElement("span");
      labelEl.textContent = m.label;
      btn.appendChild(iconEl);
      btn.appendChild(labelEl);
      btn.addEventListener("click", () => {
        selectedPaymentMethod = m.label;
        renderRecipientPaymentChannel();
      });
      tabsContainer.appendChild(btn);
    });
  }

  const label = activeChannel?.label || "GCash";
  const mopLabel = document.getElementById("display-mop-label");
  const numLabel = document.getElementById("display-number-label");
  const nameEl = document.getElementById("display-gcash-name");
  const numEl = document.getElementById("display-gcash-number");
  const qrImg = document.getElementById("display-payment-qr-img");
  const qrCap = document.getElementById("display-qr-caption");

  if (mopLabel) mopLabel.textContent = `${label} Account Name:`;
  if (numLabel) numLabel.textContent = `${label} Account / Number:`;
  if (nameEl) nameEl.textContent = activeChannel?.accountName || "Not set";
  if (numEl) numEl.textContent = activeChannel?.accountNumber || "Not set";
  if (qrCap) qrCap.textContent = `Scan ${label} QR Code`;
  if (qrImg) {
    qrImg.src = activeChannel?.qrImageUrl || "/brand/app-icon-512px.png";
  }
}

function updateCalLastSyncedLabel() {
  const el = document.getElementById("cal-last-synced");
  if (!el) return;
  try {
    const t = new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date());
    el.textContent = `Updated ${t} PHT`;
  } catch {
    el.textContent = "Live dates loaded";
  }
}

async function onUnitChanged(unit, preloadedRanges = null) {
  selectedUnit = unit;
  checkInDate = null;
  checkOutDate = null;
  selectedDates = [];

  const unitNameEl = document.getElementById("cal-selected-unit-name");
  const unitRateEl = document.getElementById("cal-selected-unit-rate");
  if (unitNameEl) unitNameEl.textContent = unit.name;
  if (unitRateEl) unitRateEl.textContent = `₱${getWebsiteNightlyRate(unit).toLocaleString()} / night`;
  renderSelectedUnitPreview(unit);

  if (Array.isArray(preloadedRanges)) {
    occupiedDates = preloadedRanges;
  } else {
    showCalendarLoading(true);
    occupiedDates = await getUnitAvailability(unit.id);
    showCalendarLoading(false);
  }

  updateCalLastSyncedLabel();
  renderCalendar();
  updatePriceBreakdown();
}

function showCalendarLoading(isLoading) {
  const loadingOverlay = document.getElementById("cal-loading-overlay");
  if (loadingOverlay) {
    loadingOverlay.style.display = isLoading ? "flex" : "none";
  }
}

export function renderCalendar() {
  const monthTitle = document.getElementById("cal-month-title");
  const daysContainer = document.getElementById("cal-days-grid");
  if (!monthTitle || !daysContainer) return;

  monthTitle.textContent = `${monthNames[calendarMonth]} ${calendarYear}`;
  daysContainer.innerHTML = "";

  const firstDayIndex = new Date(calendarYear, calendarMonth, 1).getDay();
  const totalDaysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const todayStr = getManilaTodayStr();

  // Empty slots before 1st of the month
  for (let i = 0; i < firstDayIndex; i++) {
    const emptyCell = document.createElement("div");
    emptyCell.className = "h-11 sm:h-12";
    daysContainer.appendChild(emptyCell);
  }

  // Days in month
  for (let day = 1; day <= totalDaysInMonth; day++) {
    const dateStr = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dayBtn = document.createElement("button");
    dayBtn.type = "button";
    dayBtn.textContent = day;
    dayBtn.setAttribute("data-date", dateStr);

    const isPast = dateStr < todayStr;
    const matchedRange = getMatchedOccupiedRange(dateStr);
    const isBooked = Boolean(matchedRange);
    const isBlockedRange =
      matchedRange?.source === "blocked" ||
      matchedRange?.status === "blocked" ||
      matchedRange?.bookingType === "blocked";
    const isSelected = selectedDates.includes(dateStr);
    const isCheckIn = dateStr === checkInDate;
    const isCheckOut = dateStr === checkOutDate;

    let baseClass = "h-11 sm:h-12 w-full rounded-xl text-sm font-semibold transition-all duration-200 flex flex-col items-center justify-center relative ";

    if (isPast) {
      dayBtn.className = baseClass + "text-gray-300 bg-gray-50 cursor-not-allowed";
      dayBtn.disabled = true;
    } else if (isBlockedRange) {
      dayBtn.className = baseClass + "text-slate-500 bg-slate-100 border border-dashed border-slate-300 cursor-not-allowed";
      dayBtn.disabled = true;
      dayBtn.title = "Dates unavailable";
      dayBtn.innerHTML = `<span>${day}</span><span class="text-[9px] text-slate-600 font-bold uppercase tracking-tighter">Unavail</span>`;
    } else if (isBooked) {
      dayBtn.className = baseClass + "text-red-400 bg-red-50/70 border border-red-100 cursor-not-allowed";
      dayBtn.disabled = true;
      dayBtn.title = "Already booked / unavailable";
      dayBtn.innerHTML = `<span>${day}</span><span class="text-[9px] text-red-500 font-bold uppercase tracking-tighter">Booked</span>`;
    } else if (isCheckIn || isCheckOut) {
      dayBtn.className = baseClass + "bg-midnight-navy text-white shadow-md scale-105 z-10 font-bold";
      dayBtn.innerHTML = `<span>${day}</span><span class="text-[9px] text-morning-blue font-semibold">${isCheckIn ? "IN" : "OUT"}</span>`;
    } else if (isSelected) {
      dayBtn.className = baseClass + "bg-morning-blue text-harbor-blue font-bold border border-prime-blue/40";
    } else {
      dayBtn.className = baseClass + "text-midnight-navy bg-white hover:bg-morning-blue/60 border border-gray-100 shadow-sm";
      dayBtn.addEventListener("click", () => handleDateClick(dateStr));
    }

    daysContainer.appendChild(dayBtn);
  }
}

function getMatchedOccupiedRange(dateStr) {
  const clean = String(dateStr || "").split("T")[0];
  return occupiedDates.find(range => {
    const start = String(range.start || "").split("T")[0];
    const end = String(range.end || "").split("T")[0];
    // Guest leaves on end date morning, so start <= current < end is blocked (pure YYYY-MM-DD comparison, zero TZ bugs)
    return start && end && clean >= start && clean < end;
  }) || null;
}

function isDateBooked(dateStr) {
  return Boolean(getMatchedOccupiedRange(dateStr));
}

function handleDateClick(dateStr) {
  if (!checkInDate) {
    // Pick check-in
    checkInDate = dateStr;
    checkOutDate = null;
    selectedDates = [dateStr];
  } else if (!checkOutDate && dateStr > checkInDate) {
    // Check if any date in between is already booked
    const conflict = checkDateConflict(checkInDate, dateStr, occupiedDates);
    if (conflict.conflict) {
      showInlineError(
        "booking-error-summary",
        "booking-error-text",
        "Selected range includes dates that are already booked. Please choose an earlier checkout date."
      );
      return;
    }
    clearInlineError("booking-error-summary");

    checkOutDate = dateStr;

    // Fill all dates between checkIn and checkOut using pure UTC math (prevents DST/TZ off-by-one bugs)
    selectedDates = [];
    let cur = new Date(`${checkInDate}T00:00:00Z`);
    const end = new Date(`${checkOutDate}T00:00:00Z`);
    while (cur <= end) {
      selectedDates.push(cur.toISOString().split("T")[0]);
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  } else {
    // Reset selection to clicked date
    checkInDate = dateStr;
    checkOutDate = null;
    selectedDates = [dateStr];
  }

  renderCalendar();
  updatePriceBreakdown();
}

function updatePriceBreakdown() {
  const summaryBox = document.getElementById("booking-summary-box");
  const checkinDisplay = document.getElementById("summary-checkin");
  const checkoutDisplay = document.getElementById("summary-checkout");
  const nightsDisplay = document.getElementById("summary-nights");
  const baseRateDisplay = document.getElementById("summary-base-rate");
  const extraGuestDisplay = document.getElementById("summary-extra-guests");
  const totalAmountDisplay = document.getElementById("summary-total-amount");

  if (!selectedUnit || !checkInDate || !checkOutDate) {
    if (summaryBox) summaryBox.classList.add("hidden");
    return;
  }

  const checkin = new Date(checkInDate);
  const checkout = new Date(checkOutDate);

  const adults = parseInt(document.getElementById("booking-adults")?.value || "2", 10);
  const children = parseInt(document.getElementById("booking-children")?.value || "0", 10);

  const pricing = calculateWebsiteBookingPricing({
    unit: selectedUnit,
    checkinDate: checkInDate,
    checkoutDate: checkOutDate,
    adults,
    children,
  });

  if (summaryBox) summaryBox.classList.remove("hidden");
  if (checkinDisplay) checkinDisplay.textContent = formatDateNice(checkin);
  if (checkoutDisplay) checkoutDisplay.textContent = formatDateNice(checkout);
  if (nightsDisplay) nightsDisplay.textContent = `${pricing.nights} night${pricing.nights > 1 ? "s" : ""}`;
  if (baseRateDisplay) baseRateDisplay.textContent = `₱${(pricing.websiteNightlyRate * pricing.nights).toLocaleString()}`;
  if (extraGuestDisplay) {
    extraGuestDisplay.textContent = pricing.extraPax > 0
      ? `+₱${pricing.extraGuestTotal.toLocaleString()} (${pricing.extraPax} extra)`
      : "₱0";
  }
  if (totalAmountDisplay) totalAmountDisplay.textContent = `₱${pricing.totalAmount.toLocaleString()}`;
}

function formatDateNice(dateObj) {
  return dateObj.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

/**
 * Handle direct booking form submission
 */
async function handleBookingSubmission(e) {
  e.preventDefault();
  clearInlineError("booking-error-summary");

  if (!selectedUnit) {
    showInlineError("booking-error-summary", "booking-error-text", "Please select a condo unit to book.", document.getElementById("booking-unit-select"));
    return;
  }
  if (!checkInDate || !checkOutDate) {
    showInlineError("booking-error-summary", "booking-error-text", "Please select both check-in and check-out dates on the calendar.");
    return;
  }
  const firstNameEl = document.getElementById("booking-first-name");
  const lastNameEl = document.getElementById("booking-last-name");
  const emailEl = document.getElementById("booking-email");
  const phoneEl = document.getElementById("booking-phone");
  if (!firstNameEl?.value.trim()) {
    showInlineError("booking-error-summary", "booking-error-text", "Please enter your first name.", firstNameEl);
    return;
  }
  if (!lastNameEl?.value.trim()) {
    showInlineError("booking-error-summary", "booking-error-text", "Please enter your last name.", lastNameEl);
    return;
  }
  if (!emailEl?.value.trim() || !emailEl.checkValidity()) {
    showInlineError("booking-error-summary", "booking-error-text", "Please enter a valid email address.", emailEl);
    return;
  }
  if (!phoneEl?.value.trim()) {
    showInlineError("booking-error-summary", "booking-error-text", "Please enter your mobile / GCash number.", phoneEl);
    return;
  }

  const submitBtn = document.getElementById("submit-booking-btn");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fas fa-spinner fa-spin mr-2"></i> Holding your dates...`;
  }

  try {
    const firstName = document.getElementById("booking-first-name").value.trim();
    const lastName = document.getElementById("booking-last-name").value.trim();
    const email = document.getElementById("booking-email").value.trim();
    const phone = document.getElementById("booking-phone").value.trim();
    const sanitizedAdditionalGuests = normalizeAdditionalGuests(additionalGuests);
    const children = parseInt(document.getElementById("booking-children").value, 10) || 0;
    const rawAdults = parseInt(document.getElementById("booking-adults").value, 10) || 2;
    const adults =
      sanitizedAdditionalGuests.length > 0
        ? syncAdultsForNamedGuests(children, sanitizedAdditionalGuests)
        : rawAdults;
    const specialRequests = document.getElementById("booking-requests")?.value.trim() || "";

    const pricing = calculateWebsiteBookingPricing({
      unit: selectedUnit,
      checkinDate: checkInDate,
      checkoutDate: checkOutDate,
      adults,
      children,
    });

    const turnstileToken = document.querySelector('[name="cf-turnstile-response"]')?.value || "";

    const bookingPayload = {
      unitId: selectedUnit.id,
      unitName: selectedUnit.name,
      guestFirstName: firstName,
      guestLastName: lastName,
      guestEmail: email,
      guestPhone: phone,
      additionalGuests: sanitizedAdditionalGuests,
      checkinDate: checkInDate,
      checkoutDate: checkOutDate,
      adults,
      children,
      unitBasePrice: pricing.unitBasePrice,
      nightlyRate: pricing.websiteNightlyRate,
      pricePerNight: pricing.websiteNightlyRate,
      baseRevenue: pricing.baseRevenue,
      ownerSurplus: pricing.ownerSurplus,
      websiteDevShare: pricing.websiteDevShare,
      totalAmount: pricing.totalAmount,
      specialRequests,
      turnstileToken
    };

    const res = await submitWebsiteBooking(bookingPayload);

    // Switch view to Step 2: Payment Instructions
    showPaymentStep(res.bookingId, res.booking || bookingPayload);

  } catch (err) {
    console.error("Booking submission error:", err);
    showInlineError("booking-error-summary", "booking-error-text", err.message || "Failed to submit booking. Please try again.");
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `Continue to Payment`;
    }
  }
}

let currentBookingContext = null;

/**
 * Step 2: Show Option A Payment Instructions
 */
function showPaymentStep(bookingId, booking) {
  currentBookingContext = { ...booking, bookingId };
  try {
    sessionStorage.setItem("mp_active_booking_v1", JSON.stringify({ bookingId, booking }));
  } catch (_) {}
  updateBookingStepper(2);
  document.getElementById("availability-strip")?.classList.add("hidden");
  const bookingStep = document.getElementById("booking-step-form");
  const paymentStep = document.getElementById("booking-step-payment");

  if (bookingStep) bookingStep.classList.add("hidden");
  if (paymentStep) {
    paymentStep.classList.remove("hidden");
    paymentStep.scrollIntoView({ behavior: "smooth" });
  }

  // Populate reference & amounts
  const refDisplay = document.getElementById("payment-booking-ref");
  const paidDisplay = document.getElementById("payment-paid-amount");
  const amountDisplay = document.getElementById("payment-total-amount");
  const unitDisplay = document.getElementById("payment-unit-name");
  const datesDisplay = document.getElementById("payment-dates");
  const hiddenIdInput = document.getElementById("payment-booking-id");

  const paid = Number(booking.paidTotal || 0);
  const balance = Math.max(0, Number(booking.totalAmount || 0) - paid);
  if (refDisplay) refDisplay.textContent = bookingId;
  if (paidDisplay) paidDisplay.textContent = `₱${paid.toLocaleString()}`;
  if (amountDisplay) amountDisplay.textContent = `₱${balance.toLocaleString()}`;
  if (unitDisplay) unitDisplay.textContent = booking.unitName;
  if (datesDisplay) datesDisplay.textContent = `${booking.checkinDate} to ${booking.checkoutDate}`;
  if (hiddenIdInput) hiddenIdInput.value = bookingId;

  // Refresh latest payment settings before rendering MOP
  getPaymentSettings().then((s) => {
    paymentSettingsCache = s;
    renderRecipientPaymentChannel();
  }).catch(() => {});
}

/**
 * Handle Payment Proof Submission (Option A)
 */
async function handlePaymentProofSubmission(e) {
  e.preventDefault();

  const bookingId = document.getElementById("payment-booking-id").value;
  const refNumber = document.getElementById("payment-ref-number").value.trim();
  const fileInput = document.getElementById("payment-receipt-file");
  const submitBtn = document.getElementById("submit-proof-btn");

  clearInlineError("payment-error-summary");
  if (!refNumber) {
    showInlineError("payment-error-summary", "payment-error-text", "Please provide the transaction reference number from your payment receipt.", document.getElementById("payment-ref-number"));
    return;
  }
  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    showInlineError("payment-error-summary", "payment-error-text", "Please upload a screenshot proof of your payment.", fileInput);
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fas fa-spinner fa-spin mr-2"></i> Submitting Payment Proof...`;
  }

  try {
    let receiptDataUrl = null;

    if (fileInput && fileInput.files && fileInput.files[0]) {
      const file = fileInput.files[0];
      // Compress in-browser using Canvas to WebP
      const compressed = await compressImageToWebP(file, 1024, 0.65);
      receiptDataUrl = await readFileAsBase64(compressed);
    }

    const phone = currentBookingContext?.guestPhone || "";
    const email = currentBookingContext?.guestEmail || "";
    await submitPaymentProof(bookingId, refNumber, receiptDataUrl, selectedPaymentMethod, phone, email);

    // Show Success screen & clear saved Step 2 session
    try { sessionStorage.removeItem("mp_active_booking_v1"); } catch (_) {}
    updateBookingStepper(3);
    notifyToast("Payment proof submitted! Thank you.", "success");
    const paymentStep = document.getElementById("booking-step-payment");
    const successStep = document.getElementById("booking-step-success");
    if (paymentStep) paymentStep.classList.add("hidden");
    if (successStep) {
      successStep.classList.remove("hidden");
      successStep.scrollIntoView({ behavior: "smooth" });
    }

  } catch (err) {
    console.error("Payment proof submission error:", err);
    showInlineError("payment-error-summary", "payment-error-text", "Failed to submit payment proof: " + err.message);
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `Submit Payment Proof`;
    }
  }
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function syncNamedGuestsPax(forceSync) {
  const adultsEl = document.getElementById("booking-adults");
  const childrenEl = document.getElementById("booking-children");
  const summaryEl = document.getElementById("booking-pax-summary");
  const safeChildren = Math.max(0, parseInt(childrenEl?.value || "0", 10) || 0);
  const validExtras = normalizeAdditionalGuests(additionalGuests);
  const namedCount = 1 + validExtras.length;

  if (summaryEl) {
    summaryEl.textContent =
      validExtras.length > 0
        ? `Named guests: ${namedCount} pax (1 primary + ${validExtras.length} additional)`
        : "Named guests: 1 (booker)";
  }

  if (adultsEl && (forceSync || validExtras.length > 0)) {
    adultsEl.value = String(syncAdultsForNamedGuests(safeChildren, validExtras));
  }

  updatePriceBreakdown();
}

function renderAdditionalGuestsRows() {
  const listEl = document.getElementById("additional-guests-list");
  if (!listEl) return;
  listEl.innerHTML = "";

  additionalGuests.forEach((guest, idx) => {
    const row = document.createElement("div");
    row.className = "grid grid-cols-[1fr_1fr_auto] gap-2 items-center";

    const firstInput = document.createElement("input");
    firstInput.type = "text";
    firstInput.placeholder = `Guest ${idx + 2} First Name *`;
    firstInput.required = true;
    firstInput.value = guest.firstName || "";
    firstInput.className =
      "w-full bg-white border border-gray-200 focus:border-prime-blue rounded-lg px-2.5 py-1.5 text-xs text-midnight-navy outline-none";
    firstInput.addEventListener("input", (e) => {
      additionalGuests[idx].firstName = e.target.value;
      syncNamedGuestsPax(true);
    });

    const lastInput = document.createElement("input");
    lastInput.type = "text";
    lastInput.placeholder = `Guest ${idx + 2} Last Name *`;
    lastInput.required = true;
    lastInput.value = guest.lastName || "";
    lastInput.className =
      "w-full bg-white border border-gray-200 focus:border-prime-blue rounded-lg px-2.5 py-1.5 text-xs text-midnight-navy outline-none";
    lastInput.addEventListener("input", (e) => {
      additionalGuests[idx].lastName = e.target.value;
      syncNamedGuestsPax(true);
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.title = "Remove guest";
    removeBtn.className =
      "px-2 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold";
    removeBtn.innerHTML = `<i class="fas fa-times"></i>`;
    removeBtn.addEventListener("click", () => {
      additionalGuests.splice(idx, 1);
      renderAdditionalGuestsRows();
      syncNamedGuestsPax(true);
    });

    row.appendChild(firstInput);
    row.appendChild(lastInput);
    row.appendChild(removeBtn);
    listEl.appendChild(row);
  });
}
