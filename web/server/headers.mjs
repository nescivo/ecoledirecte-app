// En-têtes de sécurité du site (repris dans public/_headers pour Cloudflare Pages).
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // Styles : feuille du site + mise en forme des messages EcoleDirecte (attributs style).
  "style-src 'self' 'unsafe-inline'",
  // Images des messages et couvertures des manuels (hébergées ailleurs), fichiers téléchargés.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
};
