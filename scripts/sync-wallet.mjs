// Only this private Android command opts into bundled web assets.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
execFileSync(process.execPath, [require.resolve('@capacitor/cli/bin/capacitor'), 'sync', 'android'], {
  stdio: 'inherit',
  env: { ...process.env, CAPACITOR_BUNDLE_LOCAL: 'true', CAPACITOR_LIVE_USB: 'false' },
});
const config = JSON.parse(readFileSync('android/app/src/main/assets/capacitor.config.json', 'utf8'));
if (config.server?.url) throw new Error('Expected the local wallet bundle');
