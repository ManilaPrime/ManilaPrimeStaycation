// scripts/build-pages.mjs
// Shared static HTML generator for Manila Prime Staycation (studio-main rebrand + UI/UX Pro Max).
// Generates all 8 public static pages with shared official SVG logos, Inter typography,
// WCAG AA/AAA Coastal Prime Blue / Midnight Navy palette, and accessible UI controls.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const SITE = {
  name: "Manila Prime Staycation",
  url: "https://manilaprimestaycation.com",
  phoneDisplay: "09850600545",
  phoneHref: "+639850600545",
  whatsappHref: "https://wa.me/639850600545",
  email: "primestaycation24@gmail.com",
  mapsUrl: "https://maps.app.goo.gl/c9DLGQJCrnJ7igkU7",
  facebookUrl: "https://www.facebook.com/ManilaPrimeStaycation",
  tiktokUrl: "https://www.tiktok.com/@manila.prime?_t=ZS-8yPIDwX3sPf&_r=1",
  tiktokClean: "https://www.tiktok.com/@manila.prime",
  ogImage: "https://manilaprimestaycation.com/preview-og.jpg",
  streetAddress: "Seaside Blvd. & Sunrise Dr., Mall of Asia Complex, Brgy. 76",
  city: "Pasay City",
  region: "Metro Manila",
  postalCode: "1300",
  country: "PH",
  geoLat: 14.5396,
  geoLng: 120.9857,
  checkinTime: "14:00",
  checkoutTime: "12:00",
  checkinLabel: "2:00 PM",
  checkoutLabel: "12:00 PM",
  priceRange: "₱1,899 - ₱3,500",
  // TODO: Replace Cloudflare always-pass test key with production Turnstile Site Key before launch
  turnstileSiteKey: "1x00000000000000000000AA",
  formspreeAction: "https://formspree.io/f/xdkdlpjr",
};

const NAV_LINKS = [
  { href: "/", label: "Home", key: "home" },
  { href: "/units", label: "Units", key: "units" },
  { href: "/guide", label: "Stay Guide", key: "guide" },
  { href: "/my-booking", label: "My Booking", key: "my-booking" },
];

const VENUE_PAGES = [
  {
    slug: "staycation-near-moa-arena",
    label: "MOA Arena Concerts",
    shortDesc: "About a 7-minute walk from Shore Residences to SM Mall of Asia Arena.",
    icon: "fa-music",
  },
  {
    slug: "staycation-near-smx-convention-center",
    label: "SMX & WTC Events",
    shortDesc: "Ideal for expos, board exams, and corporate trips beside SMX Manila.",
    icon: "fa-briefcase",
  },
  {
    slug: "shore-residences-pasay",
    label: "Shore Residences Guide",
    shortDesc: "Compare Shore 1, 2 & 3 towers, pool pass fees, parking, and check-in.",
    icon: "fa-water-ladder",
  },
  {
    slug: "naia-airport-staycation-pasay",
    label: "Near NAIA Airport",
    shortDesc: "15–20 minutes to NAIA Terminals via NAIAX for OFWs and transit stays.",
    icon: "fa-plane-arrival",
  },
];

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function lodgingBusinessNode() {
  return {
    "@type": "LodgingBusiness",
    "@id": `${SITE.url}/#lodging`,
    name: SITE.name,
    description:
      "Fully furnished condo staycation suites at Shore Residences, Pasay City, just a short walk from SM Mall of Asia, MOA Arena, and SMX Convention Center.",
    url: `${SITE.url}/`,
    image: SITE.ogImage,
    telephone: SITE.phoneHref,
    email: SITE.email,
    hasMap: SITE.mapsUrl,
    priceRange: SITE.priceRange,
    checkinTime: SITE.checkinTime,
    checkoutTime: SITE.checkoutTime,
    address: {
      "@type": "PostalAddress",
      streetAddress: SITE.streetAddress,
      addressLocality: SITE.city,
      addressRegion: SITE.region,
      postalCode: SITE.postalCode,
      addressCountry: SITE.country,
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: SITE.geoLat,
      longitude: SITE.geoLng,
    },
    areaServed: ["Pasay City", "Mall of Asia Complex", "Metro Manila"],
    containedInPlace: {
      "@type": "Place",
      name: "SMDC Shore Residences",
      address: {
        "@type": "PostalAddress",
        streetAddress: SITE.streetAddress,
        addressLocality: SITE.city,
        addressRegion: SITE.region,
        postalCode: SITE.postalCode,
        addressCountry: SITE.country,
      },
    },
    amenityFeature: [
      { "@type": "LocationFeatureSpecification", name: "High-Speed WiFi", value: true },
      { "@type": "LocationFeatureSpecification", name: "Resort Swimming Pool Access", value: true },
      { "@type": "LocationFeatureSpecification", name: "Smart TV with Netflix", value: true },
      { "@type": "LocationFeatureSpecification", name: "Kitchenette", value: true },
      { "@type": "LocationFeatureSpecification", name: "Air Conditioning", value: true },
    ],
    sameAs: [SITE.facebookUrl, SITE.tiktokClean],
  };
}

function faqSchemaNode(faqs) {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

function breadcrumbNode(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function renderFaqAccordion(faqs, heading = "Frequently Asked Questions") {
  return `
    <div class="max-w-3xl mx-auto">
      <div class="text-center mb-8">
        <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-2">Good to Know</span>
        <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-midnight-navy mb-4 relative inline-block prime-border pb-3">
          ${escapeHtml(heading)}
        </h2>
      </div>
      <div id="faq-list" class="space-y-3">
        ${faqs
          .map(
            (item, idx) => `
          <details class="group bg-white rounded-2xl border border-brand-border overflow-hidden shadow-card" ${idx === 0 ? "open" : ""}>
            <summary class="flex items-center justify-between gap-4 px-5 py-4 cursor-pointer list-none font-semibold text-sm sm:text-base text-midnight-navy hover:bg-mist transition-colors">
              <span>${escapeHtml(item.q)}</span>
              <i class="fas fa-chevron-down text-xs text-prime-blue shrink-0 faq-chevron transition-transform duration-200" aria-hidden="true"></i>
            </summary>
            <div class="px-5 pb-4 text-sm text-brand-ink-secondary leading-relaxed border-t border-brand-border/70 pt-3">
              ${escapeHtml(item.a)}
            </div>
          </details>`
          )
          .join("\n")}
      </div>
    </div>`;
}

function renderHead({
  title,
  description,
  canonicalUrl,
  ogType = "website",
  robots = "index, follow, max-image-preview:large",
  preloadHero = false,
  includeTurnstile = false,
  jsonLdGraph = [],
}) {
  const schemaScript = jsonLdGraph.length
    ? `<script type="application/ld+json">\n${JSON.stringify(
        { "@context": "https://schema.org", "@graph": jsonLdGraph },
        null,
        2
      )}\n</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="en-PH">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="${escapeHtml(robots)}" />
  <meta name="theme-color" content="#142E4B" />
  <meta name="geo.region" content="PH-00" />
  <meta name="geo.placename" content="Pasay City" />
  <meta name="geo.position" content="${SITE.geoLat};${SITE.geoLng}" />
  <meta name="ICBM" content="${SITE.geoLat}, ${SITE.geoLng}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <link rel="alternate" hreflang="en-PH" href="${escapeHtml(canonicalUrl)}" />
  <link rel="alternate" hreflang="x-default" href="${escapeHtml(canonicalUrl)}" />

  <!-- Open Graph -->
  <meta property="og:site_name" content="${escapeHtml(SITE.name)}" />
  <meta property="og:locale" content="en_PH" />
  <meta property="og:type" content="${escapeHtml(ogType)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${SITE.ogImage}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="Manila Prime Staycation condo suites at Shore Residences, Pasay City near SM Mall of Asia" />

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${SITE.ogImage}" />

  ${schemaScript}

  <!-- Official studio-main brand favicons -->
  <link rel="icon" href="/brand/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/brand/favicon-32px.png" sizes="32x32" type="image/png" />
  <link rel="apple-touch-icon" href="/brand/favicon-180px.png" />
  ${preloadHero ? `<link rel="preload" as="image" href="/images/bedroom.webp" type="image/webp" fetchpriority="high" />` : ""}
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" />
  <link rel="stylesheet" href="/css/styles.css?v=3.7" />
  <!-- Non-blocking Font Awesome -->
  <link rel="preload" as="style" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" onload="this.onload=null;this.rel='stylesheet'" />
  <noscript><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" /></noscript>
  ${includeTurnstile ? `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : ""}
</head>`;
}

function renderNavbar(activeKey) {
  const linkClass = (key) =>
    key === activeKey
      ? "px-3.5 py-2 rounded-full bg-morning-blue text-prime-blue font-semibold transition-colors duration-200 whitespace-nowrap"
      : "px-3.5 py-2 rounded-full text-midnight-navy hover:bg-morning-blue/60 hover:text-prime-blue font-medium transition-colors duration-200 whitespace-nowrap";

  return `
  <header class="bg-white/90 backdrop-blur-md shadow-card border-b border-brand-border fixed top-0 inset-x-0 z-50 transition-all duration-200" id="navbar">
    <div class="container mx-auto h-[68px] flex items-center justify-between gap-4">
      <a href="/" class="flex items-center shrink-0 rounded-md" aria-label="Manila Prime Staycation — Home">
        <img src="/brand/horizontal-color.svg" alt="Manila Prime Staycation" width="208" height="54" class="h-10 sm:h-11 w-auto" />
      </a>

      <div class="hidden md:flex items-center gap-4 shrink-0">
        <nav aria-label="Primary navigation" class="flex items-center gap-2 text-sm">
          ${NAV_LINKS.map((l) => `<a href="${l.href}" class="${linkClass(l.key)}">${l.label}</a>`).join("\n          ")}
        </nav>
        <span class="h-5 w-px bg-brand-border" aria-hidden="true"></span>
        <a href="/book" class="btn-prime text-sm py-2.5 px-6 rounded-full shadow-sm whitespace-nowrap shrink-0">
          Book Now
        </a>
      </div>

      <button id="menu-toggle" type="button" aria-label="Toggle navigation menu" aria-expanded="false" aria-controls="mobile-menu" class="md:hidden text-midnight-navy p-2 rounded-lg hover:bg-morning-blue focus:outline-none cursor-pointer">
        <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path>
        </svg>
      </button>
    </div>

    <nav id="mobile-menu" aria-label="Mobile navigation" class="md:hidden hidden bg-white border-t border-brand-border px-4 py-3 shadow-card">
      <div class="flex flex-col gap-2 text-sm">
        ${NAV_LINKS.map((l) => `<a href="${l.href}" class="py-2 px-2 rounded-lg hover:bg-mist ${linkClass(l.key)}">${l.label}</a>`).join("\n        ")}
        <a href="/book" class="mt-2 btn-prime py-3 px-6 rounded-full text-center">
          Book Now
        </a>
      </div>
    </nav>
  </header>`;
}

function renderFooter() {
  return `
  <footer class="bg-midnight-navy text-white py-12 mt-auto">
    <div class="container mx-auto">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        <div>
          <a href="/" class="inline-block mb-4" aria-label="Manila Prime Staycation">
            <img src="/brand/horizontal-white.svg" alt="Manila Prime Staycation" width="208" height="54" class="h-11 w-auto" />
          </a>
          <p class="text-slate-300 text-sm leading-relaxed mb-5">
            Fully furnished condo staycations at SMDC Shore Residences, steps from SM Mall of Asia, MOA Arena, and SMX Convention Center.
          </p>
          <div class="flex items-center gap-3">
            <a href="${SITE.facebookUrl}" target="_blank" rel="noopener" aria-label="Manila Prime Staycation on Facebook" class="w-9 h-9 rounded-full bg-white/10 hover:bg-prime-blue text-white flex items-center justify-center transition-colors">
              <i class="fab fa-facebook-f text-sm" aria-hidden="true"></i>
            </a>
            <a href="${SITE.tiktokUrl}" target="_blank" rel="noopener" aria-label="Manila Prime Staycation on TikTok" class="w-9 h-9 rounded-full bg-white/10 hover:bg-prime-blue text-white flex items-center justify-center transition-colors">
              <i class="fab fa-tiktok text-sm" aria-hidden="true"></i>
            </a>
            <a href="${SITE.whatsappHref}" target="_blank" rel="noopener" aria-label="Message Manila Prime Staycation on WhatsApp" class="w-9 h-9 rounded-full bg-white/10 hover:bg-prime-blue text-white flex items-center justify-center transition-colors">
              <i class="fab fa-whatsapp text-sm" aria-hidden="true"></i>
            </a>
          </div>
        </div>

        <div>
          <h3 class="text-xs font-bold uppercase tracking-wider text-morning-blue mb-4">Explore</h3>
          <ul class="space-y-2.5 text-sm text-slate-300">
            <li><a href="/" class="hover:text-white transition-colors">Home</a></li>
            <li><a href="/units" class="hover:text-white transition-colors">Browse All Units</a></li>
            <li><a href="/book" class="hover:text-white transition-colors">Book Direct</a></li>
            <li><a href="/guide" class="hover:text-white transition-colors">Stay Guide &amp; Rules</a></li>
            <li><a href="/guide#faq" class="hover:text-white transition-colors">FAQs</a></li>
            <li><a href="/guide#contact" class="hover:text-white transition-colors">Contact Us</a></li>
            <li><a href="/my-booking" class="hover:text-white transition-colors">My Booking Portal</a></li>
          </ul>
        </div>

        <div>
          <h3 class="text-xs font-bold uppercase tracking-wider text-morning-blue mb-4">MOA &amp; Pasay Guides</h3>
          <ul class="space-y-2.5 text-sm text-slate-300">
            ${VENUE_PAGES.map(
              (v) => `<li><a href="/${v.slug}/" class="hover:text-white transition-colors">${escapeHtml(v.label)}</a></li>`
            ).join("\n            ")}
          </ul>
        </div>

        <div>
          <h3 class="text-xs font-bold uppercase tracking-wider text-morning-blue mb-4">Contact &amp; Location</h3>
          <ul class="space-y-2.5 text-sm text-slate-300">
            <li class="flex items-start gap-2.5">
              <i class="fas fa-map-marker-alt text-morning-blue mt-1 shrink-0" aria-hidden="true"></i>
              <a href="${SITE.mapsUrl}" target="_blank" rel="noopener" class="hover:text-white transition-colors">
                ${SITE.streetAddress}, ${SITE.city}, ${SITE.postalCode}
              </a>
            </li>
            <li class="flex items-center gap-2.5">
              <i class="fas fa-phone text-morning-blue shrink-0" aria-hidden="true"></i>
              <a href="tel:${SITE.phoneHref}" data-site="phone" class="hover:text-white transition-colors">${SITE.phoneDisplay}</a>
            </li>
            <li class="flex items-center gap-2.5">
              <i class="fas fa-envelope text-morning-blue shrink-0" aria-hidden="true"></i>
              <a href="mailto:${SITE.email}" data-site="email" class="hover:text-white transition-colors break-all">${SITE.email}</a>
            </li>
            <li class="flex items-center gap-2.5">
              <i class="fas fa-clock text-morning-blue shrink-0" aria-hidden="true"></i>
              <span>Check-in: <span data-site="checkin">${SITE.checkinLabel}</span> | Check-out: <span data-site="checkout">${SITE.checkoutLabel}</span></span>
            </li>
          </ul>
        </div>
      </div>
      <div class="border-t border-white/15 mt-10 pt-6 pb-16 md:pb-12 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-300">
        <span>&copy; 2026 Manila Prime Staycation. All rights reserved. Direct bookings at Shore Residences, Pasay City.</span>
        <nav aria-label="Legal policies" class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 md:pr-24">
          <a href="/terms/" class="hover:text-white transition-colors whitespace-nowrap">Terms of Service</a>
          <a href="/privacy/" class="hover:text-white transition-colors whitespace-nowrap">Privacy Policy</a>
          <a href="/refund-policy/" class="hover:text-white transition-colors whitespace-nowrap">Refund &amp; Cancellation</a>
        </nav>
      </div>
    </div>
  </footer>`;
}

function renderMobileBookBar(activeKey) {
  if (activeKey === "book") return "";
  return `
  <div class="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-brand-border px-4 py-2.5 flex items-center justify-between gap-3 shadow-card">
    <div class="min-w-0 leading-tight">
      <span class="text-[11px] text-brand-ink-secondary block">Direct Rates</span>
      <strong class="text-sm text-midnight-navy block truncate">Zero Service Fees</strong>
    </div>
    <a href="/book" class="btn-prime text-sm px-5 py-2.5 rounded-full shrink-0">
      Book Now
    </a>
  </div>`;
}

function renderShellScripts(extraInline = "") {
  return `
  <div id="mp-toast-container" class="mp-toast-container" aria-live="polite" aria-atomic="true"></div>

  <button id="scroll-to-top" type="button" class="scroll-to-top bg-white hover:bg-prime-blue hover:text-white text-midnight-navy border border-brand-border hover:border-prime-blue w-10 h-10 rounded-full flex items-center justify-center shadow-card cursor-pointer" title="Back to top" aria-label="Back to top">
    <i class="fas fa-chevron-up text-xs" aria-hidden="true"></i>
  </button>

  <script>
    window.mpToast = function (message, type) {
      var box = document.getElementById('mp-toast-container');
      if (!box) return;
      var el = document.createElement('div');
      el.className = 'mp-toast' + (type === 'success' ? ' mp-toast-success' : type === 'error' ? ' mp-toast-error' : '');
      el.setAttribute('role', type === 'error' ? 'alert' : 'status');
      el.textContent = message;
      box.appendChild(el);
      setTimeout(function () {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.2s ease';
        setTimeout(function () { el.remove(); }, 220);
      }, 3400);
    };

    (function () {
      var menuToggle = document.getElementById('menu-toggle');
      var mobileMenu = document.getElementById('mobile-menu');
      if (menuToggle && mobileMenu) {
        menuToggle.addEventListener('click', function () {
          var isHidden = mobileMenu.classList.toggle('hidden');
          menuToggle.setAttribute('aria-expanded', String(!isHidden));
        });
      }

      var scrollTopBtn = document.getElementById('scroll-to-top');
      if (scrollTopBtn) {
        window.addEventListener('scroll', function () {
          scrollTopBtn.classList.toggle('active', window.scrollY > 320);
        });
        scrollTopBtn.addEventListener('click', function () {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
    })();
    ${extraInline}
  </script>`;
}

function renderPage({ head, activeKey, body, scripts = [], extraInline = "" }) {
  const hasMobileBar = activeKey !== "book";
  return `${head}
<body class="font-sans text-midnight-navy bg-mist min-h-screen flex flex-col ${hasMobileBar ? "has-mobile-bar" : ""}">
  ${renderNavbar(activeKey)}
  <main class="flex-1 pt-[68px]">
    ${body}
  </main>
  ${renderFooter()}
  ${renderMobileBookBar(activeKey)}
  ${renderShellScripts(extraInline)}
  ${scripts.map((src) => `<script type="module" src="${src}"></script>`).join("\n  ")}
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// PAGE 1: HOME (/) — Short, high-converting coastal Prime Blue landing page
// ---------------------------------------------------------------------------
function buildHomePage() {
  const head = renderHead({
    title: "Manila Prime Staycation | Shore Residences Near MOA",
    description:
      "Furnished condo staycations at Shore Residences, Pasay City beside SM Mall of Asia & MOA Arena. Resort pools, fast WiFi, Netflix, and direct rates.",
    canonicalUrl: `${SITE.url}/`,
    preloadHero: true,
    jsonLdGraph: [
      {
        "@type": "WebSite",
        "@id": `${SITE.url}/#website`,
        url: `${SITE.url}/`,
        name: SITE.name,
        inLanguage: "en-PH",
      },
      lodgingBusinessNode(),
    ],
  });

  const body = `
    <!-- Hero Section -->
    <section class="relative py-8 md:py-12 bg-hero-mist border-b border-brand-border">
      <div class="container mx-auto">
        <div class="flex flex-col md:flex-row items-center gap-8 lg:gap-10">
          <div class="md:w-1/2">
            <span class="bg-morning-blue text-harbor-blue border border-brand-border px-3.5 py-1 rounded-full text-xs font-semibold mb-5 inline-flex items-center gap-1.5">
              <i class="fas fa-badge-check text-prime-blue" aria-hidden="true"></i>
              <span data-site="hero-badge">Direct Booking • Zero Service Fees</span>
            </span>
            <h1 data-site="hero-headline" class="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-midnight-navy leading-tight mb-5">
              Cozy Condo Staycations at Shore Residences
            </h1>
            <p data-site="hero-subtitle" class="text-base sm:text-lg text-brand-ink-secondary mb-6 leading-relaxed">
              Fully furnished suites beside <strong class="text-midnight-navy">SM Mall of Asia</strong> &amp; <strong class="text-midnight-navy">MOA Arena</strong> with resort pools, fast WiFi, Netflix, and a kitchenette — booked directly at better rates.
            </p>
            <div class="flex flex-wrap gap-2.5 mb-7 text-xs font-semibold text-harbor-blue">
              <span class="flex items-center gap-1.5 bg-white border border-brand-border rounded-full px-3 py-1.5 shadow-card"><i class="fas fa-person-walking text-prime-blue" aria-hidden="true"></i> 5–7 min to MOA &amp; Arena</span>
              <span class="flex items-center gap-1.5 bg-white border border-brand-border rounded-full px-3 py-1.5 shadow-card"><i class="fas fa-wifi text-prime-blue" aria-hidden="true"></i> Fast WiFi &amp; Netflix</span>
              <span class="flex items-center gap-1.5 bg-white border border-brand-border rounded-full px-3 py-1.5 shadow-card"><i class="fas fa-water-ladder text-prime-blue" aria-hidden="true"></i> Resort Pools</span>
            </div>
            <div class="flex flex-col sm:flex-row gap-3">
              <a href="/book" class="btn-prime text-sm py-3 px-8 rounded-full text-center shadow-card">
                Book Your Dates
              </a>
              <a href="/units" class="bg-white border border-brand-input-border text-midnight-navy hover:bg-morning-blue hover:border-prime-blue font-semibold text-sm py-3 px-8 rounded-full transition-colors text-center">
                Explore All Units
              </a>
            </div>
          </div>

          <div class="md:w-1/2 w-full">
            <div class="relative overflow-hidden rounded-2xl shadow-card-hover border border-brand-border bg-white" id="hero-carousel" role="region" aria-roledescription="carousel" aria-label="Shore Residences unit gallery">
              <div class="flex transition-transform duration-500 ease-in-out" id="carousel-track">
                <div class="min-w-full">
                  <img src="/images/bedroom.webp" alt="Cozy condo bedroom at Shore Residences Pasay near SM Mall of Asia" width="1000" height="750" loading="eager" fetchpriority="high" decoding="async" class="w-full aspect-[4/3] max-h-[500px] object-cover" />
                </div>
                <div class="min-w-full">
                  <img src="/images/living_room.webp" alt="Modern living area at Manila Prime Staycation Shore Residences" width="1000" height="750" loading="lazy" decoding="async" class="w-full aspect-[4/3] max-h-[500px] object-cover" />
                </div>
                <div class="min-w-full">
                  <img src="/images/aerial_view.webp" alt="Aerial view of Shore Residences resort swimming pool complex beside MOA" width="1000" height="750" loading="lazy" decoding="async" class="w-full aspect-[4/3] max-h-[500px] object-cover" />
                </div>
                <div class="min-w-full">
                  <img src="/images/kitchen.webp" alt="Condo kitchenette equipped for staycations near Mall of Asia" width="1000" height="750" loading="lazy" decoding="async" class="w-full aspect-[4/3] max-h-[500px] object-cover" />
                </div>
                <div class="min-w-full">
                  <img src="/images/table.webp" alt="Dining nook inside Manila Prime Staycation suite in Pasay City" width="1000" height="750" loading="lazy" decoding="async" class="w-full aspect-[4/3] max-h-[500px] object-cover" />
                </div>
              </div>
              <button type="button" id="carousel-prev" aria-label="Previous photo" class="absolute left-3 top-1/2 -translate-y-1/2 bg-white/90 hover:bg-white text-midnight-navy w-9 h-9 rounded-full flex items-center justify-center shadow-card cursor-pointer">
                <i class="fas fa-chevron-left text-xs" aria-hidden="true"></i>
              </button>
              <button type="button" id="carousel-next" aria-label="Next photo" class="absolute right-3 top-1/2 -translate-y-1/2 bg-white/90 hover:bg-white text-midnight-navy w-9 h-9 rounded-full flex items-center justify-center shadow-card cursor-pointer">
                <i class="fas fa-chevron-right text-xs" aria-hidden="true"></i>
              </button>
              <button type="button" id="carousel-pause" aria-label="Pause photo slideshow" aria-pressed="false" class="absolute top-3 right-3 bg-midnight-navy/75 hover:bg-midnight-navy text-white text-xs font-medium px-2.5 py-1 rounded-full flex items-center gap-1.5 backdrop-blur-sm cursor-pointer">
                <i id="carousel-pause-icon" class="fas fa-pause text-[10px]" aria-hidden="true"></i>
                <span id="carousel-pause-label">Pause</span>
              </button>
              <div class="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-midnight-navy/35 backdrop-blur-sm px-2.5 py-1.5 rounded-full" id="carousel-dots">
                ${[0, 1, 2, 3, 4]
                  .map(
                    (i) =>
                      `<button type="button" aria-label="Go to slide ${i + 1} of 5" class="carousel-dot w-2 h-2 rounded-full bg-white/60 cursor-pointer ${i === 0 ? "active" : ""}" data-slide="${i}"></button>`
                  )
                  .join("")}
              </div>
              <span id="carousel-status" class="sr-only" aria-live="polite">Slide 1 of 5</span>
            </div>
          </div>
        </div>

        <!-- Compact Quick Date Picker -> redirects to /book?checkin=...&checkout=...&adults=... -->
        <form id="quick-search-form" action="/book" method="get" class="mt-7 card-surface rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div class="lg:col-span-4 flex flex-col">
            <label for="qs-checkin" class="block text-xs font-semibold uppercase tracking-wider text-brand-ink-secondary mb-1.5 leading-4">Check-in</label>
            <input id="qs-checkin" name="checkin" type="date" class="block w-full h-11 rounded-xl border border-brand-input-border focus:border-prime-blue px-3 text-sm leading-none text-midnight-navy bg-white" />
          </div>
          <div class="lg:col-span-4 flex flex-col">
            <label for="qs-checkout" class="block text-xs font-semibold uppercase tracking-wider text-brand-ink-secondary mb-1.5 leading-4">Check-out</label>
            <input id="qs-checkout" name="checkout" type="date" class="block w-full h-11 rounded-xl border border-brand-input-border focus:border-prime-blue px-3 text-sm leading-none text-midnight-navy bg-white" />
          </div>
          <div class="lg:col-span-2 flex flex-col">
            <label for="qs-adults" class="block text-xs font-semibold uppercase tracking-wider text-brand-ink-secondary mb-1.5 leading-4">Guests</label>
            <select id="qs-adults" name="adults" class="block w-full h-11 rounded-xl border border-brand-input-border focus:border-prime-blue px-3 text-sm leading-none text-midnight-navy bg-white">
              <option value="1">1 Guest</option>
              <option value="2" selected>2 Guests</option>
              <option value="3">3 Guests</option>
              <option value="4">4 Guests</option>
              <option value="5">5 Guests</option>
              <option value="6">6 Guests</option>
            </select>
          </div>
          <div class="lg:col-span-2 flex flex-col">
            <button type="submit" class="w-full h-11 btn-prime text-sm rounded-xl whitespace-nowrap">
              Check Dates
            </button>
          </div>
        </form>
      </div>
    </section>

    <!-- 4 Authentic Highlights -->
    <section class="py-12 bg-white border-b border-brand-border">
      <div class="container mx-auto">
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          <div class="feature-card bg-mist rounded-2xl p-5 text-center border border-brand-border">
            <div class="bg-morning-blue w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-3">
              <i class="fas fa-location-dot text-prime-blue text-lg" aria-hidden="true"></i>
            </div>
            <h2 class="text-sm sm:text-base font-bold text-midnight-navy mb-1">5–7 Min Walk to MOA</h2>
            <p class="text-xs text-brand-ink-secondary">Steps to SM Mall of Asia, MOA Arena &amp; SMX</p>
          </div>
          <div class="feature-card bg-mist rounded-2xl p-5 text-center border border-brand-border">
            <div class="bg-emerald-50 w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-3">
              <i class="fas fa-tag text-emerald-700 text-lg" aria-hidden="true"></i>
            </div>
            <h2 class="text-sm sm:text-base font-bold text-midnight-navy mb-1">Best Direct Rate</h2>
            <p class="text-xs text-brand-ink-secondary">Zero Airbnb or platform service fees</p>
          </div>
          <div class="feature-card bg-mist rounded-2xl p-5 text-center border border-brand-border">
            <div class="bg-morning-blue w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-3">
              <i class="fas fa-water-ladder text-harbor-blue text-lg" aria-hidden="true"></i>
            </div>
            <h2 class="text-sm sm:text-base font-bold text-midnight-navy mb-1">Resort Pool &amp; WiFi</h2>
            <p class="text-xs text-brand-ink-secondary">Fresh linens, Smart TV Netflix &amp; kitchen</p>
          </div>
          <div class="feature-card bg-mist rounded-2xl p-5 text-center border border-brand-border">
            <div class="bg-morning-blue w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-3">
              <i class="fas fa-file-shield text-midnight-navy text-lg" aria-hidden="true"></i>
            </div>
            <h2 class="text-sm sm:text-base font-bold text-midnight-navy mb-1">Guest Portal Ready</h2>
            <p class="text-xs text-brand-ink-secondary">Track status, upload ID &amp; get your pass</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Featured Units Preview (Limit 3 -> /units for all) -->
    <section class="py-14 bg-mist">
      <div class="container mx-auto">
        <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-1">Featured Suites</span>
            <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-midnight-navy">Popular Condos at Shore Residences</h2>
          </div>
          <a href="/units" class="inline-flex items-center gap-2 text-sm font-semibold text-prime-blue hover:text-harbor-blue transition-colors shrink-0">
            View All Units <i class="fas fa-arrow-right text-xs" aria-hidden="true"></i>
          </a>
        </div>

        <div id="units-list" data-limit="3" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <article class="card-surface rounded-2xl p-6">
            <h3 class="font-bold text-lg text-midnight-navy mb-1">Shore 1 Residences</h3>
            <p class="text-sm text-brand-ink-secondary mb-3">Fully furnished studio suites close to Seaside Blvd, Mall of Asia, and resort pools.</p>
            <a href="/units" class="text-xs font-bold text-prime-blue hover:text-harbor-blue">View Units &rarr;</a>
          </article>
          <article class="card-surface rounded-2xl p-6">
            <h3 class="font-bold text-lg text-midnight-navy mb-1">Shore 2 Residences</h3>
            <p class="text-sm text-brand-ink-secondary mb-3">Cozy suites with fast WiFi, Netflix, and kitchenette near SMX Convention Center.</p>
            <a href="/units" class="text-xs font-bold text-prime-blue hover:text-harbor-blue">View Units &rarr;</a>
          </article>
          <article class="card-surface rounded-2xl p-6">
            <h3 class="font-bold text-lg text-midnight-navy mb-1">Shore 3 Residences</h3>
            <p class="text-sm text-brand-ink-secondary mb-3">Modern staycation suites with easy access to MOA Arena concerts and dining.</p>
            <a href="/units" class="text-xs font-bold text-prime-blue hover:text-harbor-blue">View Units &rarr;</a>
          </article>
        </div>
      </div>
    </section>

    <!-- Venue Guides Internal Link Strip -->
    <section class="py-12 bg-white border-y border-brand-border">
      <div class="container mx-auto">
        <div class="text-center mb-8">
          <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-1">Plan Your Trip</span>
          <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-midnight-navy">Where Are You Heading in Pasay?</h2>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          ${VENUE_PAGES.map(
            (v) => `
          <a href="/${v.slug}/" class="group card-surface rounded-2xl hover:border-prime-blue p-5 transition-all hover:shadow-card-hover flex flex-col justify-between">
            <div>
              <div class="w-10 h-10 rounded-xl bg-morning-blue flex items-center justify-center mb-3 group-hover:bg-prime-blue transition-colors">
                <i class="fas ${v.icon} text-prime-blue group-hover:text-white transition-colors" aria-hidden="true"></i>
              </div>
              <h3 class="font-bold text-midnight-navy text-sm sm:text-base mb-1">${escapeHtml(v.label)}</h3>
              <p class="text-xs text-brand-ink-secondary leading-relaxed">${escapeHtml(v.shortDesc)}</p>
            </div>
            <span class="mt-4 text-xs font-semibold text-prime-blue inline-flex items-center gap-1">Read guide <i class="fas fa-arrow-right text-[10px]" aria-hidden="true"></i></span>
          </a>`
          ).join("")}
        </div>
      </div>
    </section>

    <!-- Final CTA + Facebook Banner -->
    <section class="py-12 bg-mist">
      <div class="container mx-auto space-y-5">
        <div class="rounded-2xl prime-gradient text-white p-7 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 shadow-card-hover">
          <div class="text-center md:text-left">
            <h2 class="text-2xl sm:text-3xl font-bold tracking-tight mb-2">Ready for Your MOA Staycation?</h2>
            <p class="text-sm text-morning-blue">Check live dates, view transparent direct pricing, and hold your unit in minutes.</p>
          </div>
          <div class="flex flex-wrap justify-center gap-3 shrink-0">
            <a href="/book" class="bg-white hover:bg-morning-blue text-midnight-navy font-bold py-3 px-7 rounded-full text-sm transition-colors">
              Book Direct Now
            </a>
            <a href="/guide" class="border border-white/40 hover:border-white hover:bg-white/10 text-white font-semibold py-3 px-6 rounded-full text-sm transition-colors">
              Read Stay Guide
            </a>
          </div>
        </div>

        <a href="${SITE.facebookUrl}" target="_blank" rel="noopener" class="block">
          <div class="card-surface rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 hover:border-prime-blue transition-colors">
            <div class="flex items-center gap-4">
              <div class="bg-morning-blue text-prime-blue rounded-full w-11 h-11 flex items-center justify-center shrink-0">
                <i class="fab fa-facebook-f text-lg" aria-hidden="true"></i>
              </div>
              <div>
                <h3 class="font-bold text-midnight-navy text-base sm:text-lg leading-tight">Follow Manila Prime Staycation</h3>
                <p class="text-brand-ink-secondary text-xs sm:text-sm">Updates, promos, and guest highlights on Facebook.</p>
              </div>
            </div>
            <span class="bg-morning-blue hover:bg-prime-blue text-harbor-blue hover:text-white font-semibold text-sm py-2 px-5 rounded-full shrink-0 inline-flex items-center gap-2 transition-colors">
              Visit Page <i class="fas fa-external-link-alt text-xs" aria-hidden="true"></i>
            </span>
          </div>
        </a>
      </div>
    </section>
  `;

  const extraInline = `
    (function () {
      var carousel = document.getElementById('hero-carousel');
      var track = document.getElementById('carousel-track');
      var dots = document.querySelectorAll('#carousel-dots .carousel-dot');
      var prev = document.getElementById('carousel-prev');
      var next = document.getElementById('carousel-next');
      var pauseBtn = document.getElementById('carousel-pause');
      var pauseIcon = document.getElementById('carousel-pause-icon');
      var pauseLabel = document.getElementById('carousel-pause-label');
      var status = document.getElementById('carousel-status');

      if (carousel && track && dots.length) {
        var idx = 0;
        var total = dots.length;
        var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var paused = reducedMotion;
        var hovered = false;
        var focused = false;

        function go(n) {
          idx = (n + total) % total;
          track.style.transform = 'translateX(-' + (idx * 100) + '%)';
          dots.forEach(function (d, i) { d.classList.toggle('active', i === idx); });
          if (status) status.textContent = 'Slide ' + (idx + 1) + ' of ' + total;
        }
        function updatePauseUi() {
          if (!pauseBtn) return;
          pauseBtn.setAttribute('aria-pressed', String(paused));
          pauseBtn.setAttribute('aria-label', paused ? 'Play photo slideshow' : 'Pause photo slideshow');
          if (pauseIcon) pauseIcon.className = paused ? 'fas fa-play text-[10px]' : 'fas fa-pause text-[10px]';
          if (pauseLabel) pauseLabel.textContent = paused ? 'Play' : 'Pause';
        }
        updatePauseUi();

        if (prev) prev.addEventListener('click', function () { go(idx - 1); });
        if (next) next.addEventListener('click', function () { go(idx + 1); });
        dots.forEach(function (d) {
          d.addEventListener('click', function () { go(parseInt(d.dataset.slide || '0', 10)); });
        });
        if (pauseBtn) {
          pauseBtn.addEventListener('click', function () {
            paused = !paused;
            updatePauseUi();
          });
        }
        carousel.addEventListener('mouseenter', function () { hovered = true; });
        carousel.addEventListener('mouseleave', function () { hovered = false; });
        carousel.addEventListener('focusin', function () { focused = true; });
        carousel.addEventListener('focusout', function () { focused = false; });
        setInterval(function () {
          if (!paused && !hovered && !focused) go(idx + 1);
        }, 5500);
      }

      var ci = document.getElementById('qs-checkin');
      var co = document.getElementById('qs-checkout');
      if (ci && co) {
        var today = new Date();
        var tomorrow = new Date(today.getTime() + 86400000);
        var fmt = function (d) { return d.toISOString().split('T')[0]; };
        ci.min = fmt(today);
        co.min = fmt(tomorrow);
        ci.addEventListener('change', function () {
          if (ci.value) {
            var nextDay = new Date(ci.value + 'T00:00:00Z');
            nextDay.setUTCDate(nextDay.getUTCDate() + 1);
            co.min = fmt(nextDay);
            if (co.value && co.value <= ci.value) co.value = fmt(nextDay);
          }
        });
      }
    })();
  `;

  return renderPage({
    head,
    activeKey: "home",
    body,
    extraInline,
    scripts: ["/js/firebase-app.js?v=4.3", "/js/units.js?v=4.1", "/js/site-content.js?v=1.0", "/js/ai-chat.js?v=4.1"],
  });
}

// ---------------------------------------------------------------------------
// PAGE 2: UNITS (/units)
// ---------------------------------------------------------------------------
function buildUnitsPage() {
  const head = renderHead({
    title: "All Condo Units | Manila Prime Staycation — Shore Residences",
    description:
      "Browse furnished studio condos at Shore 1, 2, and 3 Residences beside SM Mall of Asia, Pasay City. Compare nightly direct rates and amenities.",
    canonicalUrl: `${SITE.url}/units`,
    jsonLdGraph: [
      lodgingBusinessNode(),
      breadcrumbNode([
        { name: "Home", url: `${SITE.url}/` },
        { name: "Units", url: `${SITE.url}/units` },
      ]),
    ],
  });

  const body = `
    <section class="py-10 bg-hero-mist border-b border-brand-border">
      <div class="container mx-auto text-center max-w-2xl">
        <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-2">Available Condos</span>
        <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-midnight-navy mb-3">Our Units at Shore Residences</h1>
        <p class="text-sm sm:text-base text-brand-ink-secondary">
          Fresh hotel-grade linens, fast WiFi, Netflix, kitchenette, and resort pool access — steps from SM Mall of Asia and MOA Arena.
        </p>
      </div>
    </section>

    <section class="py-12 bg-mist">
      <div class="container mx-auto">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-brand-border pb-4">
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="tower-filter-btn px-4 py-2 rounded-full text-xs font-bold transition-all bg-midnight-navy text-white shadow-sm whitespace-nowrap cursor-pointer" data-filter="all">
              All Condos
            </button>
            <button type="button" class="tower-filter-btn px-4 py-2 rounded-full text-xs font-semibold transition-all bg-morning-blue text-harbor-blue hover:bg-prime-blue hover:text-white whitespace-nowrap cursor-pointer" data-filter="Shore 1">
              Shore 1
            </button>
            <button type="button" class="tower-filter-btn px-4 py-2 rounded-full text-xs font-semibold transition-all bg-morning-blue text-harbor-blue hover:bg-prime-blue hover:text-white whitespace-nowrap cursor-pointer" data-filter="Shore 2">
              Shore 2
            </button>
            <button type="button" class="tower-filter-btn px-4 py-2 rounded-full text-xs font-semibold transition-all bg-morning-blue text-harbor-blue hover:bg-prime-blue hover:text-white whitespace-nowrap cursor-pointer" data-filter="Shore 3">
              Shore 3
            </button>
          </div>
          <div class="text-xs text-brand-ink-secondary shrink-0 font-medium">
            Showing <span id="shown-count" class="font-bold text-midnight-navy">0</span> of <span id="total-count" class="font-bold text-midnight-navy">0</span> active units
          </div>
        </div>

        <div id="units-list" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <article class="card-surface rounded-2xl p-6">
            <h2 class="font-bold text-lg text-midnight-navy mb-2">Shore 1 Residences Condos</h2>
            <p class="text-sm text-brand-ink-secondary">Furnished studio suites near Seaside Blvd and Mall of Asia.</p>
          </article>
          <article class="card-surface rounded-2xl p-6">
            <h2 class="font-bold text-lg text-midnight-navy mb-2">Shore 2 Residences Condos</h2>
            <p class="text-sm text-brand-ink-secondary">Cozy staycation suites close to SMX Convention Center and pools.</p>
          </article>
          <article class="card-surface rounded-2xl p-6">
            <h2 class="font-bold text-lg text-midnight-navy mb-2">Shore 3 Residences Condos</h2>
            <p class="text-sm text-brand-ink-secondary">Modern suites ideal for MOA Arena concerts and weekend getaways.</p>
          </article>
        </div>

        <div class="mt-12 card-surface rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h2 class="font-bold text-midnight-navy">Not sure which tower or dates fit best?</h2>
            <p class="text-xs sm:text-sm text-brand-ink-secondary">Read our Shore Residences comparison guide or open the live booking calendar.</p>
          </div>
          <div class="flex flex-wrap gap-3 shrink-0">
            <a href="/shore-residences-pasay/" class="px-5 py-2.5 rounded-full border border-brand-input-border text-xs font-bold text-midnight-navy hover:bg-morning-blue hover:border-prime-blue transition-colors">Compare Towers</a>
            <a href="/book" class="px-5 py-2.5 rounded-full btn-prime text-xs">Check Availability</a>
          </div>
        </div>
      </div>
    </section>
  `;

  return renderPage({
    head,
    activeKey: "units",
    body,
    scripts: ["/js/firebase-app.js?v=4.3", "/js/units.js?v=4.1", "/js/site-content.js?v=1.0", "/js/ai-chat.js?v=4.1"],
  });
}

// ---------------------------------------------------------------------------
// PAGE 3: BOOK (/book)
// ---------------------------------------------------------------------------
function buildBookPage() {
  const head = renderHead({
    title: "Book Direct | Manila Prime Staycation — Live Availability",
    description:
      "Reserve your Shore Residences condo directly with live availability, transparent pricing, zero platform service fees, and instant confirmation.",
    canonicalUrl: `${SITE.url}/book`,
    includeTurnstile: true,
    jsonLdGraph: [
      breadcrumbNode([
        { name: "Home", url: `${SITE.url}/` },
        { name: "Book Direct", url: `${SITE.url}/book` },
      ]),
    ],
  });

  const body = `
    <section id="booking" class="py-10 sm:py-14 bg-mist">
      <div class="container mx-auto">
        <div class="text-center mb-8 max-w-2xl mx-auto">
          <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-2">Direct Reservation</span>
          <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-midnight-navy mb-3">Reserve Your Stay</h1>
          <p class="text-sm sm:text-base text-brand-ink-secondary">
            Select your unit and dates on the live calendar below. Direct rates include zero Airbnb service fees.
          </p>
        </div>

        <div id="event-banner" class="hidden max-w-5xl mx-auto mb-4 bg-morning-blue border border-prime-blue/30 rounded-2xl px-4 py-3 text-xs sm:text-sm text-midnight-navy flex items-center justify-between gap-3">
          <span><i class="fas fa-calendar-check text-prime-blue mr-1.5" aria-hidden="true"></i> <strong id="event-banner-text">Event dates pre-filled</strong></span>
          <a href="/book" class="text-xs font-semibold text-harbor-blue underline shrink-0">Clear</a>
        </div>

        <!-- Visual 3-Step Booking Progress Stepper -->
        <ol id="booking-stepper" aria-label="Booking progress" class="max-w-2xl mx-auto mb-7 grid grid-cols-3 gap-2 text-xs">
          <li data-step="1" class="flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-full bg-prime-blue text-white font-bold shadow-card">
            <span class="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[11px] shrink-0">1</span>
            <span class="sm:hidden">Dates</span>
            <span class="hidden sm:inline truncate">Dates &amp; Details</span>
          </li>
          <li data-step="2" class="flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-full bg-white border border-brand-border text-brand-ink-secondary font-semibold">
            <span class="w-5 h-5 rounded-full bg-mist flex items-center justify-center text-[11px] shrink-0">2</span>
            <span class="sm:hidden">Pay</span>
            <span class="hidden sm:inline truncate">Payment</span>
          </li>
          <li data-step="3" class="flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-full bg-white border border-brand-border text-brand-ink-secondary font-semibold">
            <span class="w-5 h-5 rounded-full bg-mist flex items-center justify-center text-[11px] shrink-0">3</span>
            <span class="sm:hidden">Done</span>
            <span class="hidden sm:inline truncate">Confirmed</span>
          </li>
        </ol>

        <!-- Smart Multi-Unit Availability Strip (populated when ?checkin=&checkout= passed) -->
        <div id="availability-strip" class="hidden max-w-5xl mx-auto mb-5 card-surface rounded-2xl p-4 space-y-2.5"></div>

        <div class="max-w-5xl mx-auto">
          <!-- STEP 1: CALENDAR & BOOKING FORM -->
          <div id="booking-step-form" class="card-surface rounded-3xl overflow-hidden">
            <form id="direct-booking-form" novalidate>
              <!-- Accessible Inline Error Summary (replaces alert()) -->
              <div id="booking-error-summary" role="alert" tabindex="-1" class="hidden mx-6 sm:mx-8 mt-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm font-medium flex items-start gap-2.5">
                <i class="fas fa-circle-exclamation text-red-600 mt-0.5 shrink-0" aria-hidden="true"></i>
                <span id="booking-error-text"></span>
              </div>
              <div class="grid grid-cols-1 lg:grid-cols-12">

                <!-- Left: Unit & Live Availability Calendar -->
                <div class="lg:col-span-7 p-6 sm:p-8 border-b lg:border-b-0 lg:border-r border-brand-border relative">
                  <div id="cal-loading-overlay" class="absolute inset-0 bg-white/85 backdrop-blur-sm z-20 flex items-center justify-center hidden">
                    <div class="text-center">
                      <div class="inline-block animate-spin rounded-full h-8 w-8 border-4 border-prime-blue border-t-transparent"></div>
                      <p class="text-xs text-brand-ink-secondary font-semibold mt-2">Checking Live Dates...</p>
                    </div>
                  </div>

                  <div class="mb-6">
                    <label for="booking-unit-select" class="block text-xs font-bold text-midnight-navy uppercase tracking-wider mb-2">1. Select Unit</label>
                    <div class="relative">
                      <select id="booking-unit-select" class="w-full bg-mist border border-brand-input-border focus:border-prime-blue focus:bg-white rounded-xl px-4 py-3 text-sm font-semibold text-midnight-navy appearance-none cursor-pointer">
                      </select>
                      <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-brand-ink-secondary">
                        <i class="fas fa-chevron-down text-xs" aria-hidden="true"></i>
                      </div>
                    </div>
                    <div class="flex items-center justify-between mt-2 text-xs text-brand-ink-secondary">
                      <span id="cal-selected-unit-name" class="font-medium text-midnight-navy truncate mr-2">Select a unit</span>
                      <span id="cal-selected-unit-rate" class="font-bold text-prime-blue shrink-0">—</span>
                    </div>
                    <!-- Selected Unit Thumbnail Preview -->
                    <div id="selected-unit-preview" class="hidden mt-3 p-2.5 bg-mist rounded-xl border border-brand-border flex items-center gap-3">
                      <img id="selected-unit-thumb" src="/images/living_room.webp" alt="" width="72" height="54" class="w-18 h-14 object-cover rounded-lg border border-brand-border shrink-0" />
                      <div class="min-w-0 flex-1 leading-snug">
                        <div id="selected-unit-preview-title" class="text-xs font-bold text-midnight-navy truncate">—</div>
                        <div id="selected-unit-preview-meta" class="text-[11px] text-brand-ink-secondary truncate">—</div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                      <div>
                        <div class="flex items-center gap-2">
                          <span class="block text-xs font-bold text-midnight-navy uppercase tracking-wider">2. Select Dates</span>
                          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                            <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Live
                          </span>
                        </div>
                        <span class="text-xs text-brand-ink-secondary">Click Check-in, then Check-out · <span id="cal-last-synced" class="text-midnight-navy/70">Checking live dates...</span></span>
                      </div>
                      <div class="flex items-center justify-between sm:justify-end gap-2">
                        <button type="button" id="cal-prev-month" aria-label="Previous month" class="w-8 h-8 rounded-full border border-brand-border hover:border-prime-blue hover:bg-morning-blue flex items-center justify-center text-xs text-midnight-navy cursor-pointer">
                          <i class="fas fa-chevron-left" aria-hidden="true"></i>
                        </button>
                        <span id="cal-month-title" class="text-sm font-bold text-midnight-navy min-w-[130px] text-center">Loading...</span>
                        <button type="button" id="cal-next-month" aria-label="Next month" class="w-8 h-8 rounded-full border border-brand-border hover:border-prime-blue hover:bg-morning-blue flex items-center justify-center text-xs text-midnight-navy cursor-pointer">
                          <i class="fas fa-chevron-right" aria-hidden="true"></i>
                        </button>
                      </div>
                    </div>

                    <div class="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-brand-ink-secondary uppercase mb-2">
                      <div>Sun</div><div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div>
                    </div>

                    <div id="cal-days-grid" class="grid grid-cols-7 gap-1.5 sm:gap-2"></div>

                    <div class="flex flex-wrap items-center justify-center gap-4 mt-4 pt-3 border-t border-brand-border text-[11px] text-brand-ink-secondary">
                      <div class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-white border border-brand-input-border"></span> Available</div>
                      <div class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-red-100 border border-red-300"></span> Booked</div>
                      <div class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-slate-200 border border-dashed border-slate-400"></span> Unavailable</div>
                      <div class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-prime-blue"></span> Selected</div>
                    </div>
                  </div>
                </div>

                <!-- Right: Guest Details & Price Summary -->
                <div class="lg:col-span-5 p-6 sm:p-8 bg-mist/60 flex flex-col justify-between">
                  <div>
                    <span class="block text-xs font-bold text-midnight-navy uppercase tracking-wider mb-3">3. Guest Details</span>
                    <div class="space-y-3">
                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input type="text" id="booking-first-name" required placeholder="First Name *" class="w-full h-10 bg-white border border-brand-input-border focus:border-prime-blue rounded-xl px-3.5 text-xs text-midnight-navy" />
                        <input type="text" id="booking-last-name" required placeholder="Last Name *" class="w-full h-10 bg-white border border-brand-input-border focus:border-prime-blue rounded-xl px-3.5 text-xs text-midnight-navy" />
                      </div>
                      <input type="email" id="booking-email" required placeholder="Email Address *" class="w-full h-10 bg-white border border-brand-input-border focus:border-prime-blue rounded-xl px-3.5 text-xs text-midnight-navy" />
                      <input type="tel" id="booking-phone" required placeholder="Mobile / GCash No. (e.g. 0917XXXXXXX) *" class="w-full h-10 bg-white border border-brand-input-border focus:border-prime-blue rounded-xl px-3.5 text-xs text-midnight-navy" />

                      <div class="p-3 bg-white rounded-xl border border-brand-border space-y-2.5">
                        <div class="flex items-center justify-between gap-2">
                          <div>
                            <span class="block text-[11px] font-bold text-midnight-navy">Additional Guests</span>
                            <span id="booking-pax-summary" class="block text-[10px] text-brand-ink-secondary">Named guests: 1 (booker)</span>
                          </div>
                          <button type="button" id="add-guest-btn" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-morning-blue hover:bg-prime-blue text-harbor-blue hover:text-white text-[11px] font-bold transition-colors cursor-pointer">
                            <i class="fas fa-user-plus text-[10px]" aria-hidden="true"></i> Add Guest
                          </button>
                        </div>
                        <div id="additional-guests-list" class="space-y-2"></div>
                      </div>

                      <div class="grid grid-cols-2 gap-3">
                        <div>
                          <label for="booking-adults" class="block text-[10px] text-brand-ink-secondary font-semibold mb-1">Adults (Age 13+)</label>
                          <input type="number" id="booking-adults" min="1" max="15" value="2" class="w-full h-10 bg-white border border-brand-input-border focus:border-prime-blue rounded-xl px-3 text-xs text-midnight-navy" />
                        </div>
                        <div>
                          <label for="booking-children" class="block text-[10px] text-brand-ink-secondary font-semibold mb-1">Children (Age 0-12)</label>
                          <input type="number" id="booking-children" min="0" max="10" value="0" class="w-full h-10 bg-white border border-brand-input-border focus:border-prime-blue rounded-xl px-3 text-xs text-midnight-navy" />
                        </div>
                      </div>

                      <textarea id="booking-requests" rows="2" placeholder="Special requests (optional: arrival time, etc.)" class="w-full bg-white border border-brand-input-border focus:border-prime-blue rounded-xl px-3.5 py-2 text-xs text-midnight-navy"></textarea>
                    </div>

                    <div id="booking-summary-box" class="mt-5 p-4 bg-white rounded-2xl border border-brand-border shadow-card space-y-2 hidden">
                      <div class="flex items-center justify-between text-xs text-brand-ink-secondary"><span>Check-in:</span><strong id="summary-checkin" class="text-midnight-navy">-</strong></div>
                      <div class="flex items-center justify-between text-xs text-brand-ink-secondary"><span>Check-out:</span><strong id="summary-checkout" class="text-midnight-navy">-</strong></div>
                      <div class="flex items-center justify-between text-xs text-brand-ink-secondary"><span>Stay Duration:</span><span id="summary-nights" class="font-semibold text-midnight-navy">0 nights</span></div>
                      <div class="flex items-center justify-between text-xs text-brand-ink-secondary"><span>Base Rate:</span><span id="summary-base-rate" class="font-semibold text-midnight-navy">₱0</span></div>
                      <div class="flex items-center justify-between text-xs text-brand-ink-secondary"><span>Extra Guests:</span><span id="summary-extra-guests" class="font-semibold text-midnight-navy">₱0</span></div>
                      <div class="pt-2 border-t border-brand-border flex items-center justify-between text-sm">
                        <strong class="text-midnight-navy">Total Amount:</strong>
                        <strong id="summary-total-amount" class="text-lg font-bold text-midnight-navy">₱0</strong>
                      </div>
                    </div>
                  </div>

                  <div class="mt-6">
                    <!-- TODO: Replace always-pass Cloudflare Turnstile test key with production Site Key -->
                    <div class="relative z-0 overflow-hidden mb-3 flex justify-center">
                      <div class="cf-turnstile" data-sitekey="${SITE.turnstileSiteKey}" data-theme="light"></div>
                    </div>
                    <button type="submit" id="submit-booking-btn" class="w-full btn-prime py-3.5 px-6 rounded-xl text-sm flex items-center justify-center gap-2 shadow-card">
                      <span>Continue to Payment</span>
                      <i class="fas fa-arrow-right text-xs" aria-hidden="true"></i>
                    </button>
                    <p class="text-[11px] text-brand-ink-secondary text-center mt-2 flex items-center justify-center gap-1">
                      <i class="fas fa-shield-alt text-emerald-600" aria-hidden="true"></i> Direct rate • Double-booking protection
                    </p>
                    <p class="text-[11px] text-brand-ink-secondary text-center mt-1.5 leading-snug">
                      By continuing, you agree to our
                      <a href="/terms/" class="underline hover:text-prime-blue">Terms</a>,
                      <a href="/privacy/" class="underline hover:text-prime-blue">Privacy Policy</a>, and
                      <a href="/refund-policy/" class="underline hover:text-prime-blue">Refund Policy</a>.
                    </p>
                  </div>
                </div>
              </div>
            </form>
          </div>

          <!-- STEP 2: PAYMENT INSTRUCTIONS -->
          <div id="booking-step-payment" class="card-surface rounded-3xl p-6 sm:p-10 max-w-2xl mx-auto hidden">
            <div class="text-center mb-6">
              <span class="bg-morning-blue text-harbor-blue font-bold text-xs px-3 py-1 rounded-full uppercase">Step 2: Send Payment</span>
              <h2 class="text-2xl font-bold text-midnight-navy mt-2">Send Payment to Confirm</h2>
              <p class="text-xs text-brand-ink-secondary mt-1">Your reservation is held for 30 minutes while we wait for your payment.</p>
            </div>

            <div class="p-4 sm:p-5 bg-mist rounded-2xl mb-6 border border-brand-border space-y-3 text-xs">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                <div>
                  <span class="text-brand-ink-secondary block mb-0.5">Booking Code</span>
                  <div class="flex items-center gap-2">
                    <span id="payment-booking-ref" class="font-mono font-bold text-sm text-midnight-navy whitespace-nowrap">MP-XXXXXX</span>
                    <button type="button" id="copy-booking-ref-btn" aria-label="Copy booking code" class="px-2 py-0.5 rounded-md border border-brand-input-border bg-white text-[10px] font-semibold text-midnight-navy hover:bg-morning-blue shrink-0 cursor-pointer">Copy</button>
                  </div>
                </div>
                <div>
                  <span class="text-brand-ink-secondary block mb-0.5">Unit</span>
                  <span id="payment-unit-name" class="font-semibold text-midnight-navy block">Shore 1</span>
                </div>
                <div>
                  <span class="text-brand-ink-secondary block mb-0.5">Dates</span>
                  <span id="payment-dates" class="font-semibold text-midnight-navy block">Dates</span>
                </div>
              </div>
              <div class="pt-3 border-t border-brand-border flex items-center justify-between gap-4">
                <div>
                  <span class="text-brand-ink-secondary block">Verified Paid</span>
                  <span id="payment-paid-amount" class="font-bold text-sm text-emerald-700">₱0</span>
                </div>
                <div class="text-right">
                  <span class="text-brand-ink-secondary block">Remaining Balance</span>
                  <span id="payment-total-amount" class="font-bold text-lg text-prime-blue leading-tight">₱0</span>
                </div>
              </div>
            </div>

            <!-- Accessible Inline Error Summary for Step 2 -->
            <div id="payment-error-summary" role="alert" tabindex="-1" class="hidden mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-start gap-2">
              <i class="fas fa-circle-exclamation text-red-600 mt-0.5 shrink-0" aria-hidden="true"></i>
              <span id="payment-error-text"></span>
            </div>

            <div class="mb-4">
              <span class="block text-xs font-bold text-midnight-navy uppercase tracking-wider mb-2">Select Mode of Payment</span>
              <div id="mop-tabs-container" class="grid grid-cols-2 sm:grid-cols-3 gap-3"></div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center p-6 bg-morning-blue/50 rounded-2xl border border-brand-border mb-6">
              <div class="text-center">
                <div class="w-44 h-44 bg-white p-2 rounded-2xl shadow-card border border-brand-border mx-auto mb-2 flex items-center justify-center">
                  <img id="display-payment-qr-img" src="/brand/app-icon-512px.png" alt="Payment QR Code" class="max-w-full max-h-full object-contain rounded-lg" />
                </div>
                <span id="display-qr-caption" class="text-[11px] font-bold text-midnight-navy uppercase tracking-wider block">Scan GCash QR Code</span>
              </div>
              <div class="space-y-3 text-xs">
                <div><span id="display-mop-label" class="text-brand-ink-secondary block">GCash Account Name:</span><strong class="text-midnight-navy text-sm" id="display-gcash-name">Manila Prime Staycation</strong></div>
                <div>
                  <span id="display-number-label" class="text-brand-ink-secondary block">GCash Number:</span>
                  <div class="flex items-center gap-2 mt-0.5">
                    <strong class="text-midnight-navy text-sm font-mono" id="display-gcash-number">09850600545</strong>
                    <button type="button" id="copy-account-number-btn" class="px-2 py-0.5 rounded-md border border-brand-input-border bg-white text-[10px] font-semibold text-midnight-navy hover:bg-morning-blue cursor-pointer">Copy</button>
                  </div>
                </div>
                <div class="pt-2 border-t border-brand-border">
                  <span class="text-brand-ink-secondary block">Security Deposit:</span>
                  <span data-site="deposit-note" class="text-midnight-navy font-medium">₱1,000 refundable security deposit payable upon check-in.</span>
                </div>
              </div>
            </div>

            <form id="payment-proof-form" class="space-y-4">
              <input type="hidden" id="payment-booking-id" />
              <div>
                <label for="payment-ref-number" class="block text-xs font-bold text-midnight-navy mb-1">Transaction Reference Number *</label>
                <input type="text" id="payment-ref-number" required placeholder="e.g. 901234567890" class="w-full bg-mist border border-brand-input-border focus:border-prime-blue focus:bg-white rounded-xl px-4 py-2.5 text-sm font-mono" />
              </div>
              <div>
                <label for="payment-receipt-file" class="block text-xs font-bold text-midnight-navy mb-1">Upload Screenshot Proof of Payment (Required) *</label>
                <input type="file" id="payment-receipt-file" accept="image/*" required class="w-full text-xs text-brand-ink-secondary file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-prime-blue file:text-white hover:file:bg-harbor-blue cursor-pointer" />
                <div id="payment-receipt-preview-box" class="mt-3 hidden flex items-center gap-3 p-2.5 bg-mist rounded-xl border border-brand-border">
                  <img id="payment-receipt-preview-img" src="" alt="Receipt preview" class="w-12 h-12 rounded-lg object-cover border border-brand-border" />
                  <span class="text-xs font-semibold text-emerald-700">Screenshot attached and ready to upload</span>
                </div>
              </div>
              <button type="submit" id="submit-proof-btn" class="w-full btn-prime py-3.5 rounded-xl text-sm mt-3">
                Submit Payment Proof
              </button>
            </form>
          </div>

          <!-- STEP 3: SUCCESS CONFIRMATION -->
          <div id="booking-step-success" class="card-surface rounded-3xl p-8 sm:p-12 max-w-xl mx-auto text-center hidden">
            <div class="w-20 h-20 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center text-4xl mx-auto mb-4 shadow-sm">
              <i class="fas fa-check" aria-hidden="true"></i>
            </div>
            <span class="text-xs font-bold uppercase text-emerald-700 tracking-wider">Reservation Received</span>
            <h2 class="text-2xl font-bold text-midnight-navy mt-1 mb-3">You're All Set!</h2>
            <p class="text-sm text-brand-ink-secondary leading-relaxed mb-6">
              Salamat for booking with Manila Prime Staycation! Our staff is verifying your payment reference and will send your official check-in pass within 15–30 minutes.
            </p>
            <div class="p-4 bg-morning-blue/60 border border-prime-blue/30 rounded-2xl mb-4 flex items-center justify-between gap-3">
              <div class="text-left">
                <span class="text-[11px] font-semibold uppercase tracking-wider text-harbor-blue block">Your Booking Code</span>
                <strong id="success-booking-ref" class="font-mono text-lg text-midnight-navy tracking-wider">MP-XXXXXX</strong>
              </div>
              <span class="text-[11px] text-harbor-blue text-right">Save this code for<br/>My Booking portal</span>
            </div>
            <div class="p-4 bg-mist rounded-2xl text-xs text-left mb-6 space-y-1.5 border border-brand-border">
              <div class="flex items-center justify-between"><span class="text-brand-ink-secondary">Need urgent assistance?</span><a href="tel:${SITE.phoneHref}" class="font-bold text-prime-blue hover:underline">${SITE.phoneDisplay}</a></div>
              <div class="flex items-center justify-between"><span class="text-brand-ink-secondary">Check-in Time:</span><span class="font-bold text-midnight-navy">${SITE.checkinLabel}</span></div>
              <div class="flex items-center justify-between"><span class="text-brand-ink-secondary">Building Location:</span><span class="font-bold text-midnight-navy">Shore Residences, Pasay City</span></div>
            </div>
            <div class="flex flex-wrap items-center justify-center gap-3">
              <a id="success-portal-link" href="/my-booking" class="btn-prime text-xs px-6 py-3 rounded-full">Track Booking &amp; Upload ID</a>
              <a href="/units" class="inline-block bg-midnight-navy hover:bg-harbor-blue text-white text-xs font-semibold px-6 py-3 rounded-full transition-colors">Browse More Units</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;

  return renderPage({
    head,
    activeKey: "book",
    body,
    scripts: ["/js/firebase-app.js?v=4.3", "/js/booking.js?v=4.3", "/js/site-content.js?v=1.0", "/js/ai-chat.js?v=4.1"],
  });
}

// ---------------------------------------------------------------------------
// PAGE 4: STAY GUIDE (/guide)
// ---------------------------------------------------------------------------
function buildGuidePage() {
  const faqs = [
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

  const head = renderHead({
    title: "Stay Guide, Rules & FAQ | Manila Prime Staycation",
    description:
      "Your Shore Residences guide near SM Mall of Asia: pool fees, walking distances, house rules, ID clearance, FAQs, and direct host contact.",
    canonicalUrl: `${SITE.url}/guide`,
    includeTurnstile: true,
    jsonLdGraph: [
      lodgingBusinessNode(),
      faqSchemaNode(faqs),
      breadcrumbNode([
        { name: "Home", url: `${SITE.url}/` },
        { name: "Stay Guide", url: `${SITE.url}/guide` },
      ]),
    ],
  });

  const body = `
    <section class="py-10 bg-hero-mist border-b border-brand-border">
      <div class="container mx-auto text-center max-w-2xl">
        <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-2">Guest Information</span>
        <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-midnight-navy mb-3">Shore Residences Stay Guide</h1>
        <p class="text-sm sm:text-base text-brand-ink-secondary mb-6">
          Amenities, walking distances around Mall of Asia, house rules, FAQs, and direct host contact — all in one place.
        </p>
        <div class="flex flex-wrap justify-center gap-2 text-xs font-semibold">
          <a href="#amenities" class="px-4 py-2 rounded-full bg-white border border-brand-border hover:border-prime-blue hover:bg-morning-blue text-midnight-navy transition-colors">Amenities</a>
          <a href="#location" class="px-4 py-2 rounded-full bg-white border border-brand-border hover:border-prime-blue hover:bg-morning-blue text-midnight-navy transition-colors">Location &amp; Map</a>
          <a href="#rules" class="px-4 py-2 rounded-full bg-white border border-brand-border hover:border-prime-blue hover:bg-morning-blue text-midnight-navy transition-colors">House Rules</a>
          <a href="#faq" class="px-4 py-2 rounded-full bg-white border border-brand-border hover:border-prime-blue hover:bg-morning-blue text-midnight-navy transition-colors">FAQs</a>
          <a href="#contact" class="px-4 py-2 rounded-full bg-white border border-brand-border hover:border-prime-blue hover:bg-morning-blue text-midnight-navy transition-colors">Contact Us</a>
        </div>
      </div>
    </section>

    <!-- Amenities -->
    <section id="amenities" class="py-14 bg-white scroll-mt-20">
      <div class="container mx-auto">
        <div class="text-center mb-10">
          <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-1">Inside &amp; Around the Suite</span>
          <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-midnight-navy mb-3 relative inline-block prime-border pb-3">Amenities &amp; Highlights</h2>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
          <div class="card-surface rounded-2xl overflow-hidden">
            <img src="/images/pool.webp" alt="Resort-style swimming pools at Shore Residences Pasay City" width="800" height="533" loading="lazy" class="w-full aspect-[3/2] object-cover" />
            <div class="p-4">
              <h3 class="font-bold text-midnight-navy mb-1">Resort Swimming Pools</h3>
              <p class="text-xs text-brand-ink-secondary">Expansive lap and kiddie pools across the courtyard. Pool vouchers available via building admin (₱150 regular / ₱300 holiday; closed Mondays).</p>
            </div>
          </div>
          <div class="card-surface rounded-2xl overflow-hidden">
            <img src="/images/gym.webp" alt="Fitness gym facility near Shore Residences staycation" width="800" height="533" loading="lazy" class="w-full aspect-[3/2] object-cover" />
            <div class="p-4">
              <h3 class="font-bold text-midnight-navy mb-1">Fitness &amp; Lifestyle</h3>
              <p class="text-xs text-brand-ink-secondary">Ground-floor retail strip with convenience stores, coffee shops, dining, and easy access to gyms and MOA wellness spots.</p>
            </div>
          </div>
          <div class="card-surface rounded-2xl overflow-hidden">
            <img src="/images/garden.webp" alt="Landscaped garden walkway at Shore Residences Mall of Asia" width="800" height="533" loading="lazy" class="w-full aspect-[3/2] object-cover" />
            <div class="p-4">
              <h3 class="font-bold text-midnight-navy mb-1">Garden &amp; Lobby Comfort</h3>
              <p class="text-xs text-brand-ink-secondary">24/7 security, welcoming lobbies, landscaped walkways, and calm open spaces just steps away from the city buzz.</p>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center text-xs">
          ${[
            ["fa-wifi", "Fast Fiber WiFi"],
            ["fa-tv", "Smart TV + Netflix"],
            ["fa-snowflake", "Air Conditioning"],
            ["fa-utensils", "Full Kitchenette"],
            ["fa-shower", "Hot & Cold Shower"],
            ["fa-bed", "Hotel-Grade Linens"],
          ]
            .map(
              ([icon, label]) => `
          <div class="amenity-icon bg-mist border border-brand-border rounded-xl p-4 flex flex-col items-center justify-center gap-2">
            <i class="fas ${icon} text-prime-blue text-xl" aria-hidden="true"></i>
            <span class="font-semibold text-midnight-navy leading-snug">${label}</span>
          </div>`
            )
            .join("")}
        </div>
      </div>
    </section>

    <!-- Location & Distance Matrix -->
    <section id="location" class="py-14 bg-mist border-y border-brand-border scroll-mt-20">
      <div class="container mx-auto max-w-4xl">
        <div class="text-center mb-10">
          <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-1">Prime Pasay Address</span>
          <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-midnight-navy mb-3 relative inline-block prime-border pb-3">Location &amp; Nearby Landmarks</h2>
          <p class="text-sm text-brand-ink-secondary mt-4">${SITE.streetAddress}, ${SITE.city}, ${SITE.postalCode} ${SITE.region}</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          ${[
            ["SM Mall of Asia (MOA)", "5 min walk", "Shopping, groceries, dining & MOA Bay"],
            ["SM Mall of Asia Arena", "7 min walk", "Concerts, K-Pop shows & UAAP/PBA games"],
            ["SMX Convention Center", "8 min walk", "Expos, conferences & board exams"],
            ["World Trade Center Manila", "8–10 min drive", "Trade fairs & corporate events"],
            ["NAIA Terminals 1–4", "15–20 min drive", "Quick access via NAIA Expressway"],
            ["IKEA Pasay City", "6 min walk", "World's largest IKEA store beside MOA"],
          ]
            .map(
              ([place, time, note]) => `
          <div class="card-surface rounded-xl p-4 flex items-start justify-between gap-3">
            <div>
              <h3 class="font-bold text-sm text-midnight-navy">${place}</h3>
              <p class="text-xs text-brand-ink-secondary mt-0.5">${note}</p>
            </div>
            <span class="bg-morning-blue text-harbor-blue text-xs font-bold px-2.5 py-1 rounded-full shrink-0">${time}</span>
          </div>`
            )
            .join("")}
        </div>

        <div class="text-center">
          <a href="${SITE.mapsUrl}" target="_blank" rel="noopener" class="inline-flex items-center gap-2 bg-midnight-navy hover:bg-harbor-blue text-white text-sm font-semibold px-6 py-3 rounded-full transition-colors">
            <i class="fas fa-map-marker-alt text-morning-blue" aria-hidden="true"></i> Open Shore Residences on Google Maps
          </a>
        </div>
      </div>
    </section>

    <!-- House Rules -->
    <section id="rules" class="py-14 bg-white scroll-mt-20">
      <div class="container mx-auto max-w-4xl">
        <div class="text-center mb-8">
          <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-1">Please Read</span>
          <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-midnight-navy mb-3 relative inline-block prime-border pb-3">House Rules &amp; Policies</h2>
        </div>

        <div class="flex flex-wrap justify-center gap-2 mb-6 text-xs font-bold" role="tablist">
          <button type="button" class="rules-tab active px-4 py-2 rounded-full border border-brand-border" data-rules-tab="checkin">Check-in &amp; IDs</button>
          <button type="button" class="rules-tab px-4 py-2 rounded-full border border-brand-border bg-mist text-midnight-navy" data-rules-tab="stay">During Your Stay</button>
          <button type="button" class="rules-tab px-4 py-2 rounded-full border border-brand-border bg-mist text-midnight-navy" data-rules-tab="fees">Deposit &amp; Fees</button>
        </div>

        <div id="rules-checkin" class="rules-content active grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="rule-card bg-mist rounded-xl p-4 border border-brand-border">
            <h3 class="font-bold text-sm text-midnight-navy mb-1">Check-in &amp; Check-out</h3>
            <p class="text-xs text-brand-ink-secondary">Check-in starts at <strong>2:00 PM</strong> and check-out is at <strong>12:00 PM</strong> so our team can thoroughly clean and sanitize for the next guest.</p>
          </div>
          <div class="rule-card bg-mist rounded-xl p-4 border border-brand-border">
            <h3 class="font-bold text-sm text-midnight-navy mb-1">Mandatory Valid IDs</h3>
            <p class="text-xs text-brand-ink-secondary">All adult guests must submit a valid government ID for Shore Residences building clearance via our <a href="/my-booking" class="underline font-semibold text-prime-blue">My Booking</a> portal (auto-deleted after 30 days).</p>
          </div>
        </div>

        <div id="rules-stay" class="rules-content grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="rule-card bg-mist rounded-xl p-4 border border-brand-border">
            <h3 class="font-bold text-sm text-midnight-navy mb-1">No Smoking &amp; No Pets</h3>
            <p class="text-xs text-brand-ink-secondary">Strictly non-smoking/non-vaping inside units (balcony included). Building admin also enforces a strict no-pets policy.</p>
          </div>
          <div class="rule-card bg-mist rounded-xl p-4 border border-brand-border">
            <h3 class="font-bold text-sm text-midnight-navy mb-1">Quiet Hours &amp; Max Guests</h3>
            <p class="text-xs text-brand-ink-secondary">Please observe quiet hours from 10:00 PM to 7:00 AM. Only registered guests matching your booking count are allowed inside overnight.</p>
          </div>
        </div>

        <div id="rules-fees" class="rules-content grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="rule-card bg-mist rounded-xl p-4 border border-brand-border">
            <h3 class="font-bold text-sm text-midnight-navy mb-1">₱1,000 Security Deposit</h3>
            <p class="text-xs text-brand-ink-secondary">Payable upon check-in and refunded after check-out once the unit is checked with no missing items or damages.</p>
          </div>
          <div class="rule-card bg-mist rounded-xl p-4 border border-brand-border">
            <h3 class="font-bold text-sm text-midnight-navy mb-1">Pool Passes &amp; Parking</h3>
            <p class="text-xs text-brand-ink-secondary">Pool passes (₱150 regular / ₱300 holiday, closed Mondays) and paid parking are handled directly with Shore Residences admin.</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Visible FAQ Accordion -->
    <section id="faq" class="py-14 bg-mist border-y border-brand-border scroll-mt-20">
      <div class="container mx-auto">
        ${renderFaqAccordion(faqs, "Frequently Asked Questions")}
      </div>
    </section>

    <!-- Contact Section -->
    <section id="contact" class="py-14 bg-white scroll-mt-20">
      <div class="container mx-auto max-w-4xl">
        <div class="text-center mb-10">
          <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-1">Need Help?</span>
          <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-midnight-navy mb-3 relative inline-block prime-border pb-3">Contact Us</h2>
        </div>

        <div class="card-surface rounded-2xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
          <div class="space-y-4">
            <h3 class="text-lg font-bold text-midnight-navy">Get in Touch</h3>
            <div class="flex items-start gap-3">
              <div class="bg-morning-blue w-10 h-10 rounded-full flex items-center justify-center shrink-0"><i class="fas fa-phone text-prime-blue text-sm" aria-hidden="true"></i></div>
              <div><span class="text-xs text-brand-ink-secondary block">Phone</span><a href="tel:${SITE.phoneHref}" data-site="phone" class="text-sm font-semibold text-midnight-navy hover:text-prime-blue">${SITE.phoneDisplay}</a></div>
            </div>
            <div class="flex items-start gap-3">
              <div class="bg-morning-blue w-10 h-10 rounded-full flex items-center justify-center shrink-0"><i class="fab fa-whatsapp text-prime-blue text-sm" aria-hidden="true"></i></div>
              <div><span class="text-xs text-brand-ink-secondary block">WhatsApp</span><a href="${SITE.whatsappHref}" data-site="phone" target="_blank" rel="noopener" class="text-sm font-semibold text-midnight-navy hover:text-prime-blue">${SITE.phoneDisplay}</a></div>
            </div>
            <div class="flex items-start gap-3">
              <div class="bg-morning-blue w-10 h-10 rounded-full flex items-center justify-center shrink-0"><i class="fas fa-envelope text-prime-blue text-sm" aria-hidden="true"></i></div>
              <div><span class="text-xs text-brand-ink-secondary block">Email</span><a href="mailto:${SITE.email}" data-site="email" class="text-sm font-semibold text-midnight-navy hover:text-prime-blue break-all">${SITE.email}</a></div>
            </div>
            <div class="pt-3 border-t border-brand-border">
              <a href="/book" class="inline-flex items-center gap-2 btn-prime text-xs px-5 py-2.5 rounded-full">
                Book Direct Online <i class="fas fa-arrow-right text-[10px]" aria-hidden="true"></i>
              </a>
            </div>
          </div>

          <div>
            <h3 class="text-lg font-bold text-midnight-navy mb-4">Send a Message</h3>
            <form id="contact-form" action="${SITE.formspreeAction}" method="POST" class="space-y-3" autocomplete="off">
              <input type="text" id="contact-name" name="contact-name" placeholder="Your Name *" class="w-full h-11 px-3.5 text-sm border border-brand-input-border focus:border-prime-blue rounded-xl" required />
              <input type="email" id="contact-email" name="contact-email" placeholder="Your Email *" class="w-full h-11 px-3.5 text-sm border border-brand-input-border focus:border-prime-blue rounded-xl" required />
              <input type="text" id="contact-subject" name="contact-subject" placeholder="Subject *" class="w-full h-11 px-3.5 text-sm border border-brand-input-border focus:border-prime-blue rounded-xl" required />
              <textarea id="contact-message" name="contact-message" rows="3" placeholder="Message *" class="w-full px-3.5 py-2.5 text-sm border border-brand-input-border focus:border-prime-blue rounded-xl" required></textarea>
              <!-- TODO: Replace always-pass Cloudflare Turnstile test key with production Site Key -->
              <div class="relative z-0 overflow-hidden my-1">
                <div class="cf-turnstile" data-sitekey="${SITE.turnstileSiteKey}" data-theme="light"></div>
              </div>
              <button type="submit" class="w-full btn-prime text-sm py-2.5 px-6 rounded-xl">
                Send Message
              </button>
            <p id="contact-error" role="alert" class="text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs font-medium hidden mt-2"></p>
            <p id="thank-you" role="status" class="text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs font-semibold hidden mt-2">Thank you! We received your message and will reply soon.</p>
            </form>
          </div>
        </div>
      </div>
    </section>
  `;

  const extraInline = `
    (function () {
      var tabs = document.querySelectorAll('.rules-tab');
      var panels = document.querySelectorAll('.rules-content');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var target = 'rules-' + tab.getAttribute('data-rules-tab');
          tabs.forEach(function (t) {
            var active = t === tab;
            t.classList.toggle('active', active);
            t.classList.toggle('bg-mist', !active);
          });
          panels.forEach(function (p) { p.classList.toggle('active', p.id === target); });
        });
      });

      var form = document.getElementById('contact-form');
      var thankYou = document.getElementById('thank-you');
      var contactErr = document.getElementById('contact-error');
      if (form) {
        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          if (contactErr) contactErr.classList.add('hidden');
          if (thankYou) thankYou.classList.add('hidden');
          try {
            var res = await fetch(form.action, {
              method: 'POST',
              headers: { Accept: 'application/json' },
              body: new FormData(form),
            });
            if (res.ok) {
              if (thankYou) thankYou.classList.remove('hidden');
              if (window.mpToast) window.mpToast('Message sent! We will reply shortly.', 'success');
              form.reset();
            } else {
              if (contactErr) {
                contactErr.textContent = 'There was a problem sending your message. Please reach us on WhatsApp at ${SITE.phoneDisplay}.';
                contactErr.classList.remove('hidden');
              }
            }
          } catch (_) {
            if (contactErr) {
              contactErr.textContent = 'Network error sending message. Please reach us on WhatsApp at ${SITE.phoneDisplay}.';
              contactErr.classList.remove('hidden');
            }
          }
        });
      }
    })();
  `;

  return renderPage({
    head,
    activeKey: "guide",
    body,
    extraInline,
    scripts: ["/js/firebase-app.js?v=4.3", "/js/site-content.js?v=1.0", "/js/ai-chat.js?v=4.1"],
  });
}

// ---------------------------------------------------------------------------
// 4 HIGH-INTENT EVERGREEN VENUE PAGES
// ---------------------------------------------------------------------------
function buildVenuePage({
  slug,
  title,
  description,
  eyebrow,
  h1,
  intro,
  heroImg,
  heroAlt,
  highlights,
  sections,
  faqs,
  defaultTower = "",
}) {
  const canonicalUrl = `${SITE.url}/${slug}/`;
  const head = renderHead({
    title,
    description,
    canonicalUrl,
    jsonLdGraph: [
      lodgingBusinessNode(),
      faqSchemaNode(faqs),
      breadcrumbNode([
        { name: "Home", url: `${SITE.url}/` },
        { name: h1, url: canonicalUrl },
      ]),
    ],
  });

  const body = `
    <section class="py-10 sm:py-14 bg-hero-mist border-b border-brand-border">
      <div class="container mx-auto">
        <nav aria-label="Breadcrumb" class="text-xs text-brand-ink-secondary mb-5 flex items-center gap-2">
          <a href="/" class="hover:text-midnight-navy">Home</a>
          <span>/</span>
          <span class="text-midnight-navy font-semibold">${escapeHtml(eyebrow)}</span>
        </nav>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div>
            <span class="inline-block bg-white border border-brand-border text-harbor-blue text-xs font-semibold px-3 py-1 rounded-full mb-4">${escapeHtml(eyebrow)}</span>
            <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-midnight-navy leading-tight mb-4">${escapeHtml(h1)}</h1>
            <p class="text-sm sm:text-base text-brand-ink-secondary leading-relaxed mb-6">${escapeHtml(intro)}</p>
            <div class="flex flex-wrap gap-3">
              <a href="/book" class="btn-prime text-sm py-3 px-7 rounded-full">Check Live Dates</a>
              <a href="/units" class="bg-white border border-brand-input-border text-midnight-navy hover:bg-morning-blue hover:border-prime-blue font-semibold text-sm py-3 px-6 rounded-full transition-colors">See All Units</a>
            </div>
          </div>
          <div class="rounded-2xl overflow-hidden shadow-card-hover border border-brand-border bg-white">
            <img src="${heroImg}" alt="${escapeHtml(heroAlt)}" width="1000" height="750" loading="eager" fetchpriority="high" class="w-full aspect-[4/3] object-cover" />
          </div>
        </div>
      </div>
    </section>

    <section class="py-12 bg-white">
      <div class="container mx-auto">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-12">
          ${highlights
            .map(
              (h) => `
          <div class="bg-mist rounded-2xl border border-brand-border p-5">
            <div class="w-10 h-10 rounded-xl bg-morning-blue flex items-center justify-center mb-3">
              <i class="fas ${h.icon} text-prime-blue" aria-hidden="true"></i>
            </div>
            <h2 class="font-bold text-midnight-navy text-base mb-1">${escapeHtml(h.title)}</h2>
            <p class="text-xs sm:text-sm text-brand-ink-secondary leading-relaxed">${escapeHtml(h.text)}</p>
          </div>`
            )
            .join("")}
        </div>

        <div class="max-w-4xl mx-auto space-y-6 mb-12">
          ${sections
            .map(
              (s) => `
          <article class="card-surface rounded-2xl p-6 sm:p-7">
            <h2 class="text-xl sm:text-2xl font-bold tracking-tight text-midnight-navy mb-3">${escapeHtml(s.heading)}</h2>
            <p class="text-sm sm:text-base text-brand-ink-secondary leading-relaxed mb-3">${escapeHtml(s.body)}</p>
            ${
              s.bullets
                ? `<ul class="space-y-1.5 text-sm text-midnight-navy list-disc list-inside">${s.bullets
                    .map((b) => `<li>${escapeHtml(b)}</li>`)
                    .join("")}</ul>`
                : ""
            }
          </article>`
            )
            .join("")}
        </div>

        <div class="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-1">Book Direct</span>
            <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-midnight-navy">Available Units Near This Venue</h2>
          </div>
          <a href="/units" class="text-sm font-semibold text-prime-blue hover:text-harbor-blue">View All Units &rarr;</a>
        </div>
        <div id="units-list" data-limit="3" ${defaultTower ? `data-default-tower="${escapeHtml(defaultTower)}"` : ""} class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <div class="bg-mist rounded-2xl border border-brand-border p-6 text-sm text-brand-ink-secondary">Loading live Shore Residences units...</div>
        </div>
      </div>
    </section>

    <section class="py-12 bg-mist border-t border-brand-border">
      <div class="container mx-auto">
        ${renderFaqAccordion(faqs, "Quick Answers")}
      </div>
    </section>
  `;

  return renderPage({
    head,
    activeKey: "guide",
    body,
    scripts: ["/js/firebase-app.js?v=4.3", "/js/units.js?v=4.1", "/js/site-content.js?v=1.0", "/js/ai-chat.js?v=4.1"],
  });
}

const EVERGREEN_PAGES = [
  {
    slug: "staycation-near-moa-arena",
    title: "Staycation Near MOA Arena | Shore Residences Condos",
    description:
      "Stay a 7-minute walk from SM Mall of Asia Arena at Shore Residences. Skip concert traffic with direct rates, fast WiFi, Netflix, and easy check-in.",
    eyebrow: "MOA Arena Concerts",
    h1: "Staycation Near SM Mall of Asia Arena",
    intro:
      "Heading to a concert, K-Pop show, or championship game at MOA Arena? Stay at Shore Residences — about a 7-minute walk away — so you can skip the ride-hailing surge and relax in a clean, air-conditioned suite right after the encore.",
    heroImg: "/images/bedroom.webp",
    heroAlt: "Air-conditioned condo bedroom at Shore Residences near MOA Arena",
    highlights: [
      { icon: "fa-person-walking", title: "7-Min Walk to Arena", text: "Avoid post-show EDSA/Macapagal traffic and Grab surge pricing completely." },
      { icon: "fa-snowflake", title: "Cool Recovery Suite", text: "Hot shower, hotel-grade linens, Netflix, and fast WiFi for post-concert unwind." },
      { icon: "fa-tag", title: "No Airbnb Service Fee", text: "Save on direct bookings and manage your guest IDs online in seconds." },
    ],
    sections: [
      {
        heading: "Why Concertgoers Prefer Shore Residences",
        body: "Most concertgoers underestimate how difficult it is to book a ride out of MOA Complex after 10:00 PM. Staying right across the block at Shore Residences turns a stressful commute into a short walk back to your own kitchen, fridge, and cozy bed.",
        bullets: [
          "24/7 lobby security and convenient ground-floor shops for late-night snacks",
          "Fast check-in registration through our /my-booking portal",
          "Great for barkadas, couples, and families flying in for weekend shows",
        ],
      },
      {
        heading: "Check-in Tip for Concert Nights",
        body: "Upload your valid government IDs through My Booking as soon as your reservation is confirmed. Building clearance is required before arriving at the lobby, making your arrival smooth even on sold-out concert weekends.",
      },
    ],
    faqs: [
      { q: "How long does it take to walk from Shore Residences to MOA Arena?", a: "Approximately 7 minutes on foot via Sunrise Drive / Seaside Boulevard depending on which Shore tower you stay in." },
      { q: "Can we check in late after arriving from work or the airport?", a: "Standard check-in starts at 2:00 PM. Late arrival can be coordinated with our staff in advance as long as valid guest IDs are already uploaded for building clearance." },
      { q: "Are concert weekend rates different?", a: "High-demand concert dates may have updated weekend/event rates shown automatically on the live /book calendar." },
    ],
  },
  {
    slug: "staycation-near-smx-convention-center",
    title: "Staycation Near SMX Convention Center | Pasay Condos",
    description:
      "Quiet condo staycations beside SMX Convention Center & World Trade Center Manila. Fast WiFi, kitchenette, and direct rates at Shore Residences.",
    eyebrow: "SMX & WTC Events",
    h1: "Staycation Near SMX Convention Center Manila",
    intro:
      "Attending a trade expo, conference, graduation, or board exam at SMX Convention Center or World Trade Center? Enjoy a quiet, fully furnished condo near Mall of Asia with reliable WiFi and direct booking rates.",
    heroImg: "/images/table.webp",
    heroAlt: "Work-friendly dining table inside Shore Residences condo near SMX Manila",
    highlights: [
      { icon: "fa-wifi", title: "Reliable Fiber WiFi", text: "Ideal for remote calls, reviewing slides, and staying connected between sessions." },
      { icon: "fa-briefcase", title: "Walk to SMX Halls 1–4", text: "Around 8 minutes on foot to SMX Manila and a quick drive to World Trade Center." },
      { icon: "fa-file-invoice", title: "Easy Guest Portal", text: "Download your confirmed check-in pass and upload IDs online before arrival." },
    ],
    sections: [
      {
        heading: "Better Value Than Nearby Convention Hotels",
        body: "For multi-day expos and group delegations, condo suites at Shore Residences give you more space, a fridge and kitchenette for quick breakfasts, and zero hidden platform fees when reserved directly.",
        bullets: [
          "Full air conditioning, dedicated dining/work table, and crisp linens",
          "Steps from coffee shops, banks, pharmacies, and SM Hypermarket",
          "Easy 15–20 minute airport access via NAIA Expressway",
        ],
      },
    ],
    faqs: [
      { q: "How far is Shore Residences from SMX Convention Center?", a: "It is roughly an 8-minute walk from Shore Residences to SMX Convention Center Manila inside the MOA Complex." },
      { q: "Is it suitable for board exam takers and business travelers?", a: "Yes — guests regularly stay here for quiet rest, reliable WiFi, and stress-free walking distance to morning exams and conferences." },
      { q: "Can we stay near World Trade Center Manila too?", a: "Yes. World Trade Center Manila is only an 8–10 minute drive north along Diokno / Roxas Boulevard." },
    ],
  },
  {
    slug: "shore-residences-pasay",
    title: "Shore Residences Staycation Guide | Shore 1, 2 & 3",
    description:
      "Compare Shore 1, 2, and 3 Residences in Pasay City: resort pool pass fees, parking details, check-in clearance rules, and direct rates near MOA.",
    eyebrow: "Shore Residences Pillar Guide",
    h1: "Shore Residences Staycation Guide (Pasay City)",
    intro:
      "SMDC Shore Residences is one of the most popular staycation communities beside SM Mall of Asia — known for its resort-style pools, convenient shops, and walkable access to Pasay's top venues.",
    heroImg: "/images/aerial_view.webp",
    heroAlt: "Aerial view of Shore Residences resort pool complex in Pasay City",
    highlights: [
      { icon: "fa-building", title: "Shore 1, 2 & 3 Options", text: "Multiple furnished condo options across the complex to fit couples, families, and groups." },
      { icon: "fa-water-ladder", title: "Pool Pass Rates", text: "₱150 regular / ₱300 holiday per guest paid via admin office (closed Mondays)." },
      { icon: "fa-shield-halved", title: "Secure Guest Clearance", text: "24/7 lobby security; submit valid IDs via /my-booking before check-in." },
    ],
    sections: [
      {
        heading: "Shore 1 vs Shore 2 vs Shore 3 — What's the Difference?",
        body: "All three phases share the same prime Mall of Asia neighborhood along Seaside Boulevard and Sunrise Drive, offering similar condo comfort with slight differences in courtyard layout and walking distance.",
        bullets: [
          "Shore 1 Residences: Closest classic side to MOA Mall & Seaside Blvd convenience strip.",
          "Shore 2 Residences: Newer phase with sprawling resort pool deck views and modern lobbies.",
          "Shore 3 Residences: Freshly turned-over phase favored for clean modern finishes and easy arena access.",
        ],
      },
      {
        heading: "Pool Access, Parking & Check-In Essentials",
        body: "Building admin oversees pool vouchers and paid parking independently from nightly condo rates. Bring proper swimwear for the pools, note that pools close on Mondays for maintenance, and arrive with your confirmed booking pass ready.",
      },
    ],
    faqs: [
      { q: "Are the swimming pools open every day?", a: "Pools are typically open Tuesday to Sunday and closed on Mondays for maintenance. Pool pass vouchers are ₱150 regular / ₱300 holidays per person." },
      { q: "Is there paid parking inside Shore Residences?", a: "Yes, paid parking is available on-site and across nearby SM Mall of Asia parking buildings." },
      { q: "What IDs are required for check-in?", a: "Any valid government-issued ID for all adult guests. Upload them in our My Booking portal once confirmed so we can prepare your building clearance." },
    ],
  },
  {
    slug: "naia-airport-staycation-pasay",
    title: "Staycation Near NAIA Airport | OFW & Transit Condo Pasay",
    description:
      "Comfortable condo staycation 15–20 minutes from NAIA Terminals 1–4 via NAIAX. Perfect for OFWs, families, and transit travelers beside SM Mall of Asia.",
    eyebrow: "Near NAIA Airport",
    h1: "Staycation Near NAIA Airport (Pasay City)",
    intro:
      "Flying in early or catching an outbound flight from Manila? Stay comfortably at Shore Residences — just 15–20 minutes from NAIA Terminals 1, 2, 3, and 4 via NAIA Expressway, with Mall of Asia right next door for dining and last-minute shopping.",
    heroImg: "/images/living_room.webp",
    heroAlt: "Spacious condo living room near NAIA Airport and Mall of Asia",
    highlights: [
      { icon: "fa-plane-departure", title: "15–20 Min to NAIA", text: "Direct access to Terminals 1–4 via NAIAX so you skip heavy inner-city traffic." },
      { icon: "fa-users", title: "Space for Families", text: "Far more comfortable than cramped airport transit rooms for OFWs and balikbayans." },
      { icon: "fa-bag-shopping", title: "Next to MOA Hypermarket", text: "Stock up on pasalubong, groceries, and meals right before or after your flight." },
    ],
    sections: [
      {
        heading: "Ideal for OFWs, Balikbayans & Layovers",
        body: "Whether you have a long layover or are meeting family before heading to the province, having a kitchenette, WiFi, Netflix, and nearby Mall of Asia makes waiting for your flight genuinely relaxing.",
        bullets: [
          "Easy Grab/taxi pickup points right outside Shore Residences lobbies",
          "Kitchenette with microwave, rice cooker/fridge, and dining space",
          "Transparent direct booking rates with zero OTA service fees",
        ],
      },
    ],
    faqs: [
      { q: "How long is the drive from Shore Residences to NAIA Terminal 3?", a: "Typically 15 to 20 minutes via NAIA Expressway, though we always advise allowing extra time during rush hour or holidays." },
      { q: "Can family members visit or stay together?", a: "Please declare your total adult and child count when booking so we can match you to the right unit and register every overnight guest." },
      { q: "Is there somewhere nearby to buy groceries or pasalubong?", a: "Yes — SM Mall of Asia and SM Hypermarket are just a 5-minute walk away, plus convenience stores on the ground floor." },
    ],
  },
];

function buildLegalPage({ slug, title, description, eyebrow, h1, updatedLabel, intro, sections }) {
  const canonicalUrl = `${SITE.url}/${slug}/`;
  const head = renderHead({
    title,
    description,
    canonicalUrl,
    jsonLdGraph: [
      breadcrumbNode([
        { name: "Home", url: `${SITE.url}/` },
        { name: h1, url: canonicalUrl },
      ]),
    ],
  });

  const body = `
    <section class="py-10 sm:py-12 bg-hero-mist border-b border-brand-border">
      <div class="container mx-auto max-w-4xl">
        <nav aria-label="Breadcrumb" class="text-xs text-brand-ink-secondary mb-4 flex items-center gap-2">
          <a href="/" class="hover:text-midnight-navy">Home</a>
          <span>/</span>
          <span class="text-midnight-navy font-semibold">${escapeHtml(h1)}</span>
        </nav>
        <span class="inline-block bg-white border border-brand-border text-harbor-blue text-xs font-semibold px-3 py-1 rounded-full mb-3">${escapeHtml(eyebrow)}</span>
        <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-midnight-navy mb-2">${escapeHtml(h1)}</h1>
        <p class="text-xs text-brand-ink-secondary mb-4">Last updated: ${escapeHtml(updatedLabel)}</p>
        <p class="text-sm sm:text-base text-brand-ink-secondary leading-relaxed">${escapeHtml(intro)}</p>
        <div class="flex flex-wrap gap-2 mt-5 text-xs font-semibold">
          <a href="/terms/" class="px-3.5 py-1.5 rounded-full border transition-colors ${slug === "terms" ? "bg-prime-blue text-white border-prime-blue" : "bg-white text-midnight-navy border-brand-border hover:bg-morning-blue"}">Terms of Service</a>
          <a href="/privacy/" class="px-3.5 py-1.5 rounded-full border transition-colors ${slug === "privacy" ? "bg-prime-blue text-white border-prime-blue" : "bg-white text-midnight-navy border-brand-border hover:bg-morning-blue"}">Privacy Policy</a>
          <a href="/refund-policy/" class="px-3.5 py-1.5 rounded-full border transition-colors ${slug === "refund-policy" ? "bg-prime-blue text-white border-prime-blue" : "bg-white text-midnight-navy border-brand-border hover:bg-morning-blue"}">Refund &amp; Cancellation</a>
        </div>
      </div>
    </section>

    <section class="py-12 bg-mist">
      <div class="container mx-auto max-w-4xl space-y-5">
        ${sections
          .map(
            (s) => `
          <article class="card-surface rounded-2xl p-6 sm:p-7">
            <h2 class="text-lg sm:text-xl font-bold text-midnight-navy mb-2.5">${escapeHtml(s.heading)}</h2>
            ${s.body ? `<p class="text-sm text-brand-ink-secondary leading-relaxed ${s.bullets ? "mb-3" : ""}">${escapeHtml(s.body)}</p>` : ""}
            ${
              s.bullets
                ? `<ul class="space-y-1.5 text-sm text-brand-ink-secondary list-disc list-inside">${s.bullets
                    .map((b) => `<li>${escapeHtml(b)}</li>`)
                    .join("")}</ul>`
                : ""
            }
          </article>`
          )
          .join("\n")}

        <div class="card-surface rounded-2xl p-6 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="text-sm">
            <strong class="text-midnight-navy block mb-0.5">Questions about this policy?</strong>
            <span class="text-brand-ink-secondary">Email <a href="mailto:${SITE.email}" data-site="email" class="text-prime-blue font-semibold hover:underline">${SITE.email}</a> or call <a href="tel:${SITE.phoneHref}" data-site="phone" class="text-prime-blue font-semibold hover:underline">${SITE.phoneDisplay}</a>.</span>
          </div>
          <a href="/book" class="btn-prime text-xs px-5 py-2.5 rounded-full shrink-0 text-center">Book Direct</a>
        </div>
      </div>
    </section>
  `;

  return renderPage({
    head,
    activeKey: "",
    body,
    scripts: ["/js/firebase-app.js?v=4.3", "/js/site-content.js?v=1.0", "/js/ai-chat.js?v=4.1"],
  });
}

const LEGAL_PAGES = [
  {
    slug: "terms",
    title: "Terms of Service | Manila Prime Staycation",
    description:
      "Terms and conditions for booking furnished condo staycations at Shore Residences, Pasay City directly with Manila Prime Staycation.",
    eyebrow: "Legal & Policies",
    h1: "Terms of Service",
    updatedLabel: "January 2, 2027",
    intro:
      "These Terms of Service govern all direct bookings and stays arranged through manilaprimestaycation.com for Manila Prime Staycation units at SMDC Shore Residences, Pasay City, Metro Manila, Philippines. By submitting a booking request, you agree to these terms.",
    sections: [
      {
        heading: "1. Reservations & Payment Confirmation",
        bullets: [
          "All direct bookings are subject to real-time unit availability. Submitting a booking request places a temporary 30-minute hold while we await your payment reference and screenshot proof.",
          "A booking is officially confirmed only after our staff verifies your payment and sends your booking confirmation / check-in pass.",
          "If valid payment proof is not submitted within the hold window, the reservation may be automatically released so dates become available again.",
          "Direct website rates exclude third-party platform fees. Reservations made via Airbnb or Booking.com are governed by the respective platform's terms and checkout pricing.",
        ],
      },
      {
        heading: "2. Check-In, Check-Out & Mandatory Guest Clearance",
        bullets: [
          "Standard check-in is at 2:00 PM and check-out is at 12:00 PM (Philippine Standard Time).",
          "Early check-in or late check-out may be requested in advance and is subject to unit availability and applicable fees.",
          "SMDC Shore Residences building administration requires valid government-issued IDs for all adult guests prior to arrival. You may upload guest IDs through our My Booking portal.",
          "Only registered guests matching your booking count are permitted to stay overnight.",
        ],
      },
      {
        heading: "3. Security Deposit & Damages",
        bullets: [
          "A refundable ₱1,000 security deposit is collected upon check-in for direct website bookings.",
          "The security deposit is returned after check-out inspection once the unit is verified free of damage, missing items, excessive cleaning needs, or rule violations.",
          "Guests are responsible for any repair or replacement cost exceeding the security deposit for damages caused during their stay.",
        ],
      },
      {
        heading: "4. House Rules & Building Fees",
        bullets: [
          "Strictly no smoking or vaping inside the units (including balconies). Violations may result in forfeiture of the security deposit and penalty fees imposed by building admin.",
          "Pets are strictly prohibited per SMDC Shore Residences building policy.",
          "Quiet hours are observed from 10:00 PM to 7:00 AM. Parties, illegal activities, and loud disturbances are not permitted.",
          "Swimming pool access passes (typically ₱150 regular / ₱300 holidays per person; closed Mondays for maintenance) and paid guest parking are managed and billed separately by Shore Residences administration.",
        ],
      },
      {
        heading: "5. Pricing, Events & Modifications",
        body: "Nightly rates may vary on weekends, holidays, and major MOA Arena or SMX Convention Center event dates. The rate displayed on the booking summary at the time you submit your reservation applies to that booking once verified. Please review our Refund & Cancellation Policy for changes and cancellations.",
      },
      {
        heading: "6. Limitation of Liability",
        body: "Manila Prime Staycation is not liable for loss or theft of personal belongings inside the unit or building premises, temporary utility/internet outages outside our control, or disruptions caused by building maintenance or weather/force majeure events. We will make reasonable efforts to assist guests should an unexpected issue arise.",
      },
      {
        heading: "7. Governing Law",
        body: "These Terms of Service are governed by the laws of the Republic of the Philippines. Any disputes shall be addressed in good faith by contacting our support team first before pursuing formal remedies in the appropriate courts of Pasay City, Metro Manila.",
      },
    ],
  },
  {
    slug: "privacy",
    title: "Privacy Policy | Manila Prime Staycation",
    description:
      "How Manila Prime Staycation collects, uses, stores, and protects guest personal information and valid IDs in compliance with the Philippine Data Privacy Act (RA 10173).",
    eyebrow: "Data Privacy (RA 10173)",
    h1: "Privacy Policy",
    updatedLabel: "January 2, 2027",
    intro:
      "Manila Prime Staycation respects your privacy and is committed to protecting personal information in accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173). This policy explains what information we collect, why we collect it, and how it is protected.",
    sections: [
      {
        heading: "1. Information We Collect",
        bullets: [
          "Booking details: full name, email address, mobile/GCash number, stay dates, unit selected, adult/child count, additional guest names, and special requests.",
          "Payment verification data: transaction reference number, payment method, amount, and uploaded payment receipt screenshot.",
          "Building clearance documents: valid government-issued ID images submitted via the My Booking portal (strictly required by Shore Residences admin for guest authorization).",
          "Support & contact messages: inquiries sent via our website Contact Form or live guest chat widget.",
          "Basic technical data: IP address for rate-limiting/security protection and Cloudflare Turnstile bot verification.",
        ],
      },
      {
        heading: "2. How We Use Your Information",
        bullets: [
          "To process, verify, and confirm your direct staycation reservation.",
          "To prepare guest authorization letters and register guests with SMDC Shore Residences building administration.",
          "To provide customer support, check-in instructions, and post-stay security deposit refunds.",
          "To prevent fraud, double bookings, spam, and unauthorized access.",
          "We do not sell, rent, or trade your personal information to third parties for marketing.",
        ],
      },
      {
        heading: "3. Valid ID Retention & Automatic Deletion",
        body: "For your privacy and security, valid government ID images uploaded through our My Booking portal are stored in protected cloud storage solely for building admin clearance and are automatically deleted after 30 days.",
      },
      {
        heading: "4. Third-Party Service Providers",
        bullets: [
          "Google Firebase (Firestore, Authentication, Storage, Cloud Functions) for secure database, booking processing, and file storage.",
          "Cloudflare (Pages, CDN, R2 Storage, Turnstile) for website hosting, image security, and bot protection.",
          "Payment channels you choose (such as GCash, bank transfer, or enabled payment gateways like PayPal).",
          "Formspree for delivering Contact Us form messages to our support inbox.",
          "Booking channels (Airbnb / Booking.com iCal feeds) strictly to keep calendar availability synchronized without sharing direct guest data.",
        ],
      },
      {
        heading: "5. Cookies & Browser Storage",
        body: "Our website uses lightweight browser localStorage and sessionStorage (not invasive advertising trackers) to cache active unit listings, payment account details, announcement content, and help resume an incomplete booking payment screen if your browser refreshes.",
      },
      {
        heading: "6. Your Data Privacy Rights",
        body: "Under RA 10173, you have the right to request access to, correction of, or deletion of your personal data (subject to legal, accounting, or booking record-keeping requirements). To exercise these rights, please email primestaycation24@gmail.com with your booking reference ID.",
      },
    ],
  },
  {
    slug: "refund-policy",
    title: "Refund & Cancellation Policy | Manila Prime Staycation",
    description:
      "Clear cancellation, rescheduling, security deposit refund, and processing rules for direct bookings at Manila Prime Staycation (Shore Residences, Pasay City).",
    eyebrow: "Cancellations & Refunds",
    h1: "Refund & Cancellation Policy",
    updatedLabel: "January 2, 2027",
    intro:
      "We understand travel plans and event schedules can change. Below are the cancellation, rebooking, and refund terms for direct bookings made through manilaprimestaycation.com.",
    sections: [
      {
        heading: "1. Direct Website Booking Cancellations",
        bullets: [
          "7 or more days before check-in: Eligible for a full refund of your accommodation payment (minus any non-refundable third-party payment gateway fees, if applicable) OR a free one-time reschedule subject to unit availability and rate difference.",
          "3 to 6 days before check-in: Eligible for a 50% refund of accommodation payment OR a one-time reschedule within 60 days (subject to availability and any weekend/event rate difference).",
          "Less than 48 hours before check-in, no-show, or early check-out: Non-refundable, as the unit dates were reserved exclusively for your stay.",
        ],
      },
      {
        heading: "2. How to Request a Cancellation or Reschedule",
        body: "Please send your request using the same email or mobile number tied to your booking and include your Booking Reference ID. The timestamp when we receive your written request determines which cancellation window applies.",
      },
      {
        heading: "3. Security Deposit Refund (₱1,000)",
        body: "For direct bookings, the refundable ₱1,000 security deposit collected at check-in is returned after check-out once our staff inspects the unit and confirms no damages, missing items, excessive cleaning, or house-rule violations. Refund proof is attached to your booking record.",
      },
      {
        heading: "4. Refund Processing Time & Method",
        bullets: [
          "Approved refunds are processed within 3 to 7 business days back to your original payment method (GCash, bank transfer, or payment gateway).",
          "Actual posting times may vary depending on your bank or payment provider (e.g., PayPal or card issuer).",
          "Any third-party transaction or foreign exchange fees charged by payment processors may not be refundable.",
        ],
      },
      {
        heading: "5. Force Majeure & Host Cancellations",
        body: "In the rare event that a unit becomes unavailable due to urgent maintenance, building emergency, or official government travel restrictions, you will be offered either priority transfer to a comparable Shore Residences suite or a full 100% refund of your payment.",
      },
      {
        heading: "6. Third-Party Bookings (Airbnb & Booking.com)",
        body: "Reservations made through Airbnb, Booking.com, or other online travel agencies are governed solely by the cancellation and refund policy displayed on that platform at the time of booking. Please submit cancellations directly through your platform account.",
      },
    ],
  },
];

function writeOut(relPath, content) {
  const full = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
  console.log(`built: ${relPath}`);
}

writeOut("index.html", buildHomePage());
writeOut("units/index.html", buildUnitsPage());
writeOut("book/index.html", buildBookPage());
writeOut("guide/index.html", buildGuidePage());

for (const page of EVERGREEN_PAGES) {
  writeOut(`${page.slug}/index.html`, buildVenuePage(page));
}

for (const legal of LEGAL_PAGES) {
  writeOut(`${legal.slug}/index.html`, buildLegalPage(legal));
}

console.log("Static page generation complete (studio-main rebrand + Inter).");
