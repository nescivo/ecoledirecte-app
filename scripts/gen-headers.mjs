// Generates public/_headers (Cloudflare Pages) from server/headers.mjs, to keep a single source of truth.
import { writeFileSync } from 'node:fs';
import { SECURITY_HEADERS } from '../server/headers.mjs';

const lines = [
  '# Security headers (Cloudflare Pages). Generated from server/headers.mjs: npm run headers',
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
