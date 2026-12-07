// shared/utils/redirect.ts

// Only same-site page paths may follow login, so a crafted ?redirect= cannot send people away.
const REDIRECT_BASE = 'http://redirect.invalid';

export function getSafeRedirectPath(value: unknown, fallback = '/sessions') {
  if (typeof value !== 'string') return fallback;
  // Browsers read a backslash as "/" and drop tabs and newlines, so "/\host" would leave the site.
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;

  let url: URL;
  try {
    url = new URL(value, REDIRECT_BASE);
  } catch {
    return fallback;
  }

  if (url.origin !== REDIRECT_BASE || url.pathname.startsWith('/api/')) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
