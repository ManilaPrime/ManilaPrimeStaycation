// js/site-content.js
// Lightweight public hydrator for Admin-managed Site Content & FAQs.
// Reads GET /site-content (cached 5 min in sessionStorage).
// Falls back silently to built-in static HTML so SEO and first paint never break.

import { API_BASE_URL } from "./firebase-app.js";

const CACHE_KEY = "mp_site_content_v1";
const CACHE_TTL_MS = 5 * 60 * 1000;

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.ts === "number" && Date.now() - parsed.ts < CACHE_TTL_MS) {
      return parsed.data || null;
    }
  } catch (_) {}
  return null;
}

function writeCache(data) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch (_) {}
}

function sanitizeHref(url) {
  const s = String(url || "").trim();
  if (!s) return "/book";
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  if (/^https?:\/\//i.test(s)) return s;
  return "/book";
}

function applyAnnouncement(ann) {
  if (!ann || !ann.enabled || !String(ann.text || "").trim()) return;
  if (document.getElementById("mp-announcement-banner")) return;

  const mainEl = document.querySelector("main");
  if (!mainEl) return;

  const bar = document.createElement("div");
  bar.id = "mp-announcement-banner";
  bar.className = "bg-prime-blue text-white text-xs sm:text-sm font-medium px-4 py-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center";
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "Site announcement");

  const msg = document.createElement("span");
  msg.textContent = String(ann.text).trim();
  bar.appendChild(msg);

  if (ann.ctaLabel && String(ann.ctaLabel).trim()) {
    const link = document.createElement("a");
    link.href = sanitizeHref(ann.ctaUrl);
    link.textContent = String(ann.ctaLabel).trim();
    link.className = "inline-flex items-center px-3 py-0.5 rounded-full bg-white text-midnight-navy font-bold text-xs hover:bg-morning-blue transition-colors";
    bar.appendChild(link);
  }

  mainEl.insertBefore(bar, mainEl.firstChild);
}

function setTextIfPresent(selector, value) {
  const clean = String(value || "").trim();
  if (!clean) return;
  document.querySelectorAll(selector).forEach((el) => {
    el.textContent = clean;
  });
}

function applyHero(hero) {
  if (!hero || typeof hero !== "object") return;
  setTextIfPresent('[data-site="hero-badge"]', hero.badge);
  setTextIfPresent('[data-site="hero-headline"]', hero.headline);
  setTextIfPresent('[data-site="hero-subtitle"]', hero.subtitle);
}

function applyContact(contact) {
  if (!contact || typeof contact !== "object") return;
  if (contact.phone && String(contact.phone).trim()) {
    const phone = String(contact.phone).trim();
    const digits = phone.replace(/[^\d+]/g, "");
    document.querySelectorAll('[data-site="phone"]').forEach((el) => {
      el.textContent = phone;
      if (el.tagName === "A" && digits) {
        const href = el.getAttribute("href") || "";
        if (href.startsWith("tel:")) {
          el.setAttribute("href", `tel:${digits.startsWith("0") ? "+63" + digits.slice(1) : digits}`);
        } else if (href.includes("wa.me/")) {
          const waDigits = digits.replace(/\+/g, "");
          const normalized = waDigits.startsWith("0") ? "63" + waDigits.slice(1) : waDigits;
          el.setAttribute("href", `https://wa.me/${normalized}`);
        }
      }
    });
  }
  if (contact.email && String(contact.email).trim()) {
    const email = String(contact.email).trim();
    document.querySelectorAll('[data-site="email"]').forEach((el) => {
      el.textContent = email;
      if (el.tagName === "A") el.setAttribute("href", `mailto:${email}`);
    });
  }
  setTextIfPresent('[data-site="checkin"]', contact.checkinLabel);
  setTextIfPresent('[data-site="checkout"]', contact.checkoutLabel);
  setTextIfPresent('[data-site="deposit-note"]', contact.depositNote);
}

function applyFaqs(faqs) {
  const container = document.getElementById("faq-list");
  if (!container || !Array.isArray(faqs) || faqs.length === 0) return;

  const valid = faqs.filter((f) => f && String(f.q || "").trim() && String(f.a || "").trim());
  if (valid.length === 0) return;

  const frag = document.createDocumentFragment();
  valid.forEach((item, idx) => {
    const details = document.createElement("details");
    details.className = "group bg-white rounded-2xl border border-brand-border overflow-hidden shadow-card";
    if (idx === 0) details.open = true;

    const summary = document.createElement("summary");
    summary.className = "flex items-center justify-between gap-4 px-5 py-4 cursor-pointer list-none font-semibold text-sm sm:text-base text-midnight-navy hover:bg-mist transition-colors";

    const qSpan = document.createElement("span");
    qSpan.textContent = String(item.q).trim();

    const chevron = document.createElement("i");
    chevron.className = "fas fa-chevron-down text-xs text-prime-blue shrink-0 faq-chevron transition-transform duration-200";
    chevron.setAttribute("aria-hidden", "true");

    summary.appendChild(qSpan);
    summary.appendChild(chevron);

    const answer = document.createElement("div");
    answer.className = "px-5 pb-4 text-sm text-brand-ink-secondary leading-relaxed border-t border-brand-border/70 pt-3";
    answer.textContent = String(item.a).trim();

    details.appendChild(summary);
    details.appendChild(answer);
    frag.appendChild(details);
  });

  container.innerHTML = "";
  container.appendChild(frag);
}

async function hydrateSiteContent() {
  let data = readCache();
  if (!data) {
    try {
      const res = await fetch(`${API_BASE_URL}/site-content`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return;
      data = await res.json();
      writeCache(data);
    } catch (_) {
      return;
    }
  }
  if (!data || typeof data !== "object") return;
  applyAnnouncement(data.announcement);
  applyHero(data.hero);
  applyContact(data.contact);
  applyFaqs(data.faqs);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", hydrateSiteContent);
} else {
  hydrateSiteContent();
}
