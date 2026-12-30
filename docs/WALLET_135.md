# Arxon 1.3.5 (18)

Use the bundled wallet release path on Windows. The separate legacy OTA workflow does not package the staged native prover. Have the reviewed arm64 V2 library and its sha256 file under android/build/arxon-v2, the Android SDK, Java 21, Node 24 and project dependencies ready. Keep the Firebase configuration and signing credentials outside Git.

```powershell
$env:CAPACITOR_BUNDLE_LOCAL="true"
$env:CAPACITOR_LIVE_USB="false"
$env:VITE_WALLET_SHELL="true"
$env:VITE_ARXON_UI_V2="true"
$env:VITE_ARXON_PHRASE_CHECK="1"
node tools/recovery-lab/release-checks.cjs
npx vite build --mode production
npx cap sync android
node tools/recovery-lab/run.mjs --wallet-check
```

Check each exit code before continuing. The unsigned outputs go to android/build/wallet-v2. Validate the AAB with bundletool, verify the upload certificate after signing and use Play internal testing to check an upgrade. A separate test ID cannot validate upgrades, OAuth callbacks or Play signing.

Check the live .org confirmation and reset routes, Supabase redirect settings, sender domain, Turnstile hostnames, and referral attribution before rollout. Changes to local scripts do not change hosted settings. Do not ship a second version code 18 if Play has already accepted it.
