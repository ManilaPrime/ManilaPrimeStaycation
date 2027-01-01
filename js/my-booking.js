// js/my-booking.js
// Guest Self-Service Booking Lookup Portal (/my-booking)

import {
  API_BASE_URL,
  getPaymentSettings,
  compressImageToWebP,
} from "/js/firebase-app.js";

let currentLookupCreds = { bookingRef: "", contact: "", guestPhone: "", guestEmail: "" };
let currentBookingData = null;
let paymentSettingsCache = null;
let selectedMopLabel = "GCash";

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showMsg(el, text, isError = false) {
  if (!el) return;
  if (!text) {
    el.classList.add("hidden");
    return;
  }
  el.textContent = text;
  el.className = `p-2.5 rounded-lg text-xs font-medium ${
    isError
      ? "bg-red-50 border border-red-200 text-red-700"
      : "bg-emerald-50 border border-emerald-200 text-emerald-700"
  }`;
  el.classList.remove("hidden");
}

function fileToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

function getEnabledMethods(settings) {
  if (Array.isArray(settings?.methods) && settings.methods.length > 0) {
    const list = settings.methods.filter((m) => m.enabled !== false);
    if (list.length > 0) return list;
  }
  return [
    {
      id: "gcash",
      label: "GCash",
      accountName: settings?.gcash?.accountName || "Manila Prime Staycation",
      accountNumber: settings?.gcash?.accountNumber || "09850600545",
      qrImageUrl: settings?.gcash?.qrImageUrl || null,
    },
    {
      id: "unionbank",
      label: "UnionBank",
      accountName: settings?.unionbank?.accountName || "Manila Prime Staycation",
      accountNumber: settings?.unionbank?.accountNumber || "",
      qrImageUrl: settings?.unionbank?.qrImageUrl || null,
    },
  ];
}

function renderMopSelector() {
  const tabsEl = document.getElementById("portal-mop-tabs");
  const methods = getEnabledMethods(paymentSettingsCache);
  if (!tabsEl) return;

  let active = methods.find((m) => m.label === selectedMopLabel) || methods[0];
  selectedMopLabel = active.label;

  tabsEl.innerHTML = methods
    .map(
      (m) => `
      <button type="button" data-mop="${escapeHtml(m.label)}" class="portal-mop-btn py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
        m.label === selectedMopLabel
          ? "border-midnight-navy bg-prime-blue text-white"
          : "border-gray-200 bg-gray-50 text-gray-700 hover:border-prime-blue"
      }">${escapeHtml(m.label)}</button>`
    )
    .join("");

  const applyActiveDetails = (m) => {
    document.getElementById("portal-qr-caption").textContent = `Scan ${m.label} QR`;
    document.getElementById("portal-acc-name").textContent = m.accountName || "Manila Prime Staycation";
    document.getElementById("portal-acc-number").textContent = m.accountNumber || "—";
    const qrImg = document.getElementById("portal-qr-img");
    if (qrImg) qrImg.src = m.qrImageUrl || "/brand/app-icon-512px.png";
  };

  applyActiveDetails(active);

  tabsEl.querySelectorAll(".portal-mop-btn").forEach((btn) => {
    btn.onclick = () => {
      selectedMopLabel = btn.getAttribute("data-mop") || methods[0].label;
      renderMopSelector();
    };
  });
}

function renderBookingResult(data) {
  const b = data.booking;
  const payments = Array.isArray(data.payments) ? data.payments : [];
  currentBookingData = b;

  document.getElementById("portal-result")?.classList.remove("hidden");

  // Summary card (short booking code only — never raw Firestore document ID)
  document.getElementById("res-ref").textContent = `Code: ${b.bookingRef || "—"}`;
  document.getElementById("res-unit").textContent = b.unitName || "Unit";
  document.getElementById("res-dates").textContent = `${b.checkinDate} → ${b.checkoutDate} • ${b.adults} adult${b.adults === 1 ? "" : "s"}${b.children ? `, ${b.children} child` : ""}`;

  const statusBadge = document.getElementById("res-status-badge");
  const st = String(b.status || "pending").toLowerCase();
  statusBadge.textContent = `${b.status} (${b.paymentStatus})`;
  statusBadge.className = `px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${
    st === "confirmed"
      ? "bg-emerald-100 text-emerald-800"
      : st === "cancelled"
      ? "bg-gray-200 text-gray-600"
      : "bg-morning-blue text-harbor-blue"
  }`;

  document.getElementById("res-total").textContent = `₱${Number(b.totalAmount || 0).toLocaleString()}`;
  document.getElementById("res-paid").textContent = `₱${Number(b.paidTotal || 0).toLocaleString()}`;
  document.getElementById("res-balance").textContent = `₱${Number(b.balance || 0).toLocaleString()}`;
  document.getElementById("res-deposit").textContent = b.depositWaived ? "Waived" : `₱${Number(b.depositAmount || 0).toLocaleString()}`;
  document.getElementById("res-deposit-status").textContent = b.depositWaived
    ? "No deposit required"
    : b.depositBalance > 0
    ? `${b.depositStatus} (₱${b.depositBalance.toLocaleString()} due)`
    : b.depositStatus;

  // Check-In Pass (ONLY unlocked when confirmed)
  const passCard = document.getElementById("checkin-pass-card");
  if (b.checkInPass && st === "confirmed") {
    passCard.classList.remove("hidden");
    document.getElementById("pass-unit-name").textContent = b.unitName;
    document.getElementById("pass-tower").textContent = b.checkInPass.address || b.unitTower;
    document.getElementById("pass-ref").textContent = b.bookingRef || "—";
    document.getElementById("pass-guest").textContent = `${b.guestFirstName} ${b.guestLastName}`.trim() || "Guest";
    document.getElementById("pass-checkin").textContent = b.checkinDate;
    document.getElementById("pass-checkout").textContent = b.checkoutDate;

    const passGuestsWrap = document.getElementById("pass-guests-wrap");
    if (passGuestsWrap) {
      const extra = (b.additionalGuests || [])
        .map((g) => (typeof g === "string" ? g : `${g.firstName || ""} ${g.lastName || ""}`.trim()))
        .filter(Boolean);
      const names = [`${b.guestFirstName} ${b.guestLastName}`.trim(), ...extra].filter(Boolean);
      passGuestsWrap.innerHTML = names.length
        ? `<strong>Registered Guests (${names.length}):</strong> ${escapeHtml(names.join(", "))}`
        : "";
    }
  } else {
    passCard.classList.add("hidden");
  }

  // Payment proof upload section (visible while balance > 0 or deposit unpaid)
  const paySection = document.getElementById("portal-payment-section");
  const needsPayment = st !== "cancelled" && (b.balance > 0 || b.depositBalance > 0 || String(b.paymentStatus).toLowerCase() !== "paid");
  paySection.classList.toggle("hidden", !needsPayment);
  if (needsPayment) {
    renderMopSelector();
    const amtInput = document.getElementById("portal-amt-input");
    const suggested = Math.max(0, Number(b.balance || 0)) + Math.max(0, Number(b.depositBalance || 0));
    if (amtInput && suggested > 0) amtInput.value = String(suggested);
  }

  // Pre-fill guest name on ID upload
  const idLabelInput = document.getElementById("portal-id-label");
  if (idLabelInput && !idLabelInput.value) {
    idLabelInput.value = `${b.guestFirstName} ${b.guestLastName}`.trim();
  }

  // Render uploaded Guest IDs
  renderGuestIdsList(b.guestIds || []);

  // Render Payment History
  const paymentsListEl = document.getElementById("portal-payments-list");
  if (paymentsListEl) {
    if (payments.length === 0) {
      paymentsListEl.innerHTML = `<p class="text-gray-400 italic py-2">No payment submissions recorded yet.</p>`;
    } else {
      paymentsListEl.innerHTML = payments
        .map((p) => {
          const ps = String(p.status || "Unverified").toLowerCase();
          const badge =
            ps === "paid" || ps === "verified"
              ? "bg-emerald-100 text-emerald-800"
              : ps === "rejected"
              ? "bg-red-100 text-red-700"
              : "bg-amber-100 text-amber-800";
          const dt = p.paidAt ? new Date(p.paidAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : "—";
          return `
            <div class="p-3 rounded-xl border border-gray-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <strong class="text-sm text-midnight-navy">₱${Number(p.amount || 0).toLocaleString()}</strong>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-700">${escapeHtml(p.method)}</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold ${badge}">${escapeHtml(p.status)}</span>
                </div>
                <div class="text-[11px] text-gray-500 mt-0.5 font-mono">
                  Ref: ${escapeHtml(p.reference || "—")} • ${escapeHtml(dt)}
                </div>
              </div>
              ${p.receiptUrl ? `<a href="${escapeHtml(p.receiptUrl)}" target="_blank" rel="noopener" class="text-blue-600 font-semibold hover:underline text-[11px]">View Receipt</a>` : ""}
            </div>`;
        })
        .join("");
    }
  }
}

function renderGuestIdsList(ids) {
  const listEl = document.getElementById("portal-ids-list");
  if (!listEl) return;
  if (!ids.length) {
    listEl.innerHTML = `<p class="col-span-full text-xs text-gray-400 italic">No valid IDs uploaded yet.</p>`;
    return;
  }
  listEl.innerHTML = ids
    .map(
      (idObj) => `
      <div class="border border-gray-200 rounded-xl p-2 bg-gray-50 text-center space-y-1">
        <a href="${escapeHtml(idObj.url)}" target="_blank" rel="noopener" class="block rounded-lg overflow-hidden border border-gray-200 bg-white">
          <img src="${escapeHtml(idObj.url)}" alt="${escapeHtml(idObj.guestName)}" class="w-full h-24 object-cover" />
        </a>
        <div class="text-[11px] font-semibold text-midnight-navy truncate">${escapeHtml(idObj.guestName || "Guest ID")}</div>
      </div>`
    )
    .join("");
}

async function performLookup(bookingRefInput, contact) {
  const errEl = document.getElementById("lookup-error");
  const btn = document.getElementById("lookup-submit-btn");
  errEl?.classList.add("hidden");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "...";
  }

  const normalizedRef = bookingRefInput.trim().toUpperCase();
  const isEmail = contact.includes("@");
  const creds = {
    bookingRef: normalizedRef,
    contact: contact.trim(),
    guestPhone: isEmail ? "" : contact.trim(),
    guestEmail: isEmail ? contact.trim() : "",
  };

  try {
    if (!paymentSettingsCache) {
      paymentSettingsCache = await getPaymentSettings().catch(() => null);
    }
    const res = await fetch(`${API_BASE_URL}/website-booking/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(creds),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || "Could not find booking.");
    }
    currentLookupCreds = {
      ...creds,
      bookingRef: json.booking?.bookingRef || normalizedRef,
    };
    renderBookingResult(json);
  } catch (err) {
    document.getElementById("portal-result")?.classList.add("hidden");
    if (errEl) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Find";
    }
  }
}

function initPortal() {
  const form = document.getElementById("lookup-form");
  const refInput = document.getElementById("lookup-ref");
  const contactInput = document.getElementById("lookup-contact");

  const params = new URLSearchParams(window.location.search);
  const presetRef = params.get("ref") || params.get("bookingId");
  if (presetRef && refInput) refInput.value = presetRef;

  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const refVal = refInput?.value.trim() || "";
    const contactVal = contactInput?.value.trim() || "";
    if (!refVal || !contactVal) return;
    performLookup(refVal, contactVal);
  });

  document.getElementById("print-pass-btn")?.addEventListener("click", () => {
    window.print();
  });

  document.getElementById("portal-copy-acc-btn")?.addEventListener("click", () => {
    const num = document.getElementById("portal-acc-number")?.textContent || "";
    if (num && num !== "—") {
      navigator.clipboard?.writeText(num);
      const btn = document.getElementById("portal-copy-acc-btn");
      if (btn) {
        btn.textContent = "Copied!";
        setTimeout(() => (btn.textContent = "Copy"), 1500);
      }
    }
  });

  // Balance / Installment payment proof submission
  document.getElementById("portal-proof-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const refKey = currentBookingData?.bookingRef || currentLookupCreds.bookingRef;
    if (!refKey) return;
    const msgEl = document.getElementById("portal-proof-msg");
    const submitBtn = document.getElementById("portal-proof-submit");
    const ref = document.getElementById("portal-ref-input")?.value.trim() || "";
    const amount = Number(document.getElementById("portal-amt-input")?.value || 0);
    const file = document.getElementById("portal-proof-file")?.files?.[0];
    if (!ref || !file) return;

    if (submitBtn) submitBtn.disabled = true;
    showMsg(msgEl, "Compressing & uploading screenshot...");
    try {
      const compressed = await compressImageToWebP(file, 1024, 0.65);
      const dataUrl = await fileToDataUrl(compressed);
      const res = await fetch(`${API_BASE_URL}/website-booking/${encodeURIComponent(refKey)}/payment-proof`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentReference: ref,
          paymentMethod: selectedMopLabel,
          amount: amount > 0 ? amount : undefined,
          imageBase64: dataUrl,
          mimeType: "image/webp",
          guestPhone: currentLookupCreds.guestPhone,
          guestEmail: currentLookupCreds.guestEmail,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Upload failed");
      showMsg(msgEl, "Payment proof submitted! Our staff will verify it shortly.");
      document.getElementById("portal-proof-form")?.reset();
      await performLookup(refKey, currentLookupCreds.contact);
    } catch (err) {
      showMsg(msgEl, err.message, true);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Digital Guest ID upload (R2 ids/website/<bookingId>/)
  document.getElementById("portal-id-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const refKey = currentBookingData?.bookingRef || currentLookupCreds.bookingRef;
    if (!refKey) return;
    const msgEl = document.getElementById("portal-id-msg");
    const submitBtn = document.getElementById("portal-id-submit");
    const guestName = document.getElementById("portal-id-label")?.value.trim() || "Guest";
    const file = document.getElementById("portal-id-file")?.files?.[0];
    if (!file) return;

    if (submitBtn) submitBtn.disabled = true;
    showMsg(msgEl, "Compressing & uploading ID securely...");
    try {
      const compressed = await compressImageToWebP(file, 1080, 0.65);
      const dataUrl = await fileToDataUrl(compressed);
      const res = await fetch(`${API_BASE_URL}/website-booking/${encodeURIComponent(refKey)}/guest-id`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestName,
          imageBase64: dataUrl,
          mimeType: "image/webp",
          guestPhone: currentLookupCreds.guestPhone,
          guestEmail: currentLookupCreds.guestEmail,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "ID upload failed");
      showMsg(msgEl, "Valid ID uploaded! It will be auto-deleted after 30 days.");
      document.getElementById("portal-id-file").value = "";
      renderGuestIdsList(json.guestIds || []);
    } catch (err) {
      showMsg(msgEl, err.message, true);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initPortal);
} else {
  initPortal();
}
