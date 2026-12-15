import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadEnv } from 'vite';

// Allow just the selected API origin in the packaged WebView.
const base = loadEnv('production', process.cwd(), 'VITE_API_BASE_URL').VITE_API_BASE_URL?.trim();
if (!base) throw new Error('Set VITE_API_BASE_URL before bundling the Windows app.');
const url = new URL(base);
if (!['http:', 'https:'].includes(url.protocol) || url.href !== url.origin + '/') {
  throw new Error('VITE_API_BASE_URL must be an HTTP(S) origin without credentials or paths.');
}
const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const csp = config.app.security.csp.replace("connect-src 'self'", "connect-src 'self' " + url.origin);
mkdirSync('src-tauri/target', { recursive: true });
writeFileSync('src-tauri/target/api-config.json', JSON.stringify({ app: { security: { csp } } }));
