# Wallet and Mining screen review

This inventory includes preview and alternate states. A listed screen still needs device verification unless explicitly marked. Use disposable accounts for recovery and stop before any transaction or external submission.

## Wallet

For each screen, check Back, keyboard, small-screen scrolling, hidden balances, dark background, and any loading, error and empty states. Use #050505 for the page, #0B0B0C for dark cards and retain light balance cards.

### 01 · Welcome & intro

Check first launch, skip, Back and access to Mining before setup.

- [ ] 01.01 Welcome (`splash`, splash)
- [ ] 01.01 Welcome – Gateway (`gateway`, hero)
- [ ] Slide 15 (`slide15`, hero)
- [ ] Slide 16 (`slide16`, hero)

### 02 · Create wallet

Check validation, password visibility, confirmation, interruption and restart.

- [ ] 02.01 Create password (`create`, form)
- [ ] 02.02 Back up your wallet – Google Drive selected (`backup`, choice)
- [ ] 02.03 Back up your wallet – Manual backup selected (`backup-manual`, choice)

### 03 · Backup – Google Drive

Review cancellation, offline errors and retry without replacing an existing backup.

- [ ] 03.01 Google Drive – Connect (`drive-connect`, hero)
- [ ] 03.02 Google Drive – Confirm password (`drive-confirm`, form)
- [ ] 03.03 Wallet created (Google Drive backup) (`drive-done`, success)

### 04 · Backup – Recovery phrase

Use a disposable wallet only. Check word order, confirmation and hidden state after backgrounding.

- [ ] 04.01 Caution 1 – Screen privacy (`caution1`, caution)
- [ ] 04.02 Caution 2 – Store offline (`caution2`, caution)
- [ ] 04.03 Caution 3 – Never share (`caution3`, caution)
- [ ] 04.04 Recovery phrase – Hidden (`phrase-hidden`, phrase)
- [ ] 04.05 Recovery phrase – Revealed (`phrase-shown`, phrase)
- [ ] 04.06 Confirm phrase (`phrase-confirm`, confirm)
- [ ] 04.07 Wallet created (Recovery phrase backup) (`phrase-done`, success)

### 05 · Import wallet

Test both phrase lengths and key import in isolated storage. Compare derived accounts.

- [ ] 05.01 Import wallet (`import`, form)

### 06 · Finish setup

Check optional biometrics, cancellation, skip and arrival at Home.

- [ ] 06.01 Enable Face ID (`face`, hero)
- [ ] 06.02 Wallet ready (backup skipped or wallet imported) (`ready-skip`, success)

### 07 · Unlock & app requests

Verify cold unlock, auto-lock, rejected requests and dApp origin display.

- [ ] 07.01 Unlock (`unlock`, form)
- [ ] 07.03 Unlock – Wrong password (`unlock-wrong`, form)
- [ ] 07.02 dApp connect request (`dapp`, overlay)
- [ ] 07.04 dApp – Approve transaction (`dapp-tx`, overlay)
- [ ] 07.05 Connected apps (`connected`, list)

### 08 · Home

Check hidden balances, account switch, tap targets and bottom navigation clearance.

- [ ] 08.01 Home – First-timer (`home`, home)
- [ ] Testnet home (`testnet`, home)
- [ ] Public ARX wallet (`public-wallet`, home)
- [ ] Shielded wallet (`shielded-wallet`, home)
- [ ] 08.02 Home – Balance hidden (`home-hidden`, home)
- [ ] 08.03 Home – Funded (`home-funded`, home)
- [ ] 08.04 Home – More (`more`, overlay)
- [ ] 08.05 Home – Funded, after moving to Vault (`home-vaulted`, home)
- [ ] 08.06 Home – Funded, after moving out of Vault (`home-unvaulted`, home)
- [ ] Market (`market`, list)

### 09 · Home – Search, tokens & alerts

Test search misses, duplicate tickers, alerts, and adding or removing a token.

- [ ] 09.01 Search (`search`, form)
- [ ] 09.02 Manage tokens (`manage`, list)
- [ ] 09.03 Add custom token (`add-token`, form)
- [ ] 09.04 Notifications (`notifications`, list)

### 10 · Token detail

Confirm the network, pricing timestamp, balance precision and token-specific activity.

- [ ] 10.01 Token detail – Arxon (first-timer) (`token-arx`, detail)
- [ ] 10.02 Token detail – Bitcoin (first-timer) (`token-btc`, detail)
- [ ] 10.03 Token detail – Ethereum (first-timer) (`token-eth`, detail)
- [ ] 10.10 Token detail – Solana (`token-sol`, detail)
- [ ] 10.04 Token detail – Arxon (funded) (`token-arx-funded`, detail)
- [ ] 10.05 Token detail – Bitcoin (funded) (`token-btc-funded`, detail)
- [ ] 10.06 Token detail – Ethereum (funded) (`token-eth-funded`, detail)
- [ ] 10.07 Token detail – Tether (funded) (`token-usdt`, detail)
- [ ] 10.08 Token detail – Arxon (Home balance, funds in Vault) (`token-arx-split`, detail)
- [ ] 10.09 Token detail – USD Coin (funded) (`token-usdc`, detail)

### 11 · Send

Check address validation, Max, fees, review, rejection and repeat taps without submitting funds.

- [ ] 11.01 Send – Select token (`send-token`, list)
- [ ] 11.02 Send – Select recipient (`send-who`, form)
- [ ] 11.03 Send – Amount (`send-amount`, amount)
- [ ] 11.04 Send – Review (`send-review`, review)
- [ ] 11.05 Send – Success (`send-success`, success)
- [ ] 11.06 Send – Payment privacy (`send-privacy`, list)
- [ ] 11.07 Send – Failed (`send-failed`, caution)
- [ ] 11.08 Send – Scan QR code (`send-qr`, hero)
- [ ] 11.09 Send – Amount (Vault funds excluded) (`send-amount-vault`, amount)

### 12 · Receive & networks

Compare copied addresses and QR data per chain. Check network warnings.

- [ ] 12.01 Receive (`receive`, detail)
- [ ] 12.02 Select network (`network`, list)
- [ ] 12.03 Add network (`add-network`, form)

### 13 · Swap

Use the live SwapLive flow. Check unsupported pairs, quote expiration, fees and cancellation.

- [ ] 13.01 Swap (`swap`, amount)
- [ ] 13.02 Swap – Select token (`swap-token`, list)
- [ ] 13.03 Swap – Review (`swap-review`, review)
- [ ] 13.04 Swap – Success (`swap-success`, success)
- [ ] 13.05 Swap – Vault funds not available (`swap-vault`, amount)

### 14 · Buy

Live Buy currently opens an unavailable page. Decide whether to hide the action or connect a provider.

- [ ] 14.01 Buy – Amount (`buy`, amount)
- [ ] 14.02 Buy – Review (`buy-review`, review)
- [ ] 14.03 Buy – Status (`buy-status`, success)

### 15 · Activity

Verify mixed network order, dates, SOL, private receipts, stale requests and explorer destinations.

- [ ] 15.01 Activity – Empty (`activity-empty`, list)
- [ ] 15.02 Activity (`activity`, list)
- [ ] 15.03 Transaction details (`tx`, detail)
- [ ] 15.04 Activity – Filter (`activity-filter`, overlay)
- [ ] 15.05 Activity – Vault moves (`activity-vault`, list)
- [ ] 15.06 Transaction details – Moved to Vault (`tx-vault`, detail)
- [ ] 15.07 Activity – Filtered: Vault moves (`activity-filtered`, list)
- [ ] 15.08 Activity – Filtered: Vault moves (no results) (`activity-none`, list)

### 16 · Private receipt & disclosure codes

Compare screen and shared receipt fields. Verify disclosure scope, expiry and revoke behavior before release.

- [ ] 16.01 Private receipt (`receipt`, detail)
- [ ] 16.02 Disclosure code – Create (`code-create`, form)
- [ ] 16.03 Disclosure code – Ready (`code-ready`, success)
- [ ] 16.04 Disclosure codes – Log (`code-log`, list)

### 17 · Claim ARX

Check eligibility, offline handling and duplicate claim protection.

- [ ] 17.01 Claim ARX (`claim`, review)
- [ ] 17.02 Claim ARX – Success (`claim-done`, success)

### 18 · Vault & accounts

Verify available and shielded balances, account isolation, refresh and residual amounts.

- [ ] 18.01 Vault – Empty (`vault-empty`, detail)
- [ ] 18.02 Vault (`vault`, detail)
- [ ] 18.03 Move to Vault – Amount (`vault-amount`, amount)
- [ ] 18.04 Move to Vault – Review (`vault-review`, review)
- [ ] 18.05 Moved to Vault – Success (`vault-done`, success)
- [ ] 18.06 Move to Home – Amount (`move-home`, amount)
- [ ] 18.07 Moved to Home – Success (`move-home-done`, success)
- [ ] 18.08 Vault – Empty, no funds on Home (`vault-nofunds`, detail)
- [ ] 18.09 Move to Vault – Amount over available (`vault-over`, amount)
- [ ] 18.10 Move to Vault – Failed (`vault-failed`, caution)
- [ ] 18.11 Switch account (`accounts`, overlay)
- [ ] 18.12 Add account (`add-account`, form)
- [ ] 18.13 Moving to Vault – Pending (`vault-pending`, success)
- [ ] 18.14 Unlock Vault (`vault-lock`, form)
- [ ] 18.15 Unlock Vault – Wrong password (`vault-lock-wrong`, form)
- [ ] 18.16 Move to Vault – Select token (`vault-pick-in`, list)
- [ ] 18.17 Move to Home – Select token (`vault-pick-out`, list)
- [ ] 18.18 Vault – Multiple tokens (`vault-many`, list)
- [ ] 18.19 Unlock Vault – Locked after too many attempts (`vault-locked`, caution)
- [ ] 18.20 Vault – Send options (`vault-send-options`, overlay)
- [ ] 18.28 Shield in – Hidden balance (`shield-explain`, caution)
- [ ] 18.29 Private pay – Wallet (`priv-addr`, form)
- [ ] 18.30 Unshield – Who receives it (`unshield-who`, list)
- [ ] 18.31 Unshield – Address (`unshield-addr`, form)
- [ ] 18.21 Private transfer – Amount (`priv-amount`, amount)
- [ ] 18.22 Private transfer – Review (`priv-review`, review)
- [ ] 18.23 Private transfer – Success (`priv-done`, success)
- [ ] 18.24 Unshield to address – Amount (`unshield-amount`, amount)
- [ ] 18.25 Unshield to address – Review (`unshield-review`, review)
- [ ] 18.26 Unshield to address – Success (`unshield-done`, success)
- [ ] 18.27 Send from Vault – Select token (`vault-send-token`, list)
- [ ] 18.28 Private transfer – Pending (`priv-pending`, success)
- [ ] 18.29 Unshield to address – Pending (`unshield-pending`, success)

### 19 · Account & support

Test profile edits, support submission, errors and return paths.

- [ ] 19.01 Account (`account`, list)
- [ ] 19.02 Currency (`currency`, list)
- [ ] 19.03 Help & support (`help`, list)
- [ ] 19.04 Report a problem (`report`, form)

### 20 · Privacy & security

Verify lock timers, biometric cancellation and password changes with disposable credentials.

- [ ] 20.01 Privacy settings (`privacy`, list)
- [ ] 20.02 Default privacy (`defaults`, list)
- [ ] 20.03 Balance privacy (`balance-privacy`, hero)
- [ ] 20.04 Auto-lock (`autolock`, overlay)
- [ ] 20.05 Face ID & password (`face-settings`, list)
- [ ] 20.06 Change password (`change-pass`, form)
- [ ] 20.07 View phrase – Verify (`view-verify`, form)
- [ ] 20.08 View phrase – Hidden (`view-hidden`, phrase)
- [ ] 20.09 View phrase – Revealed (`view-shown`, phrase)

### 21 · Mining extension

Compare catalog states with the routed Mining dashboard before enabling any old screen.

- [ ] 21.01 Mining – Entry (`mine-entry`, hero)
- [ ] 21.02 Mining – Wallet access request (`mine-access`, overlay)
- [ ] 21.03 Mining – Background & alerts (`mine-bg`, list)
- [ ] 21.04 Mining – Ready (`mine-ready`, success)
- [ ] 21.05 Mining – Permissions (`mine-perms`, list)
- [ ] 21.06 Mining – Dashboard (`mine-dash`, detail)
- [ ] 21.07 Mining – Paused (`mine-paused`, detail)
- [ ] 21.08 Mining – Rewards (`mine-rewards`, list)
- [ ] 21.09 Mining – Stopped (`mine-stopped`, caution)

### 23 · Explore

Check blocked URLs, HTTPS, navigation, QR pairing, domain consent and disconnect.

- [ ] 23.01 Explore (`explore`, list)
- [ ] 23.02 dApps (`dapps`, list)
- [ ] 23.03 Explore (`arxswap`, list)

## Mining and account routes

The live /mine route uses WalletMine and DashboardNeon. Verify the following on the Android build.

- [ ] `/auth` — Sign-in, sign-up, Turnstile retry and offline handling
- [ ] `/auth/confirm` — Expired and reused links
- [ ] `/reset-password` — Delivery confirmation and rate limits
- [ ] `/change-password` — Confirmation and return to sign-in
- [ ] `/mine` — Timer, session earnings, claim state, alerts and Tasks card clearance
- [ ] `/mine/connect` — Network and connected account
- [ ] `/mining` — Compare standalone session controls with the dashboard
- [ ] `/tasks` — New, To do, Done, completion errors and repeat actions
- [ ] `/leaderboard` — Own rank, refresh and public profile links
- [ ] `/referrals` — Copy invitation, share cancellation and totals
- [ ] `/nexus` — Recipient checks, review and ledger entries
- [ ] `/arena` — Closed rounds, settlement and expired countdowns
- [ ] `/arena/prediction-market` — Eligibility, rules and result states
- [ ] `/profile` — Handle, avatar, editing and save failure
- [ ] `/profile/:userId` — Public fields and missing users
- [ ] `/settings` — Notification permission and sign-out
- [ ] `/notifications` — Read state, deep links and empty inbox
- [ ] `/points-history` — Credits, deductions, category filters, retry and fractional values
