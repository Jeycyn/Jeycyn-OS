import { OWNER_IDENTITY } from '../os/registry.ts';
import {
  ABOUT_PAGE,
  CONTACT_PAGE,
  SERVICE_PAGES,
  type CommercialRoutePath,
  type ContentSection,
  type ServicePageDefinition,
} from './commercialPages.ts';
import { CANONICAL_SITE_ORIGIN, SERVICE_AREA, SITE_METADATA, buildCanonicalUrl } from './site.ts';
import {
  buildAboutJsonLd,
  buildContactJsonLd,
  buildServiceJsonLd,
  serializeJsonLd,
  type JsonLdObject,
} from './structuredData.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SHARED_STYLES = `
:root {
  color-scheme: light;
  --bg: #f6f8fb;
  --surface: #ffffff;
  --surface-soft: #f1f5f9;
  --text: #0f172a;
  --text-muted: #475569;
  --text-body: #334155;
  --accent: #2563eb;
  --accent-hover: #1d4ed8;
  --border: #e2e8f0;
  --radius: 16px;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  min-height: 100vh;
  font-family: "Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: var(--text);
  background: radial-gradient(circle at 12% 0%, rgba(37,99,235,0.06), transparent 42%), var(--bg);
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}
h1, h2, h3 {
  font-family: "Outfit", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
  color: var(--text);
  line-height: 1.2;
  letter-spacing: -0.02em;
  margin-top: 0;
}
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
  outline: 3px solid rgba(37, 99, 235, 0.42);
  outline-offset: 2px;
}
.skip-link {
  position: absolute;
  left: -9999px;
  top: 12px;
  background: var(--text);
  color: #ffffff;
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  z-index: 100;
}
.skip-link:focus { left: 16px; }
.wrap {
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  padding: 0 20px;
}
.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  background: rgba(246, 248, 251, 0.9);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border);
}
.header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 20px;
  min-height: 64px;
  padding: 10px 0;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--text);
  font-family: "Outfit", system-ui, sans-serif;
  font-weight: 700;
  font-size: 16px;
  letter-spacing: -0.01em;
}
.brand:hover { text-decoration: none; color: var(--accent); }
.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: var(--text);
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
}
.site-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  font-size: 14px;
  font-weight: 500;
}
.site-nav a {
  color: var(--text-muted);
  padding: 6px 2px;
}
.site-nav a:hover, .site-nav a[aria-current="page"] {
  color: var(--accent);
  text-decoration: none;
}
.site-nav a[aria-current="page"] { font-weight: 600; }
.nav-os {
  display: inline-flex;
  align-items: center;
  padding: 7px 14px !important;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text) !important;
  font-weight: 600;
}
.nav-os:hover { border-color: rgba(37, 99, 235, 0.45); color: var(--accent) !important; }
main { padding: 36px 0 64px; }
.breadcrumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--text-muted);
  margin-bottom: 24px;
}
.breadcrumbs a { color: var(--text-muted); }
.breadcrumbs a:hover { color: var(--accent); }
.hero {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 20px;
  padding: 36px 32px;
  box-shadow: 0 18px 40px -28px rgba(15, 23, 42, 0.16);
  margin-bottom: 28px;
}
.eyebrow {
  margin: 0 0 10px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--accent);
}
.hero h1 { font-size: clamp(1.9rem, 4vw, 2.65rem); margin-bottom: 14px; }
.hero-lead {
  margin: 0;
  max-width: 68ch;
  font-size: 1.05rem;
  color: var(--text-body);
}
.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 24px;
}
.btn-primary, .btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 11px 20px;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  transition: background 150ms ease, border-color 150ms ease, color 150ms ease;
}
.btn-primary {
  background: var(--accent);
  color: #ffffff;
}
.btn-primary:hover { background: var(--accent-hover); text-decoration: none; }
.btn-secondary {
  background: var(--surface);
  border-color: var(--border);
  color: var(--text);
}
.btn-secondary:hover { border-color: rgba(37, 99, 235, 0.45); color: var(--accent); text-decoration: none; }
.section {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 28px 30px;
  margin-bottom: 20px;
}
.section h2 { font-size: 1.35rem; margin-bottom: 12px; }
.section p { margin: 0 0 12px; color: var(--text-body); max-width: 72ch; }
.section p:last-child { margin-bottom: 0; }
.grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 14px;
  margin-top: 16px;
}
.card {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 18px 20px;
}
.card h3 { font-size: 1rem; margin-bottom: 6px; }
.card p { margin: 0; font-size: 0.94rem; color: var(--text-muted); }
.card-link {
  display: block;
  color: inherit;
  transition: border-color 150ms ease, transform 150ms ease;
}
.card-link:hover {
  border-color: rgba(37, 99, 235, 0.45);
  text-decoration: none;
  transform: translateY(-1px);
}
.card-link .card-cta {
  display: inline-block;
  margin-top: 10px;
  font-size: 13px;
  font-weight: 600;
  color: var(--accent);
}
.list-clean {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 12px;
}
.list-clean li {
  padding-left: 16px;
  border-left: 2px solid rgba(37, 99, 235, 0.35);
  color: var(--text-body);
}
.list-clean strong { color: var(--text); }
.steps {
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
  counter-reset: step;
  display: grid;
  gap: 12px;
}
.steps li {
  counter-increment: step;
  display: grid;
  grid-template-columns: 32px 1fr;
  gap: 14px;
  align-items: start;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.steps li::before {
  content: counter(step);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: rgba(37, 99, 235, 0.1);
  color: var(--accent);
  font-size: 13px;
  font-weight: 700;
}
.cta-band {
  background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
  color: #f8fafc;
  border-radius: 20px;
  padding: 32px;
  margin-top: 28px;
}
.cta-band h2 { color: #ffffff; font-size: 1.4rem; margin-bottom: 10px; }
.cta-band p { color: #cbd5e1; margin: 0 0 20px; max-width: 62ch; }
.cta-band .btn-secondary {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}
.cta-band .btn-secondary:hover {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.4);
  color: #ffffff;
}
.field { margin-bottom: 16px; }
.field label {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 6px;
}
.field input, .field select, .field textarea {
  width: 100%;
  padding: 11px 14px;
  border-radius: 12px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: var(--text);
  font: inherit;
  font-size: 15px;
}
.field textarea { min-height: 132px; resize: vertical; }
.field-error {
  margin: 6px 0 0;
  font-size: 13px;
  color: #b91c1c;
}
.honeypot {
  position: absolute;
  left: -10000px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.form-status {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 12px;
  font-size: 14px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  color: var(--text);
}
.form-status[data-tone="error"] {
  background: #fef2f2;
  border-color: #fecaca;
  color: #991b1b;
}
.form-status[data-tone="success"] {
  background: #eff6ff;
  border-color: #bfdbfe;
  color: #1e3a8a;
}
.status-table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 12px;
  font-size: 0.94rem;
}
.status-table th, .status-table td {
  text-align: left;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
.status-table th { width: 34%; color: var(--text); font-weight: 600; }
.status-table td { color: var(--text-muted); }
.site-footer {
  border-top: 1px solid var(--border);
  background: var(--surface);
  padding: 36px 0;
  font-size: 14px;
  color: var(--text-muted);
}
.footer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 24px;
}
.footer-col h3 { font-size: 14px; margin-bottom: 10px; color: var(--text); }
.footer-col ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.footer-col a { color: var(--text-muted); }
.footer-col a:hover { color: var(--accent); }
.footer-bottom {
  margin-top: 28px;
  padding-top: 18px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 16px;
  font-size: 13px;
}
@media (max-width: 640px) {
  .hero { padding: 24px 20px; }
  .section { padding: 22px 20px; }
  .cta-band { padding: 24px 20px; }
  .status-table th, .status-table td { display: block; width: 100%; padding: 6px 0; border-bottom: none; }
  .status-table tr { display: block; padding: 10px 0; border-bottom: 1px solid var(--border); }
}
`;

function renderHeader(activePath: CommercialRoutePath): string {
  const navLink = (href: string, label: string) =>
    `<a href="${href}"${activePath === href ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`;

  return `<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/">
      <span class="brand-mark" aria-hidden="true">JS</span>
      <span>Jeycyn Solutions</span>
    </a>
    <nav class="site-nav" aria-label="Primary navigation">
      ${navLink('/about', 'About')}
      ${navLink('/services/web-development', 'Web Dev')}
      ${navLink('/services/computer-repair', 'IT Support')}
      ${navLink('/services/cctv-installation', 'CCTV')}
      ${navLink('/services/access-control', 'Access Control')}
      ${navLink('/services/graphic-design', 'Design')}
      ${navLink('/contact', 'Contact')}
      <a class="nav-os" href="/">JEYCYN OS</a>
    </nav>
  </div>
</header>`;
}

function renderFooter(): string {
  const serviceLinks = SERVICE_PAGES.map(
    (svc) => `<li><a href="${svc.path}">${escapeHtml(svc.h1)}</a></li>`
  ).join('\n          ');

  return `<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-col">
        <h3>Jeycyn Solutions</h3>
        <p style="margin:0 0 10px;max-width:30ch;">
          Commercial technology services operated by ${escapeHtml(OWNER_IDENTITY.fullName)} (${escapeHtml(OWNER_IDENTITY.alias)}).
        </p>
        <p style="margin:0 0 10px;max-width:30ch;">
          Serving Kenya; remote web, software and design for international clients.
        </p>
        <p style="margin:0;"><a href="/">Open interactive JEYCYN OS</a></p>
      </div>
      <div class="footer-col">
        <h3>Services</h3>
        <ul>
          ${serviceLinks}
        </ul>
      </div>
      <div class="footer-col">
        <h3>Information</h3>
        <ul>
          <li><a href="/about">About Jeycyn Solutions</a></li>
          <li><a href="/contact">Contact &amp; Enquiries</a></li>
          <li><a href="/review">Share a Client Review</a></li>
          <li><a href="/">Interactive Portfolio (JEYCYN OS)</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <span>Jeycyn Solutions · Operated by ${escapeHtml(OWNER_IDENTITY.fullName)}</span>
      <span>Platform: JEYCYN OS</span>
    </div>
  </div>
</footer>`;
}

function renderBreadcrumbs(items: Array<{ name: string; href?: string }>): string {
  const parts = items.map((item, idx) => {
    const isLast = idx === items.length - 1;
    if (isLast || !item.href) {
      return `<span aria-current="page">${escapeHtml(item.name)}</span>`;
    }
    return `<a href="${item.href}">${escapeHtml(item.name)}</a>`;
  });
  return `<nav class="breadcrumbs" aria-label="Breadcrumb">${parts.join(' <span aria-hidden="true">/</span> ')}</nav>`;
}

function renderSection(section: ContentSection): string {
  const paragraphs = (section.paragraphs ?? []).map((p) => `<p>${escapeHtml(p)}</p>`).join('\n    ');

  let listHtml = '';
  if (section.layout === 'steps' && section.steps) {
    listHtml = `<ol class="steps">
      ${section.steps
        .map(
          (step) =>
            `<li><div><strong>${escapeHtml(step.label)}</strong><div style="color:var(--text-muted);font-size:0.94rem;margin-top:2px;">${escapeHtml(step.detail)}</div></div></li>`
        )
        .join('\n      ')}
    </ol>`;
  } else if (section.layout === 'grid' && section.bullets) {
    listHtml = `<div class="grid-2">
      ${section.bullets
        .map(
          (item) =>
            `<div class="card"><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.detail)}</p></div>`
        )
        .join('\n      ')}
    </div>`;
  } else if (section.bullets) {
    listHtml = `<ul class="list-clean">
      ${section.bullets
        .map((item) => `<li><strong>${escapeHtml(item.title)}:</strong> ${escapeHtml(item.detail)}</li>`)
        .join('\n      ')}
    </ul>`;
  }

  return `<section class="section" aria-labelledby="${escapeHtml(section.id)}">
    <h2 id="${escapeHtml(section.id)}">${escapeHtml(section.heading)}</h2>
    ${paragraphs}
    ${listHtml}
  </section>`;
}

function renderDocument(options: {
  path: CommercialRoutePath;
  title: string;
  description: string;
  jsonLd: JsonLdObject;
  bodyHtml: string;
  extraScripts?: string;
  siteOrigin?: string;
}): string {
  const origin = (options.siteOrigin || CANONICAL_SITE_ORIGIN).replace(/\/+$/, '');
  const canonicalUrl = buildCanonicalUrl(options.path, origin);
  const ogImageUrl = `${origin}${SITE_METADATA.ogImagePath}`;

  return `<!doctype html>
<html lang="en-GB">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${escapeHtml(options.title)}</title>
    <meta name="description" content="${escapeHtml(options.description)}" />
    <meta name="author" content="${escapeHtml(OWNER_IDENTITY.fullName)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta name="theme-color" content="#2563EB" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <meta property="og:site_name" content="Jeycyn Solutions" />
    <meta property="og:title" content="${escapeHtml(options.title)}" />
    <meta property="og:description" content="${escapeHtml(options.description)}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtml(options.title)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(options.title)}" />
    <meta name="twitter:description" content="${escapeHtml(options.description)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
    <meta name="twitter:image:alt" content="${escapeHtml(options.title)}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />
    <script type="application/ld+json">${serializeJsonLd(options.jsonLd)}</script>
    <style>${SHARED_STYLES}</style>
  </head>
  <body>
    <a class="skip-link" href="#main-content">Skip to main content</a>
    ${renderHeader(options.path)}
    <main id="main-content" class="wrap">
      ${options.bodyHtml}
    </main>
    ${renderFooter()}
    ${options.extraScripts ?? ''}
  </body>
</html>
`;
}

export function renderServicePageHtml(
  service: ServicePageDefinition,
  siteOrigin: string = CANONICAL_SITE_ORIGIN
): string {
  const relatedCards = service.relatedServices
    .map(
      (link) => `<a class="card card-link" href="${link.href}">
        <h3>${escapeHtml(link.label)}</h3>
        <p>${escapeHtml(link.description)}</p>
        <span class="card-cta">Explore service &rarr;</span>
      </a>`
    )
    .join('\n      ');

  const contactHref = `/contact?topic=${encodeURIComponent(service.enquiryTopic)}`;
  const bodyHtml = `${renderBreadcrumbs([
    { name: 'JEYCYN OS', href: '/' },
    { name: 'About', href: '/about' },
    { name: service.shortLabel },
  ])}
  <article>
    <header class="hero">
      <p class="eyebrow">${escapeHtml(service.eyebrow)} · Jeycyn Solutions</p>
      <h1>${escapeHtml(service.h1)}</h1>
      <p class="hero-lead">${escapeHtml(service.intro)}</p>
      <div class="hero-actions">
        <a class="btn-primary" href="${contactHref}">Enquire about this service</a>
        <a class="btn-secondary" href="/">Explore JEYCYN OS portfolio</a>
      </div>
    </header>
    ${service.sections.map(renderSection).join('\n    ')}
    <section class="section" aria-labelledby="service-area">
      <h2 id="service-area">${escapeHtml(service.serviceArea.heading)}</h2>
      <p><strong>${escapeHtml(service.serviceArea.summary)}</strong></p>
      <p>${escapeHtml(service.serviceArea.detail)}</p>
    </section>
    <section class="section" aria-labelledby="related-services">
      <h2 id="related-services">Related Services</h2>
      <div class="grid-2">
        ${relatedCards}
        <a class="card card-link" href="/about">
          <h3>About Jeycyn Solutions</h3>
          <p>How ${escapeHtml(OWNER_IDENTITY.fullName)} operates Jeycyn Solutions alongside JEYCYN OS.</p>
          <span class="card-cta">Read overview &rarr;</span>
        </a>
      </div>
    </section>
    <section class="cta-band" aria-labelledby="service-cta">
      <h2 id="service-cta">${escapeHtml(service.ctaHeading)}</h2>
      <p>${escapeHtml(service.ctaBody)}</p>
      <div class="hero-actions" style="margin-top:0;">
        <a class="btn-primary" href="${contactHref}">Send an enquiry</a>
        <a class="btn-secondary" href="/contact">View confirmed contact channels</a>
      </div>
    </section>
  </article>`;

  return renderDocument({
    path: service.path,
    title: service.title,
    description: service.metaDescription,
    jsonLd: buildServiceJsonLd(
      {
        path: service.path,
        name: service.h1,
        serviceType: service.serviceType,
        description: service.metaDescription,
        breadcrumbLabel: service.shortLabel,
        deliveryMode: service.serviceArea.deliveryMode,
      },
      siteOrigin
    ),
    bodyHtml,
    siteOrigin,
  });
}

export function renderAboutPageHtml(siteOrigin: string = CANONICAL_SITE_ORIGIN): string {
  const serviceCards = SERVICE_PAGES.map(
    (svc) => `<a class="card card-link" href="${svc.path}">
        <h3>${escapeHtml(svc.h1)}</h3>
        <p>${escapeHtml(svc.metaDescription)}</p>
        <span class="card-cta">Learn more &rarr;</span>
      </a>`
  ).join('\n      ');

  const bodyHtml = `${renderBreadcrumbs([
    { name: 'JEYCYN OS', href: '/' },
    { name: 'About' },
  ])}
  <article>
    <header class="hero">
      <p class="eyebrow">${escapeHtml(ABOUT_PAGE.eyebrow)}</p>
      <h1>${escapeHtml(ABOUT_PAGE.h1)}</h1>
      <p class="hero-lead">${escapeHtml(ABOUT_PAGE.intro)}</p>
      <div class="hero-actions">
        <a class="btn-primary" href="/contact">Make an enquiry</a>
        <a class="btn-secondary" href="/">Launch JEYCYN OS</a>
      </div>
    </header>
    <section class="section" aria-labelledby="brand-architecture">
      <h2 id="brand-architecture">How Everything Connects</h2>
      <div class="grid-2">
        <div class="card">
          <h3>Jeycyn Solutions</h3>
          <p>The commercial technology services brand under which practical client work is scoped, delivered and supported across digital, IT, physical security and design needs.</p>
        </div>
        <div class="card">
          <h3>${escapeHtml(OWNER_IDENTITY.fullName)} (${escapeHtml(OWNER_IDENTITY.alias)})</h3>
          <p>The operator behind Jeycyn Solutions — ${escapeHtml(OWNER_IDENTITY.role.toLowerCase())}, responsible directly for communication, planning and delivery.</p>
        </div>
        <div class="card">
          <h3>JEYCYN OS</h3>
          <p>The interactive portfolio platform showcasing the operator&rsquo;s capabilities, technical focus areas and published projects in a desktop-inspired web environment.</p>
        </div>
      </div>
    </section>
    <section class="section" aria-labelledby="services-overview">
      <h2 id="services-overview">Technology Services Offered</h2>
      <p>Each service has its own dedicated overview explaining what can be scoped and what details help when getting in touch.</p>
      <div class="grid-2">
        ${serviceCards}
      </div>
    </section>
    <section class="section" aria-labelledby="service-area">
      <h2 id="service-area">Service Area &amp; Delivery Model</h2>
      <p>${escapeHtml(SERVICE_AREA.summary)}</p>
      <ul class="list-clean">
        <li><strong>Across Kenya:</strong> Enquiries are welcome for web development, computer repair and IT support, CCTV installation, access control installation and graphic design.</li>
        <li><strong>International clients:</strong> Web development, software services and graphic design are delivered remotely. Software troubleshooting may also be offered remotely where practical.</li>
        <li><strong>On-site work:</strong> ${escapeHtml(SERVICE_AREA.onsiteNote)}</li>
      </ul>
    </section>
    <section class="section" aria-labelledby="approach">
      <h2 id="approach">Approach to Solving Client Problems</h2>
      <ul class="list-clean">
        <li><strong>Understand before building:</strong> Start by clarifying what problem actually needs solving, who will use the result and what constraints apply.</li>
        <li><strong>Keep solutions practical:</strong> Favour maintainable websites, dependable setups and clear visuals over unnecessary complexity.</li>
        <li><strong>Communicate plainly:</strong> Explain options, trade-offs and next steps in straightforward language without jargon.</li>
        <li><strong>Honesty about scope:</strong> Be upfront about what is confirmed, what needs site assessment and what falls outside a given engagement.</li>
      </ul>
    </section>
    <section class="cta-band" aria-labelledby="about-cta">
      <h2 id="about-cta">Ready to discuss a requirement?</h2>
      <p>Send a message through the enquiry page or explore technical work directly inside the interactive JEYCYN OS desktop.</p>
      <div class="hero-actions" style="margin-top:0;">
        <a class="btn-primary" href="/contact">Contact Jeycyn Solutions</a>
        <a class="btn-secondary" href="/">Explore JEYCYN OS</a>
      </div>
    </section>
  </article>`;

  return renderDocument({
    path: ABOUT_PAGE.path,
    title: ABOUT_PAGE.title,
    description: ABOUT_PAGE.metaDescription,
    jsonLd: buildAboutJsonLd(siteOrigin),
    bodyHtml,
    siteOrigin,
  });
}

export function renderContactPageHtml(siteOrigin: string = CANONICAL_SITE_ORIGIN): string {
  const topicOptions = [
    'Website & Web Application Development',
    'Computer Repair & IT Support',
    'CCTV Installation',
    'Access Control Installation',
    'Graphic Design',
    'General Enquiry',
    'Collaboration',
    'Systems Architecture',
  ]
    .map((topic) => `<option value="${escapeHtml(topic)}">${escapeHtml(topic)}</option>`)
    .join('\n          ');

  const bodyHtml = `${renderBreadcrumbs([
    { name: 'JEYCYN OS', href: '/' },
    { name: 'Contact' },
  ])}
  <article>
    <header class="hero">
      <p class="eyebrow">${escapeHtml(CONTACT_PAGE.eyebrow)}</p>
      <h1>${escapeHtml(CONTACT_PAGE.h1)}</h1>
      <p class="hero-lead">${escapeHtml(CONTACT_PAGE.intro)}</p>
    </header>
    <div class="grid-2" style="align-items:start;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);margin-top:0;">
      <section class="section" aria-labelledby="enquiry-form-heading" style="margin-bottom:0;">
        <h2 id="enquiry-form-heading">Send an Enquiry</h2>
        <p>Enquiries are processed through the same server-validated contact endpoint used inside JEYCYN OS. If you need on-site work such as CCTV, access control or hardware support, please mention your general town or area in Kenya.</p>
        <form id="contact-enquiry-form" novalidate style="margin-top:18px;">
          <div class="honeypot" aria-hidden="true">
            <label for="contact-website">Leave this field blank</label>
            <input id="contact-website" name="website" type="text" tabindex="-1" autocomplete="off" />
          </div>
          <div class="field">
            <label for="contact-name">Your name</label>
            <input id="contact-name" name="name" type="text" required minlength="2" maxlength="120" autocomplete="name" placeholder="Full name" />
            <p class="field-error" id="error-senderName" hidden></p>
          </div>
          <div class="field">
            <label for="contact-email">Your email address</label>
            <input id="contact-email" name="email" type="email" required autocomplete="email" placeholder="you@example.com" />
            <p class="field-error" id="error-senderEmail" hidden></p>
          </div>
          <div class="field">
            <label for="contact-topic">Service or topic</label>
            <select id="contact-topic" name="topic">
              ${topicOptions}
            </select>
          </div>
          <div class="field">
            <label for="contact-message">How can we help?</label>
            <textarea id="contact-message" name="message" required minlength="15" maxlength="4000" placeholder="Briefly describe what you need help with…"></textarea>
            <p class="field-error" id="error-message" hidden></p>
          </div>
          <button type="submit" id="contact-submit" class="btn-primary">Send enquiry</button>
          <div id="contact-status" class="form-status" role="status" aria-live="polite" hidden></div>
        </form>
        <noscript>
          <div class="form-status" style="margin-top:16px;">
            JavaScript is required to submit the online form directly. You can write by email to
            <a href="mailto:${escapeHtml(OWNER_IDENTITY.email)}">${escapeHtml(OWNER_IDENTITY.email)}</a>.
          </div>
        </noscript>
      </section>
      <div style="display:grid;gap:20px;">
        <section class="section" aria-labelledby="confirmed-channels" style="margin-bottom:0;">
          <h2 id="confirmed-channels">Confirmed Contact Channels</h2>
          <table class="status-table">
            <tbody>
              <tr>
                <th scope="row">Commercial brand</th>
                <td>Jeycyn Solutions</td>
              </tr>
              <tr>
                <th scope="row">Operator</th>
                <td>${escapeHtml(OWNER_IDENTITY.fullName)} (${escapeHtml(OWNER_IDENTITY.alias)})</td>
              </tr>
              <tr>
                <th scope="row">Email</th>
                <td><a href="mailto:${escapeHtml(OWNER_IDENTITY.email)}">${escapeHtml(OWNER_IDENTITY.email)}</a></td>
              </tr>
              <tr>
                <th scope="row">Online enquiry form</th>
                <td>Available on this page and inside <a href="/">JEYCYN OS</a></td>
              </tr>
              <tr>
                <th scope="row">Service area</th>
                <td>Kenya-wide; remote web, software and design internationally</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section class="section" aria-labelledby="unsupplied-details" style="margin-bottom:0;">
          <h2 id="unsupplied-details">Information Not Yet Supplied</h2>
          <p>To keep public business details accurate, the following items are intentionally omitted until verified by the owner:</p>
          <ul class="list-clean">
            <li>Telephone and WhatsApp numbers</li>
            <li>Physical street or office address</li>
            <li>Fixed opening hours</li>
            <li>External social profile links</li>
          </ul>
        </section>
        <section class="section" aria-labelledby="client-feedback" style="margin-bottom:0;">
          <h2 id="client-feedback">Worked With Us Already?</h2>
          <p>Existing clients can submit a review for owner moderation on the <a href="/review">client review form</a>.</p>
        </section>
      </div>
    </div>
  </article>`;

  return renderDocument({
    path: CONTACT_PAGE.path,
    title: CONTACT_PAGE.title,
    description: CONTACT_PAGE.metaDescription,
    jsonLd: buildContactJsonLd(siteOrigin),
    bodyHtml,
    extraScripts: '<script src="/contact-form.js" defer></script>',
    siteOrigin,
  });
}

export function getAllCommercialPagesHtml(
  siteOrigin: string = CANONICAL_SITE_ORIGIN
): Array<{ path: CommercialRoutePath; fileName: string; html: string }> {
  return [
    {
      path: ABOUT_PAGE.path,
      fileName: 'about/index.html',
      html: renderAboutPageHtml(siteOrigin),
    },
    {
      path: CONTACT_PAGE.path,
      fileName: 'contact/index.html',
      html: renderContactPageHtml(siteOrigin),
    },
    ...SERVICE_PAGES.map((service) => ({
      path: service.path,
      fileName: `${service.path.replace(/^\/+/, '')}/index.html`,
      html: renderServicePageHtml(service, siteOrigin),
    })),
  ];
}

export function renderCommercialRouteHtml(
  routePath: string,
  siteOrigin: string = CANONICAL_SITE_ORIGIN
): string | null {
  const normalized = routePath.replace(/\/+$/, '') || '/';
  if (normalized === '/about') return renderAboutPageHtml(siteOrigin);
  if (normalized === '/contact') return renderContactPageHtml(siteOrigin);
  const service = SERVICE_PAGES.find((s) => s.path === normalized);
  return service ? renderServicePageHtml(service, siteOrigin) : null;
}
