# Synthetic Android prover benchmark

From the mobile repository root on Windows, run `node tools/prover-bench/run.mjs --check`. This only checks local prerequisites. Use Git with access to Arxonchain/arxon-node, Node 22+, stable Rust via rustup with the aarch64-linux-android target, Windows C++ build tools, and the Android SDK with a side-by-side NDK and one authorized arm64 phone. ANDROID_NDK_HOME can specify a particular NDK. Cargo and Git need network access for the first build.

Run `node tools/prover-bench/run.mjs --android` to fetch a pinned node revision into a temporary checkout, instrument the prover there and build a release example with Cargo.lock. The runner uses adb to run a temporary standalone executable and attempts to remove it even on failure. No APK installation or app data access. Use --host instead for an optional desktop baseline.

The executable creates fresh synthetic keys, shields 0.3, sends 0.1 with change, and unshields 0.1. It verifies seven proofs against witness-derived public rows and checks recipient and change amounts. Timings exclude verification but include collecting public rows and copying proofs. VmHWM is process peak resident memory. Two Rayon workers are requested in addition to the prover's own threads. Measure on a cool device.

This checks local circuit consistency, not chain acceptance, wallet integration, real note recovery or transaction expiry. No submission or RPC calls. The app and its existing prover are unchanged.

## Debug wallet integration

From the mobile root run `node tools/prover-bench/routing.test.mjs` and `node tools/prover-bench/run.mjs --library` on the benchmark Windows setup. The latter recompiles the same pinned prover without benchmark instrumentation. It stages a local ARM64 library under android/app/src/debug/jniLibs. Rebuild it after changing the adapter or pinned revision. Remove that generated .so before rebuilding to test the WASM-only APK.

Use CAPACITOR_BUNDLE_LOCAL=true and VITE_ARXON_PHRASE_CHECK=0 with cap:sync:wallet and assembleDebug. Check the APK contains lib/arm64-v8a/libarxon_prover.so. Open the bundled debug wallet and unlock. Look for ArxonProver Native ready in logcat. The arxon-tx timing JSON includes prover, worker_compute_ms, prove_ms and total_ms. Compare cold and warm measurements separately. No phrase, note data or proof body belongs in logs.

Only bundled https://localhost top-level frames receive the native service. Public key derivation remains on the existing path. Unsupported WebViews and builds without the library retain WASM. An error after native dispatch stops that operation. No automatic payment retry. The 120-second timeout stops waiting, not the underlying native computation. Reopen after timeout. This debug build is for testnet validation, not distribution.

## Compare worker counts

Run `node tools/prover-bench/run.mjs --compare` with a cool phone. It compiles the synthetic example once and runs four fresh processes with 2, 3, 3 and 2 Rayon workers, pausing 15 seconds between runs. This balances ordering effects but cannot eliminate thermal throttling. Compare all timings and process peak memory, not just the fastest sample. The benchmark does not change the wallet's installed library. VmHWM is for each synthetic process, not total wallet memory.

The bundled debug app starts deterministic public setup when its native bridge loads. Native ready measures the setup computation. Wallet setup wait measures remaining queue and execution time on the first WebView warm request. Neither measures total time to unlock. The existing arxon-tx warm_wait_ms measures additional preparation wait at payment time.

For the three-worker debug trial run `node tools/prover-bench/run.mjs --library 3`. Bare `--library` or `--library 2` builds the original two-worker configuration. Each build replaces the same local generated library. Save the previous APK separately for rollback. A branch checkout alone does not replace the ignored library. Run assembleDebug again after changing it. The option sets the Rayon pool size only, not the total thread count.
