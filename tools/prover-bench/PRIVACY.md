# Testnet note confidentiality trial

## Scope

Only run with synthetic keys. The trial does not install an APK, read a wallet, submit a payment, or change the normal library build. Never reuse the benchmark keys. The script stages a temporary copy of the pinned prover and adds exact direct dependency versions. The temporary build resolves additional transitive dependencies. Pin and audit the complete lockfile before integration.

Run `node tools/prover-bench/check-v2.mjs` with Node 24 and the project's installed dependencies. Then run `node tools/prover-bench/run.mjs --privacy-v2` with the Android benchmark prerequisites. The second command builds a temporary ARM64 binary, runs the existing proof checks on synthetic transactions and passes only synthetic public outputs to the independent reader. The script removes the temporary binary afterward.

## Finding

V1 derives both the stream key and the authentication key from the shared receiving identifier. Anyone given that identifier can read matching historical ciphertexts. Possession of the identifier alone does not demonstrate spending authority. Treat previously published V1 data as potentially readable by people who received the identifier. No local update can erase copies already published.

## Trial format

RFC 9180 base mode with DHKEM X25519 HKDF-SHA256, HKDF-SHA256 and AES-256-GCM. Each output uses a new encapsulation and a single message. The additional authenticated data is empty. The 166 bytes are the ASCII string arxon-note-v2, byte 02, 32 encapsulation bytes and 120 sealed bytes. The plaintext contains the original 32-byte commitment owner, 8-byte little-endian amount, 32-byte rho and 32-byte blinding. The HPKE info concatenates the 14-byte header, ASCII native/7171, owner, receiver view public key, cm and cv in that order. The trial derives 32 private view bytes via HKDF-SHA256 with salt arxon-note-v2, input canonical spending key bytes and info view/7171. Base mode does not authenticate the sender. Check commitments and canonical inclusion independently.

## Before integration

- Review key separation and the protocol independently. Use reviewed production HPKE implementations. The Node reader is a test oracle.
- Define a checksummed, versioned address binding the commitment owner to the view public key. Verify address integrity and recipient identity before sending. Never silently send V1 when a V2 destination is unavailable.
- Deploy compatible readers before enabling writers. Preserve V1 scans and legacy phrase recovery. Reject malformed V2 without a V1 retry. Verify mixed history, reorgs, account changes, spent notes and recovery on another physical device.
- Include the same version checks in native and fallback paths, audit disclosure and notification data, and review asset separation before enabling tokens. The trial covers native tARX only.
- A successful proof benchmark does not establish network acceptance, a safe migration or production confidentiality.

## Matched Android comparison

Run `node tools/prover-bench/check-timing.mjs` and then `node tools/prover-bench/run.mjs --compare-privacy`. Use one connected device and avoid unrelated work during the run. Only the comparison executable includes a runtime codec selector. The V2-only trial and normal wallet library remain separate.

Both codecs use the same optimized executable and synthetic sender, receiver, amounts and output counts. Each trial starts a fresh process with three Rayon workers. The order is V1 V2 V2 V1 V2 V1 V1 V2 with five seconds between processes to balance order effects. Key warmup is separate. New note randomness and proof randomness are used throughout. CPU frequency and thermal state remain uncontrolled.

Transfer timings are in milliseconds. Key covers sender view key derivation for change. Seal includes preparing and encrypting both outputs. The crypto summary uses their combined time. Prove measures elapsed time across the outer proof join, including benchmark verification preparation. C1 output, C2 balance and C3 spend overlap. Do not add those circuit durations together. Other covers the remaining transfer work, including tree, witnesses, digest, and serialization inside the prover. Verification happens after transfer timing. Each summary statistic is computed independently. Four samples per codec are diagnostic only. These timings exclude relay and block inclusion.
