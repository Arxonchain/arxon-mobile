/**
 * Fail the OTA/CI build if dist is missing V2 wallet markers.
 * Guards against accidental classic (mining-only) deploys to pages.dev.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const assetsDir = join(dist, 'assets');

if (!existsSync(assetsDir)) {
  console.error('[verify-ota-v2] missing dist/assets — run the V2 build first');
  process.exit(1);
}

const versionPath = join(dist, 'web-bundle-version.json');
if (!existsSync(versionPath)) {
  console.error('[verify-ota-v2] missing dist/web-bundle-version.json');
  process.exit(1);
}

const version = JSON.parse(readFileSync(versionPath, 'utf8'));
const files = readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
const blob = files.map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');

const checks = [
  { name: 'Wallet', ok: blob.includes('/balances') },
  { name: 'WalletConnect', ok: blob.includes('/connect') },
  { name: 'Mining', ok: blob.includes('/mine') },
  { name: 'Arena', ok: blob.includes('/arena') },
  { name: 'Wallet QR scanner', ok: blob.includes('Scan WalletConnect QR') },
  { name: 'No retired game chunks', ok: !files.some(f => /WordForge|GamingHubPage|ForgeStatsPage/.test(f)) },
];

const MINING_PROJECT_REF = 'oztccmrhiawleucdluwb';
const FORBIDDEN_PROJECT_REF = 'knfpmzjghbjnlnarsivs';

const dbChecks = [
  {
    name: 'Mining App Supabase project',
    ok: blob.includes(MINING_PROJECT_REF) || blob.includes(`${MINING_PROJECT_REF}.supabase.co`),
  },
  {
    name: 'No website Supabase project',
    ok: !blob.includes(FORBIDDEN_PROJECT_REF),
  },
];

const failed = checks.filter((c) => !c.ok);
const dbFailed = dbChecks.filter((c) => !c.ok);
if (failed.length || dbFailed.length) {
  console.error('[verify-ota-v2] FAIL — dist does not look like full V2 wallet OTA:');
  for (const f of failed) console.error(`  - missing: ${f.name}`);
  for (const f of dbFailed) console.error(`  - DB isolation: ${f.name}`);
  console.error('Build with: VITE_ARXON_UI_V2=true npm run build');
  process.exit(1);
}

if (version.uiV2 !== true || version.mode !== 'v2-wallet') {
  console.error('[verify-ota-v2] FAIL — web-bundle-version.json flags not V2 wallet:', version);
  process.exit(1);
}

console.log('[verify-ota-v2] OK — full V2 wallet markers present', {
  version: version.version,
  builtAt: version.builtAt,
  uiV2: version.uiV2,
  mode: version.mode,
  jsFiles: files.length,
});
