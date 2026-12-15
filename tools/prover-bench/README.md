# Synthetic Android prover benchmark

From the mobile repository root on Windows, run `node tools/prover-bench/run.mjs --check`. This only checks local prerequisites. Use Git with access to Arxonchain/arxon-node, Node 22+, stable Rust via rustup with the aarch64-linux-android target, Windows C++ build tools, and the Android SDK with a side-by-side NDK and one authorized arm64 phone. ANDROID_NDK_HOME can specify a particular NDK. Cargo and Git need network access for the first build.

Run `node tools/prover-bench/run.mjs --android` to fetch a pinned node revision into a temporary checkout, instrument the prover there and build a release example with Cargo.lock. The runner uses adb to run a temporary standalone executable and attempts to remove it even on failure. No APK installation or app data access. Use --host instead for an optional desktop baseline.

The executable creates fresh synthetic keys, shields 0.3, sends 0.1 with change, and unshields 0.1. It verifies seven proofs against witness-derived public rows and checks recipient and change amounts. Timings exclude verification but include collecting public rows and copying proofs. VmHWM is process peak resident memory. Two Rayon workers are requested in addition to the prover's own threads. Measure on a cool device.

This checks local circuit consistency, not chain acceptance, wallet integration, real note recovery or transaction expiry. No submission or RPC calls. The app and its existing prover are unchanged.
