// Génère public/_headers (Cloudflare Pages) à partir de server/headers.mjs, pour garder une seule source.
import { writeFileSync } from 'node:fs';
import { SECURITY_HEADERS } from '../server/headers.mjs';

const lines = [
  '# En-têtes de sécurité (Cloudflare Pages). Généré depuis server/headers.mjs : npm run headers',
  '/*',
  ...Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`),
  '',
  '/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/sw.js',
  '  Cache-Control: no-cache',
  '',
];
writeFileSync(new URL('../public/_headers', import.meta.url), lines.join('\n'));
