# Wallet and mining release checks

This branch is for testing. Keep the installed production app and its data intact. Use disposable wallets, staging users and test assets. Never paste recovery phrases, signing keys, private notes, login codes or pairing links into reports.

## Evidence so far

* The tester reported success on the earlier Lab A build after the mobile browser return fix. The earlier five minute idle run kept one PID. Android had recorded low memory exits in earlier runs.
* Offline tests cover malformed backup shapes, missing account metadata, stale quotes, token approval ordering, mining and task taps, and the Android monitor parser. The separate Portal suite simulates consent, refresh, account changes and disconnects.
* Run node tools/recovery-lab/verify-all.mjs with project dependencies installed. Any missing test is a blocker. Run node tools/recovery-lab/run.mjs --wallet-check to inspect an unsigned original-package build. It does not install or publish.
* Build Lab A with node tools/recovery-lab/run.mjs --candidate A and update only the existing isolated package with node tools/recovery-lab/run.mjs --update-candidate A.

## Device and service checks still required

Record the commit, APK digest, Android version, network, outcome and any redacted error for each check.

- [ ] Restore a disposable multi-account backup on a clean secondary device. Compare addresses, labels, notes, spent state and balances. Verify wrong password, cancelled biometric login, lock, restart and password change. Confirm old backup recovery and legacy migration without overwriting newer data.
- [ ] Use two accounts on chain 7171. Compare shield, private transfer, unshield, public send, receipts and both histories against the explorer after restart. Verify cancellation, insufficient fees, wrong network and interrupted submission. Never retry an unknown transaction before reconciling its status.
- [ ] Test BTC, ETH, SOL, Ethereum and Solana USDT and USDC with controlled fixtures. Check receive addresses, fees, maximum spend, failed broadcasts and recipient history. Independently verify swap contract targets, actual payloads, allowances, minimum output, settlement and refunds before live use. Quote metadata checks alone cannot verify transaction contents.
- [ ] Connect by explicit tap, minimize three times, return on the same account, switch accounts, reject, approve and disconnect. Refresh a previously approved desktop tab and open a fresh tab. Check relay failures on mobile data and WiFi. Lab A DNS recovery and direct test signing are lab features. Verify the chosen production path separately.
- [ ] Check start, stop, claim, daily streak, tasks, referral attribution, leaderboard, arena and sign out with staging users. Reconcile server totals after concurrent claims from two devices, offline recovery and account changes. Local tap guards do not enforce server idempotency.
- [ ] Open Lab A and run node tools/recovery-lab/monitor-candidate.mjs during ten minutes of switching tabs, accounts, mining and backgrounding. Repeat after cooling down. Inspect PID changes, memory trends, WebViews, temperature and battery under comparable conditions. Check Android exit history and profile power separately.
- [ ] Before distribution, confirm the highest Play version code and select a higher unused code. Source still reports 1.3.3 code 16. Verify signing identity, bundled HTTPS assets, production endpoints, permission list, telemetry redaction and rollback plan. Test a Play internal track upgrade over the existing mining app on a spare device with test data. Verify login, cached rewards, referrals, notifications and wallet state survive. Lab A has a separate app ID and cannot demonstrate this migration.
