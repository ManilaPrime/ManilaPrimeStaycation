// js/booking.js
// Live Availability Calendar, Double-Booking Prevention, and Option A Payment Flow

import { 
  getUnitsCatalog, 
  getUnitAvailability, 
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
  const unitId = e.detail?.unitId;
  if (!unitId) return;

  const units = await getUnitsCatalog();
  const found = units.find(u => u.id === unitId);
  if (found) {
    onUnitChanged(found);
  }
});

export async function initBookingSection() {
  const units = await getUnitsCatalog();
  const unitSelect = document.getElementById("booking-unit-select");
  if (!unitSelect) return;

  // Initialize with first unit or previously selected unit
  if (units.length > 0) {
    unitSelect.innerHTML = units.map((u, i) => `
      <option value="${u.id}" ${i === 0 ? "selected" : ""}>
        ${u.name} — ₱${getWebsiteNightlyRate(u).toLocaleString()}/night
      </option>
    `).join("");

    onUnitChanged(units[0]);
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
    qrImg.src = activeChannel?.qrImageUrl || "mp.png";
  }
}

async function onUnitChanged(unit) {
  selectedUnit = unit;
  checkInDate = null;
  checkOutDate = null;
  selectedDates = [];

  const unitNameEl = document.getElementById("cal-selected-unit-name");
  const unitRateEl = document.getElementById("cal-selected-unit-rate");
  if (unitNameEl) unitNameEl.textContent = unit.name;
  if (unitRateEl) unitRateEl.textContent = `₱${getWebsiteNightlyRate(unit).toLocaleString()} / night`;

  // Fetch occupied dates for this unit (direct + airbnb/external)
  showCalendarLoading(true);
  occupiedDates = await getUnitAvailability(unit.id);
  showCalendarLoading(false);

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
  const todayStr = new Date().toISOString().split("T")[0];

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
      dayBtn.className = baseClass + "bg-charcoal text-yellow shadow-md scale-105 z-10 font-bold";
      dayBtn.innerHTML = `<span>${day}</span><span class="text-[9px] text-yellow-light">${isCheckIn ? "Check-in" : "Check-out"}</span>`;
    } else if (isSelected) {
      dayBtn.className = baseClass + "bg-yellow text-charcoal font-bold shadow-sm";
    } else {
      dayBtn.className = baseClass + "text-charcoal bg-white hover:bg-yellow-light/60 border border-gray-100 shadow-sm";
      dayBtn.addEventListener("click", () => handleDateClick(dateStr));
    }

    daysContainer.appendChild(dayBtn);
  }
}

function getMatchedOccupiedRange(dateStr) {
  const current = new Date(dateStr);
  return occupiedDates.find(range => {
    const start = new Date(range.start);
    const end = new Date(range.end);
    // Guest leaves on end date morning, so start <= current < end is blocked
    return current >= start && current < end;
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
      alert("Selected range includes dates that are already booked. Please choose a different checkout date.");
      return;
    }

    checkOutDate = dateStr;

    // Fill all dates between checkIn and checkOut
    selectedDates = [];
    let cur = new Date(checkInDate);
    const end = new Date(checkOutDate);
    while (cur <= end) {
      selectedDates.push(cur.toISOString().split("T")[0]);
      cur.setDate(cur.getDate() + 1);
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

  if (!selectedUnit) {
    alert("Please select a unit to book.");
    return;
  }
  if (!checkInDate || !checkOutDate) {
    alert("Please select both check-in and check-out dates on the calendar.");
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
    alert(err.message || "Failed to submit booking. Please try again.");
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

  if (!refNumber) {
    alert("Please provide the transaction reference number from your payment receipt.");
    return;
  }
  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    alert("Please upload a screenshot proof of your payment.");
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
      const compressed = await compressImageToWebP(file, 1024, 0.8);
      receiptDataUrl = await readFileAsBase64(compressed);
    }

    const phone = currentBookingContext?.guestPhone || "";
    const email = currentBookingContext?.guestEmail || "";
    await submitPaymentProof(bookingId, refNumber, receiptDataUrl, selectedPaymentMethod, phone, email);

    // Show Success screen
    const paymentStep = document.getElementById("booking-step-payment");
    const successStep = document.getElementById("booking-step-success");
    if (paymentStep) paymentStep.classList.add("hidden");
    if (successStep) {
      successStep.classList.remove("hidden");
      successStep.scrollIntoView({ behavior: "smooth" });
    }

  } catch (err) {
    console.error("Payment proof submission error:", err);
    alert("Failed to submit payment proof: " + err.message);
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `Submit Payment Reference`;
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
      "w-full bg-white border border-gray-200 focus:border-yellow rounded-lg px-2.5 py-1.5 text-xs text-charcoal outline-none";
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
      "w-full bg-white border border-gray-200 focus:border-yellow rounded-lg px-2.5 py-1.5 text-xs text-charcoal outline-none";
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
