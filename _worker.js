// _worker.js — Cloudflare Pages Advanced Mode Edge SSR (studio-main rebrand)
// Strictly scoped by _routes.json to: /events, /events/*, /units/*, /sitemap.xml

const SITE_URL = "https://manilaprimestaycation.com";
const DEFAULT_API_BASE_URL = "https://asia-southeast1-unified-booker.cloudfunctions.net/api";

const STATIC_SITEMAP_PATHS = [
  { loc: "/", priority: "1.0", changefreq: "weekly" },
  { loc: "/units", priority: "0.9", changefreq: "weekly" },
  { loc: "/guide", priority: "0.9", changefreq: "monthly" },
  { loc: "/book", priority: "0.8", changefreq: "weekly" },
  { loc: "/staycation-near-moa-arena/", priority: "0.8", changefreq: "monthly" },
  { loc: "/staycation-near-smx-convention-center/", priority: "0.8", changefreq: "monthly" },
  { loc: "/shore-residences-pasay/", priority: "0.8", changefreq: "monthly" },
  { loc: "/naia-airport-staycation-pasay/", priority: "0.8", changefreq: "monthly" },
  { loc: "/events", priority: "0.7", changefreq: "daily" },
  { loc: "/terms/", priority: "0.3", changefreq: "yearly" },
  { loc: "/privacy/", priority: "0.3", changefreq: "yearly" },
  { loc: "/refund-policy/", priority: "0.3", changefreq: "yearly" },
];

function esc(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function securityHeaders(contentType, cacheControl) {
  return {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
}

function layoutHtml({ title, description, canonicalUrl, jsonLd, body, robots = "index, follow, max-image-preview:large", ogImage }) {
  const image = ogImage && /^https?:\/\//i.test(ogImage)
    ? ogImage
    : `${SITE_URL}${ogImage && ogImage.startsWith("/") ? ogImage : "/preview-og.jpg"}`;

  const schemaTag = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": jsonLd })}</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="en-PH">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="${esc(robots)}" />
  <meta name="theme-color" content="#142E4B" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <meta property="og:site_name" content="Manila Prime Staycation" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:image" content="${esc(image)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(image)}" />
  ${schemaTag}
  <link rel="icon" href="/brand/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/brand/favicon-32px.png" sizes="32x32" type="image/png" />
  <link rel="apple-touch-icon" href="/brand/favicon-180px.png" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" />
  <link rel="stylesheet" href="/css/styles.css?v=3.6" />
</head>
<body class="font-sans text-midnight-navy bg-mist min-h-screen flex flex-col">
  <header class="bg-white/90 backdrop-blur-md border-b border-brand-border sticky top-0 z-40 shadow-card">
    <div class="container mx-auto h-[68px] flex items-center justify-between gap-4">
      <a href="/" class="shrink-0" aria-label="Manila Prime Staycation — Home">
        <img src="/brand/horizontal-color.svg" alt="Manila Prime Staycation" width="208" height="54" class="h-10 w-auto" />
      </a>
      <div class="flex items-center gap-4 shrink-0">
        <nav aria-label="Primary navigation" class="hidden md:flex items-center gap-2 text-sm font-medium">
          <a href="/" class="px-3.5 py-2 rounded-full text-midnight-navy hover:bg-morning-blue/60 hover:text-prime-blue transition-colors whitespace-nowrap">Home</a>
          <a href="/units" class="px-3.5 py-2 rounded-full text-midnight-navy hover:bg-morning-blue/60 hover:text-prime-blue transition-colors whitespace-nowrap">Units</a>
          <a href="/guide" class="px-3.5 py-2 rounded-full text-midnight-navy hover:bg-morning-blue/60 hover:text-prime-blue transition-colors whitespace-nowrap">Stay Guide</a>
          <a href="/my-booking" class="px-3.5 py-2 rounded-full text-midnight-navy hover:bg-morning-blue/60 hover:text-prime-blue transition-colors whitespace-nowrap">My Booking</a>
        </nav>
        <span class="hidden md:inline-block h-5 w-px bg-brand-border" aria-hidden="true"></span>
        <a href="/book" class="btn-prime text-xs sm:text-sm px-5 py-2.5 rounded-full shrink-0 whitespace-nowrap">Book Now</a>
      </div>
    </div>
  </header>
  <main class="flex-1">${body}</main>
  <footer class="bg-midnight-navy text-white py-10 text-center text-xs text-slate-300">
    <div class="container mx-auto space-y-3">
      <a href="/" class="inline-block"><img src="/brand/horizontal-white.svg" alt="Manila Prime Staycation" width="208" height="54" class="h-10 w-auto mx-auto" /></a>
      <p>&copy; 2026 Manila Prime Staycation • Shore Residences, Pasay City</p>
      <p>
        <a href="/" class="hover:text-white">Home</a> ·
        <a href="/units" class="hover:text-white">Units</a> ·
        <a href="/guide" class="hover:text-white">Stay Guide</a> ·
        <a href="/events" class="hover:text-white">MOA Events</a> ·
        <a href="/book" class="hover:text-white">Book Direct</a> ·
        <a href="/terms/" class="hover:text-white">Terms</a> ·
        <a href="/privacy/" class="hover:text-white">Privacy</a> ·
        <a href="/refund-policy/" class="hover:text-white">Refund Policy</a>
      </p>
    </div>
  </footer>
</body>
</html>`;
}

function renderNotFound(heading, message) {
  return new Response(
    layoutHtml({
      title: `${heading} | Manila Prime Staycation`,
      description: message,
      canonicalUrl: `${SITE_URL}/units`,
      robots: "noindex, follow",
      body: `<section class="py-20 text-center px-4">
        <img src="/brand/mp-prime-blue.svg" alt="" class="h-10 mx-auto mb-4" aria-hidden="true" />
        <h1 class="text-3xl font-bold text-midnight-navy mb-3">${esc(heading)}</h1>
        <p class="text-sm text-brand-ink-secondary mb-6">${esc(message)}</p>
        <div class="flex flex-wrap justify-center gap-3">
          <a href="/units" class="btn-prime text-sm px-6 py-2.5 rounded-full">Browse Units</a>
          <a href="/events" class="bg-white border border-brand-input-border text-midnight-navy font-semibold text-sm px-6 py-2.5 rounded-full hover:bg-morning-blue">MOA Events</a>
          <a href="/" class="bg-white border border-brand-input-border text-midnight-navy font-semibold text-sm px-6 py-2.5 rounded-full hover:bg-morning-blue">Home</a>
        </div>
      </section>`,
    }),
    { status: 404, headers: securityHeaders("text/html; charset=utf-8", "public, max-age=60") }
  );
}

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const apiBase = (env && env.API_BASE_URL) ? env.API_BASE_URL.replace(/\/$/, "") : DEFAULT_API_BASE_URL;

    if (pathname === "/sitemap.xml") {
      const catalog = await fetchJsonWithTimeout(`${apiBase}/seo/catalog`);
      if (!catalog) {
        return env.ASSETS.fetch(request);
      }

      const urls = [...STATIC_SITEMAP_PATHS];
      if (Array.isArray(catalog.units)) {
        for (const u of catalog.units) {
          if (u && u.slug) {
            urls.push({
              loc: `/units/${encodeURIComponent(u.slug)}`,
              priority: "0.8",
              changefreq: "weekly",
              lastmod: u.updatedAt ? String(u.updatedAt).slice(0, 10) : undefined,
            });
          }
        }
      }
      if (Array.isArray(catalog.events)) {
        for (const ev of catalog.events) {
          if (ev && ev.slug) {
            urls.push({
              loc: `/events/${encodeURIComponent(ev.slug)}`,
              priority: "0.7",
              changefreq: "weekly",
              lastmod: ev.updatedAt ? String(ev.updatedAt).slice(0, 10) : undefined,
            });
          }
        }
      }

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (item) => `  <url>
    <loc>${esc(SITE_URL + item.loc)}</loc>
    ${item.lastmod ? `<lastmod>${esc(item.lastmod)}</lastmod>` : ""}
    <changefreq>${item.changefreq}</changefreq>
    <priority>${item.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>`;

      return new Response(xml, {
        status: 200,
        headers: securityHeaders("application/xml; charset=utf-8", "public, max-age=300, s-maxage=1800"),
      });
    }

    const unitMatch = pathname.match(/^\/units\/([^/]+)\/?$/);
    if (unitMatch) {
      const slug = decodeURIComponent(unitMatch[1]);
      const data = await fetchJsonWithTimeout(`${apiBase}/seo/units/${encodeURIComponent(slug)}`);
      if (!data || !data.unit) {
        return renderNotFound("Unit Not Found", "This condo unit may no longer be listed or the link has changed.");
      }

      const u = data.unit;
      const canonicalUrl = `${SITE_URL}/units/${encodeURIComponent(u.slug)}`;
      const title = u.seoTitle || `${u.name} | ${u.tower} Staycation Near MOA`;
      const description = u.seoDescription || u.description.slice(0, 155);
      const bookHref = `/book?unit=${encodeURIComponent(u.id)}`;
      const related = Array.isArray(data.relatedUnits) ? data.relatedUnits : [];

      const html = layoutHtml({
        title,
        description,
        canonicalUrl,
        ogImage: u.coverImage,
        jsonLd: [
          {
            "@type": "Apartment",
            name: u.name,
            description: u.description,
            url: canonicalUrl,
            image: u.images,
            occupancy: { "@type": "QuantitativeValue", maxValue: u.maxOccupancy },
            address: {
              "@type": "PostalAddress",
              streetAddress: "Seaside Blvd. & Sunrise Dr., Mall of Asia Complex, Brgy. 76",
              addressLocality: "Pasay City",
              addressRegion: "Metro Manila",
              postalCode: "1300",
              addressCountry: "PH",
            },
            offers: {
              "@type": "Offer",
              priceCurrency: "PHP",
              price: u.websiteRate,
              url: `${SITE_URL}${bookHref}`,
              availability: "https://schema.org/InStock",
            },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
              { "@type": "ListItem", position: 2, name: "Units", item: `${SITE_URL}/units` },
              { "@type": "ListItem", position: 3, name: u.name, item: canonicalUrl },
            ],
          },
        ],
        body: `
          <section class="py-10 bg-white">
            <div class="container mx-auto max-w-5xl">
              <nav class="text-xs text-brand-ink-secondary mb-4">
                <a href="/" class="hover:text-midnight-navy">Home</a> /
                <a href="/units" class="hover:text-midnight-navy">Units</a> /
                <span class="text-midnight-navy font-semibold">${esc(u.name)}</span>
              </nav>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
                <div class="space-y-3">
                  <img src="${esc(u.coverImage)}" alt="${esc(u.name)} at ${esc(u.tower)}" width="960" height="720" class="w-full aspect-[4/3] object-cover rounded-2xl shadow-card border border-brand-border bg-mist" />
                  ${u.images.length > 1
                    ? `<div class="grid grid-cols-4 gap-2">${u.images.slice(1, 5).map((img) => `<img src="${esc(img)}" alt="${esc(u.name)}" loading="lazy" class="w-full aspect-[4/3] object-cover rounded-lg bg-mist border border-brand-border" />`).join("")}</div>`
                    : ""}
                </div>
                <div class="space-y-4">
                  <span class="inline-block bg-morning-blue text-harbor-blue text-xs font-bold px-3 py-1 rounded-full">${esc(u.tower)}</span>
                  <h1 class="text-3xl font-bold tracking-tight text-midnight-navy">${esc(u.name)}</h1>
                  <div class="text-2xl font-bold text-midnight-navy">₱${Number(u.websiteRate || 0).toLocaleString()} <span class="text-sm font-normal text-brand-ink-secondary">/ night direct</span></div>
                  <p class="text-sm text-brand-ink-secondary leading-relaxed">${esc(u.description)}</p>
                  <div class="grid grid-cols-2 gap-3 text-xs bg-mist rounded-xl p-4 border border-brand-border">
                    <div><span class="text-brand-ink-secondary block">Unit Type</span><strong class="text-midnight-navy">${esc(u.type)}</strong></div>
                    <div><span class="text-brand-ink-secondary block">Max Guests</span><strong class="text-midnight-navy">${esc(u.maxOccupancy)} Guests</strong></div>
                    <div><span class="text-brand-ink-secondary block">Check-in</span><strong class="text-midnight-navy">2:00 PM</strong></div>
                    <div><span class="text-brand-ink-secondary block">Check-out</span><strong class="text-midnight-navy">12:00 PM</strong></div>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    ${u.amenities.map((a) => `<span class="text-xs bg-morning-blue text-harbor-blue font-medium px-3 py-1 rounded-full">${esc(a)}</span>`).join("")}
                  </div>
                  <a href="${esc(bookHref)}" class="inline-block w-full sm:w-auto text-center btn-prime text-sm px-8 py-3.5 rounded-full">
                    Book This Unit Direct
                  </a>
                </div>
              </div>
              ${related.length
                ? `<div class="mt-14 pt-8 border-t border-brand-border">
                    <h2 class="text-xl font-bold text-midnight-navy mb-4">More Units in ${esc(u.tower)}</h2>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      ${related.map((r) => `<a href="/units/${encodeURIComponent(r.slug)}" class="card-surface rounded-xl p-4 hover:border-prime-blue transition-colors">
                        <strong class="block text-sm text-midnight-navy">${esc(r.name)}</strong>
                        <span class="text-xs text-brand-ink-secondary">₱${Number(r.websiteRate || 0).toLocaleString()} / night</span>
                      </a>`).join("")}
                    </div>
                  </div>`
                : ""}
            </div>
          </section>`,
      });

      return new Response(html, {
        status: 200,
        headers: securityHeaders("text/html; charset=utf-8", "public, max-age=60, s-maxage=900, stale-while-revalidate=86400"),
      });
    }

    if (pathname === "/events" || pathname === "/events/") {
      const catalog = await fetchJsonWithTimeout(`${apiBase}/seo/catalog`);
      const events = catalog && Array.isArray(catalog.events) ? catalog.events : [];
      const canonicalUrl = `${SITE_URL}/events`;

      const html = layoutHtml({
        title: "Upcoming MOA Arena & SMX Events Staycation | Manila Prime",
        description:
          "Find nearby condo staycations at Shore Residences for upcoming MOA Arena concerts, SMX Convention Center expos, and Pasay City events.",
        canonicalUrl,
        jsonLd: [
          { "@type": "CollectionPage", name: "MOA Arena & Pasay Events Staycation Guide", url: canonicalUrl },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
              { "@type": "ListItem", position: 2, name: "Events", item: canonicalUrl },
            ],
          },
        ],
        body: `
          <section class="py-12 bg-hero-mist border-b border-brand-border">
            <div class="container mx-auto max-w-4xl text-center">
              <span class="text-xs font-bold text-prime-blue uppercase tracking-widest block mb-2">Pasay City &amp; MOA Complex</span>
              <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-midnight-navy mb-3">Upcoming Events &amp; Staycation Guides</h1>
              <p class="text-sm sm:text-base text-brand-ink-secondary">Stay a short walk from SM Mall of Asia Arena, SMX Convention Center, and MOA Concert Grounds.</p>
            </div>
          </section>
          <section class="py-12 bg-mist">
            <div class="container mx-auto max-w-4xl space-y-6">
              ${events.length
                ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-5">${events
                    .map(
                      (ev) => `<a href="/events/${encodeURIComponent(ev.slug)}" class="card-surface hover:border-prime-blue rounded-2xl p-5 transition-colors block">
                        <span class="text-xs font-bold text-prime-blue">${esc(ev.startDate)}${ev.endDate && ev.endDate !== ev.startDate ? ` – ${esc(ev.endDate)}` : ""}</span>
                        <h2 class="text-lg font-bold text-midnight-navy mt-1">${esc(ev.title)}</h2>
                        <p class="text-xs text-brand-ink-secondary mt-1">${esc(ev.venue)}</p>
                        ${ev.summary ? `<p class="text-xs text-brand-ink-secondary mt-2 line-clamp-2">${esc(ev.summary)}</p>` : ""}
                      </a>`
                    )
                    .join("")}</div>`
                : `<div class="card-surface rounded-2xl p-8 text-center">
                    <h2 class="font-bold text-midnight-navy mb-2">Planning a Concert or Expo Trip?</h2>
                    <p class="text-sm text-brand-ink-secondary mb-5">Check our evergreen venue guides below or reserve your dates directly on the calendar.</p>
                    <div class="flex flex-wrap justify-center gap-3">
                      <a href="/staycation-near-moa-arena/" class="bg-white border border-brand-input-border px-5 py-2.5 rounded-full text-xs font-bold text-midnight-navy hover:bg-morning-blue">MOA Arena Guide</a>
                      <a href="/staycation-near-smx-convention-center/" class="bg-white border border-brand-input-border px-5 py-2.5 rounded-full text-xs font-bold text-midnight-navy hover:bg-morning-blue">SMX Manila Guide</a>
                      <a href="/book" class="btn-prime px-6 py-2.5 rounded-full text-xs">Check Live Dates</a>
                    </div>
                  </div>`}
            </div>
          </section>`,
      });

      return new Response(html, {
        status: 200,
        headers: securityHeaders("text/html; charset=utf-8", "public, max-age=60, s-maxage=900, stale-while-revalidate=86400"),
      });
    }

    const eventMatch = pathname.match(/^\/events\/([^/]+)\/?$/);
    if (eventMatch) {
      const slug = decodeURIComponent(eventMatch[1]);
      const data = await fetchJsonWithTimeout(`${apiBase}/seo/events/${encodeURIComponent(slug)}`);
      if (!data || !data.event) {
        return renderNotFound("Event Not Found", "This event staycation guide isn't available yet.");
      }

      const ev = data.event;
      const canonicalUrl = `${SITE_URL}/events/${encodeURIComponent(ev.slug)}`;
      const title = ev.metaTitle || `${ev.title} — Staycation Near ${ev.venue}`;
      const description = ev.metaDescription || ev.summary || `Book a direct condo staycation at Shore Residences for ${ev.title} at ${ev.venue}.`;
      const q = new URLSearchParams({ event: ev.slug });
      if (ev.startDate) q.set("checkin", ev.startDate);
      if (ev.endDate && ev.endDate > ev.startDate) q.set("checkout", ev.endDate);
      const bookHref = `/book?${q.toString()}`;

      const html = layoutHtml({
        title,
        description,
        canonicalUrl,
        ogImage: ev.coverImage,
        jsonLd: [
          {
            "@type": "Event",
            name: ev.title,
            startDate: ev.startDate || undefined,
            endDate: ev.endDate || ev.startDate || undefined,
            location: {
              "@type": "Place",
              name: ev.venue,
              address: {
                "@type": "PostalAddress",
                addressLocality: "Pasay City",
                addressRegion: "Metro Manila",
                addressCountry: "PH",
              },
            },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
              { "@type": "ListItem", position: 2, name: "Events", item: `${SITE_URL}/events` },
              { "@type": "ListItem", position: 3, name: ev.title, item: canonicalUrl },
            ],
          },
        ],
        body: `
          <section class="py-12 bg-white">
            <div class="container mx-auto max-w-4xl space-y-6">
              <nav class="text-xs text-brand-ink-secondary">
                <a href="/" class="hover:text-midnight-navy">Home</a> /
                <a href="/events" class="hover:text-midnight-navy">Events</a> /
                <span class="text-midnight-navy font-semibold">${esc(ev.title)}</span>
              </nav>
              <span class="inline-block bg-morning-blue text-harbor-blue text-xs font-bold px-3 py-1 rounded-full">${esc(ev.venue)}${ev.walkingMinutes ? ` • ~${esc(ev.walkingMinutes)} min walk` : ""}</span>
              <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-midnight-navy">${esc(ev.title)}</h1>
              ${ev.startDate ? `<p class="text-sm font-semibold text-midnight-navy">Dates: ${esc(ev.startDate)}${ev.endDate && ev.endDate !== ev.startDate ? ` to ${esc(ev.endDate)}` : ""}</p>` : ""}
              <p class="text-base text-brand-ink-secondary leading-relaxed">${esc(ev.summary)}</p>
              ${ev.stayTips ? `<div class="bg-mist border border-brand-border rounded-2xl p-5 text-sm text-brand-ink-secondary"><strong class="block mb-1 text-midnight-navy">Staycation Tip</strong>${esc(ev.stayTips)}</div>` : ""}
              <div class="pt-2">
                <a href="${esc(bookHref)}" class="inline-block btn-prime text-sm px-8 py-3.5 rounded-full">
                  Check Availability for These Event Dates
                </a>
              </div>
            </div>
          </section>`,
      });

      return new Response(html, {
        status: 200,
        headers: securityHeaders("text/html; charset=utf-8", "public, max-age=60, s-maxage=900, stale-while-revalidate=86400"),
      });
    }

    return env.ASSETS.fetch(request);
  },
};
