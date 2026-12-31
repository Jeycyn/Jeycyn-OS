import { CANONICAL_SITE_ORIGIN, SITE_METADATA } from './site.ts';

export type AppShellRoute = 'home' | 'review' | 'admin';

const REVIEW_ROOT_FALLBACK = `<main style="max-width:640px;margin:48px auto;padding:32px;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#0f172a;background:#f6f8fb;border:1px solid #e2e8f0;border-radius:16px;">
        <h1 style="margin:0 0 12px;font-size:26px;letter-spacing:-0.02em;">Share a Client Review</h1>
        <p style="margin:0 0 16px;color:#334155;">
          Thank you for working with Jeycyn Solutions, operated by Jeffbyron Onyango.
          Use this page to share an honest client review — no account is required.
        </p>
        <p style="margin:0 0 20px;color:#475569;">
          Submissions are moderated by the owner before appearing publicly on JEYCYN OS.
          English and Kiswahili are supported when JavaScript is enabled.
        </p>
        <a href="/" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;">Return to JEYCYN OS</a>
      </main>`;

const ADMIN_ROOT_FALLBACK = `<main style="max-width:480px;margin:64px auto;padding:32px;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#0f172a;background:#f6f8fb;border:1px solid #e2e8f0;border-radius:16px;">
        <h1 style="margin:0 0 12px;font-size:22px;">JEYCYN OS Private CMS</h1>
        <p style="margin:0;color:#475569;">Owner authentication is required to access this workspace.</p>
      </main>`;

function replaceMetaContent(html: string, attr: 'name' | 'property', key: string, value: string): string {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<meta\\s+${attr}="${escapedKey}"\\s+content="[^"]*"\\s*/?>`, 'i');
  return html.replace(pattern, `<meta ${attr}="${key}" content="${value}" />`);
}

function removeTag(html: string, pattern: RegExp): string {
  return html.replace(pattern, '\n    ');
}

function replaceRootFallback(html: string, replacement: string): string {
  return html.replace(
    /<!--APP_ROOT_FALLBACK_START-->[\s\S]*?<!--APP_ROOT_FALLBACK_END-->/,
    `<!--APP_ROOT_FALLBACK_START-->\n      ${replacement}\n      <!--APP_ROOT_FALLBACK_END-->`
  );
}

/**
 * Transforms built index.html for route-specific raw HTML metadata, robots directives,
 * canonical rules, and crawlable pre-hydration fallback content.
 */
export function applySeoHtml(
  rawHtml: string,
  options: { route: AppShellRoute; siteOrigin?: string }
): string {
  const effectiveOrigin = (options.siteOrigin || CANONICAL_SITE_ORIGIN).replace(/\/+$/, '');
  let html =
    effectiveOrigin !== CANONICAL_SITE_ORIGIN
      ? rawHtml.split(CANONICAL_SITE_ORIGIN).join(effectiveOrigin)
      : rawHtml;

  if (options.route === 'admin') {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${SITE_METADATA.adminTitle}</title>`);
    html = replaceMetaContent(html, 'name', 'robots', 'noindex, nofollow, noarchive');
    html = removeTag(html, /\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>\s*/i);
    html = removeTag(html, /\s*<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>\s*/i);
    html = removeTag(html, /\s*<script\s+type="application\/ld\+json">[\s\S]*?<\/script>\s*/i);
    html = replaceRootFallback(html, ADMIN_ROOT_FALLBACK);
    return html;
  }

  if (options.route === 'review') {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${SITE_METADATA.reviewTitle}</title>`);
    html = replaceMetaContent(html, 'name', 'description', SITE_METADATA.reviewDescription);
    html = replaceMetaContent(html, 'name', 'robots', 'noindex, follow');
    html = replaceMetaContent(html, 'property', 'og:title', SITE_METADATA.reviewTitle);
    html = replaceMetaContent(html, 'property', 'og:description', SITE_METADATA.reviewDescription);
    html = replaceMetaContent(html, 'name', 'twitter:title', SITE_METADATA.reviewTitle);
    html = replaceMetaContent(html, 'name', 'twitter:description', SITE_METADATA.reviewDescription);
    html = removeTag(html, /\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>\s*/i);
    html = removeTag(html, /\s*<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>\s*/i);
    html = removeTag(html, /\s*<script\s+type="application\/ld\+json">[\s\S]*?<\/script>\s*/i);
    html = replaceRootFallback(html, REVIEW_ROOT_FALLBACK);
    html = html.replace(
      /<h1([^>]*)>Jeycyn Solutions — Jeffbyron Onyango<\/h1>/i,
      '<h1$1>Share a Client Review — Jeycyn Solutions</h1>'
    );
    html = html.replace(
      /JavaScript is required to run the interactive JEYCYN OS desktop experience\.\s*An overview of Jeycyn Solutions and confirmed focus areas is provided below\./i,
      'JavaScript is required to submit a client review on this page.'
    );
    return html;
  }

  return html;
}
