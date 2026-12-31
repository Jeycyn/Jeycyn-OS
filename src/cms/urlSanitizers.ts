const SAFE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isSafeHttpUrl(value: string): boolean {
  if (!value || /[\s\x00-\x1f\x7f]/.test(value)) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    if (!parsed.hostname) return false;
    return true;
  } catch {
    return false;
  }
}

export function isSafeChannelHref(value: string): boolean {
  if (value.startsWith('mailto:')) {
    const emailPart = value.slice('mailto:'.length).trim();
    return SAFE_EMAIL_REGEX.test(emailPart);
  }
  return isSafeHttpUrl(value);
}

export function sanitizeHttpUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return isSafeHttpUrl(trimmed) ? trimmed : undefined;
}

export function sanitizeChannelHref(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return isSafeChannelHref(trimmed) ? trimmed : undefined;
}

/**
 * Allows https:, http:, and safe single-leading-slash relative paths (blocks protocol-relative //,
 * backslashes, traversal segments including %2e%2e, control chars, javascript:, vbscript:, and data:).
 * Optional allowBlob is strictly for local file previews.
 */
export function sanitizeMediaSrc(
  value?: string | null,
  options?: { allowBlob?: boolean }
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (trimmed.includes('\\')) return undefined;
    if (/(?:^|\/)\.\.(?:\/|$|\?|#)/.test(trimmed)) return undefined;
    try {
      const decoded = decodeURIComponent(trimmed);
      if (decoded.includes('\\') || /(?:^|\/)\.\.(?:\/|$|\?|#)/.test(decoded)) {
        return undefined;
      }
    } catch {
      return undefined;
    }
    return trimmed;
  }
  if (options?.allowBlob && trimmed.startsWith('blob:')) {
    return trimmed;
  }
  return isSafeHttpUrl(trimmed) ? trimmed : undefined;
}

export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function sanitizeMailtoHref(
  email?: string | null,
  params?: { subject?: string; body?: string }
): string | undefined {
  if (!email) return undefined;
  const trimmed = email.trim();
  if (!SAFE_EMAIL_REGEX.test(trimmed)) return undefined;
  const base = `mailto:${trimmed}`;
  if (!params?.subject && !params?.body) return base;
  const qs = new URLSearchParams();
  if (params.subject) qs.set('subject', params.subject);
  if (params.body) qs.set('body', params.body);
  return `${base}?${qs.toString()}`;
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isSafeHttpsMp4Url(value: string): boolean {
  if (!isSafeHttpUrl(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.pathname.toLowerCase().endsWith('.mp4');
  } catch {
    return false;
  }
}
