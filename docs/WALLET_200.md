# Android wallet 2.0.0 (19) · candidate 1

The production listing is xyz.arxonchain.app. This branch is for internal acceptance. Keep main and OTA unchanged. Never commit credentials, recovery data or signed binaries.

| Revision | Purpose |
| --- | --- |
| bd63871b6cf74a5b3666667c3c5de4c624b61b4d | 1.3.4 baseline |
| 1abc1d562db0af2b967b764597522aafbf547ac5 | 1.3.5 (18) bundled candidate |
| release/wallet-2.0.0-rc.1 | Wallet and mining integration, v2.0.0-rc.1 |

The installed Play version must be identified in Play Console. Reserve v2.0.0 for the accepted build.

## Local verification

Use Node 24 and npm ci. Run npx tsc -p tsconfig.app.json, npx vitest run, node tools/recovery-lab/verify-all.mjs and node tools/recovery-lab/release-checks.cjs. These tests use fixtures. Verify the updated Supabase client declarations against deployed tables, RPCs and policies separately. No database migration is included.

The review covered password protection, legacy secret migration, vault note scanning, payment state, fee review, linked accounts and claim refreshes. The shield maximum uses the submitted gas limit. The actual fee comes from the mined receipt. A failed submission with a hash can still incur a fee.

## Candidate packaging

Use the production flags in WALLET_135.md with VITE_APP_VERSION=2.0.0, the existing public Supabase settings and bundled WebView. RC1 reuses the signed build 18 native payload (input SHA256 98fd52a96acf10a2dedbfd4acaa7141b623677af4fece04ee9d2e9738de25ba1). It replaces the web assets, keeps Cordova support, stamps the bundle metadata and updates the Android manifest. The arm64 native libraries and DEX are unchanged. This is not a clean Android compilation. Verify the upload certificate and run bundletool validate. Rebuild natively before promotion and retest if any bytes change.

## Release gates

1. Confirm build 19 is available, device coverage is acceptable and Play signing is unchanged. Use the Play internal test track with the existing store install. Never uninstall or clear data during this check.
2. With a test account, record user ID, points, active session, referral and task history. Update in place. If the previous WebView used a remote origin, localhost may require a fresh login. Compare the same account after login, restart and offline recovery. Stop on any discrepancy.
3. Check wallet creation, recovery, biometric unlock, separate sign outs and backup restore using disposable data. Confirm account addresses after restart. Verify that no sensitive data appears in logs or previews.
4. Link, disconnect and switch accounts. Verify the server credits only the linked address once. Test a 0.1 tARX shield, private payment, unshield and public transfer. Compare review, receipt, chain status, balance deltas and actual gas cost. Test price increases, offline retries and reverted transactions.
5. Require independent wallet security review and device acceptance before production. Retain earlier tags for diagnosis. Android rollback requires a higher version code and compatible storage.
