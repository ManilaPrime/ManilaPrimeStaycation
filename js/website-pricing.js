// js/website-pricing.js
// Two-layer website pricing & 3-way revenue split helper

export const OWNER_WEBSITE_MARKUP_PER_NIGHT = 300;
export const DEFAULT_WEB_DEV_MARKUP_PER_NIGHT = 400;

export function getUnitBasePrice(unit) {
  return Math.max(0, Number(unit?.basePrice ?? unit?.rate ?? 0) || 0);
}

export function getWebsiteNightlyRate(unit) {
  const basePrice = getUnitBasePrice(unit);
  const explicitWebsitePrice = Number(unit?.websitePrice);
  if (Number.isFinite(explicitWebsitePrice) && explicitWebsitePrice > 0) {
    return explicitWebsitePrice;
  }
  if (basePrice > 0) {
    return (
      basePrice +
      OWNER_WEBSITE_MARKUP_PER_NIGHT +
      DEFAULT_WEB_DEV_MARKUP_PER_NIGHT
    );
  }
  return 0;
}

export function resolveWebsiteNightlyRateForDate(unit, dateStr) {
  const defaultRate = getWebsiteNightlyRate(unit);
  const overrides = Array.isArray(unit?.priceOverrides) ? unit.priceOverrides : [];
  if (!overrides.length || !dateStr) {
    return { rate: defaultRate, overrideLabel: null };
  }
  const cleanDate = String(dateStr).split("T")[0];
  const dt = new Date(`${cleanDate}T00:00:00Z`);
  const dow = Number.isNaN(dt.getTime()) ? -1 : dt.getUTCDay();

  for (let i = overrides.length - 1; i >= 0; i--) {
    const ov = overrides[i];
    if (!ov || !Number.isFinite(Number(ov.nightlyPrice)) || Number(ov.nightlyPrice) <= 0) continue;
    const start = String(ov.startDate || "").split("T")[0];
    const end = String(ov.endDate || "").split("T")[0];
    if (!start || !end || cleanDate < start || cleanDate > end) continue;
    if (Array.isArray(ov.daysOfWeek) && ov.daysOfWeek.length > 0 && dow >= 0) {
      if (!ov.daysOfWeek.includes(dow)) continue;
    }
    return { rate: Number(ov.nightlyPrice), overrideLabel: ov.label || "Event Rate" };
  }
  return { rate: defaultRate, overrideLabel: null };
}

export function calculateWebsiteBookingPricing({
  unit,
  checkinDate,
  checkoutDate,
  adults = 2,
  children = 0,
}) {
  let nights = 1;
  let roomTotal = 0;
  const appliedOverrides = [];
  if (checkinDate && checkoutDate) {
    const checkinStr = String(checkinDate).split("T")[0];
    const checkoutStr = String(checkoutDate).split("T")[0];
    const checkin = new Date(`${checkinStr}T00:00:00Z`);
    const checkout = new Date(`${checkoutStr}T00:00:00Z`);
    if (!Number.isNaN(checkin.getTime()) && !Number.isNaN(checkout.getTime())) {
      nights = Math.max(
        1,
        Math.round((checkout.getTime() - checkin.getTime()) / (1000 * 60 * 60 * 24)),
      );
      for (let n = 0; n < nights; n++) {
        const cur = new Date(checkin.getTime() + n * 86400000);
        const ymd = cur.toISOString().split("T")[0];
        const resolved = resolveWebsiteNightlyRateForDate(unit, ymd);
        roomTotal += resolved.rate;
        if (resolved.overrideLabel && !appliedOverrides.includes(resolved.overrideLabel)) {
          appliedOverrides.push(resolved.overrideLabel);
        }
      }
    }
  }

  const safeAdults = Math.max(1, Number(adults) || 1);
  const safeChildren = Math.max(0, Number(children) || 0);
  const baseOccupancy = Math.max(
    1,
    Number(unit?.maxOccupancy ?? unit?.baseOccupancy ?? 2) || 2,
  );
  const extraPax = Math.max(0, safeAdults + safeChildren - baseOccupancy);

  const unitBasePrice = getUnitBasePrice(unit);
  const fallbackNightly = getWebsiteNightlyRate(unit);
  if (roomTotal <= 0) roomTotal = fallbackNightly * nights;
  const websiteNightlyRate = nights > 0 ? Math.round((roomTotal / nights) * 100) / 100 : fallbackNightly;
  const extraGuestFee = Math.max(
    0,
    Number(unit?.additionalPricePerPax ?? unit?.extraGuestFee ?? 350) || 0,
  );
  const extraGuestTotal = extraPax * extraGuestFee * nights;

  const baseRoomRevenue = unitBasePrice * nights;
  const baseRevenue = baseRoomRevenue + extraGuestTotal;

  const totalMarkup = Math.max(0, roomTotal - baseRoomRevenue);
  const ownerSurplus = Math.min(
    totalMarkup,
    OWNER_WEBSITE_MARKUP_PER_NIGHT * nights,
  );
  const websiteDevShare = Math.max(0, totalMarkup - ownerSurplus);
  const totalAmount = roomTotal + extraGuestTotal;

  return {
    nights,
    unitBasePrice,
    websiteNightlyRate,
    extraPax,
    extraGuestFee,
    extraGuestTotal,
    baseRoomRevenue,
    baseRevenue,
    ownerSurplus,
    websiteDevShare,
    totalAmount,
    appliedOverrides,
  };
}

export function normalizeAdditionalGuests(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === "string") {
        const parts = item.trim().split(/\s+/);
        return {
          firstName: parts[0] || "",
          lastName: parts.slice(1).join(" "),
        };
      }
      if (item && typeof item === "object") {
        return {
          firstName: String(item.firstName ?? "").trim(),
          lastName: String(item.lastName ?? "").trim(),
        };
      }
      return { firstName: "", lastName: "" };
    })
    .filter((g) => g.firstName.length > 0 || g.lastName.length > 0);
}

export function syncAdultsForNamedGuests(currentChildren, additionalGuests) {
  const safeChildren = Math.max(0, Number(currentChildren) || 0);
  const validExtras = normalizeAdditionalGuests(additionalGuests);
  const totalNamed = 1 + validExtras.length;
  return Math.max(1, totalNamed - safeChildren);
}

export function getAllGuestFullNames(bookingLike) {
  if (!bookingLike) return [];
  const primary =
    [bookingLike.guestFirstName, bookingLike.guestLastName]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
      .join(" ") || String(bookingLike.guestName || "").trim();

  const extras = normalizeAdditionalGuests(bookingLike.additionalGuests).map((g) =>
    [g.firstName, g.lastName].filter(Boolean).join(" ").trim(),
  );

  return [primary, ...extras].filter(Boolean);
}

export function buildAuthorizationLetterText({ booking, unitName }) {
  const guests = getAllGuestFullNames(booking);
  const guestBlock =
    guests.length > 1
      ? guests.map((name, idx) => `${idx + 1}. ${name}`).join("\n")
      : guests[0] || "Guest";

  const toDateStr = (val) => {
    if (!val) return "";
    return String(val).includes("T") ? String(val).split("T")[0] : String(val);
  };

  return `Dear Admin,\n\nI'm Rey Arjay Rojo Patiag, SPA of the said unit, please allow my GUEST${guests.length > 1 ? "S" : ""}\nto enter and stay in the said unit from ${toDateStr(booking?.checkinDate)} to ${toDateStr(booking?.checkoutDate)}\n\nUNIT: ${unitName}\n\nGUEST${guests.length > 1 ? "S" : ""}:\n${guestBlock}\n\nThank you very much!`;
}
