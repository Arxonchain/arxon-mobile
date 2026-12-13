import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { loadEnv } from 'vite';

const env = loadEnv('production', process.cwd(), 'VITE_');
if (env.VITE_ARXON_UI_V2 !== 'true') {
  console.error('[build] Wallet builds require VITE_ARXON_UI_V2=true');
  process.exit(1);
}

let gitSha = 'local';
try {
  gitSha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
} catch {
  /* not a git repo in CI edge cases */
}

const gamesMaintenance = env.VITE_GAMES_MAINTENANCE === 'true';
const appMaintenance = env.VITE_APP_MAINTENANCE === 'true';

const payload = {
  version: gitSha,
  builtAt: new Date().toISOString(),
  // Stamped for OTA verification (Play WebView + pages.dev).
  uiV2: true,
  mode: 'v2-wallet',
  gamesMaintenance,
  appMaintenance,
};

writeFileSync('public/web-bundle-version.json', `${JSON.stringify(payload, null, 2)}\n`);
console.log('[build] web-bundle-version.json →', payload);
