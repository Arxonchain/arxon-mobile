//! Debug Android library. Requests use the same JSON schema as the WASM worker.
use std::ffi::{c_char, CStr, CString};
use std::ptr;
use std::sync::OnceLock;

fn process(method: i32, body: &str) -> Option<String> {
    static POOL: OnceLock<bool> = OnceLock::new();
    if !*POOL.get_or_init(|| {
        rayon::ThreadPoolBuilder::new()
            .num_threads(match option_env!("ARXON_ANDROID_WORKERS") {
                Some("3") => 3,
                _ => 2,
            })
            .stack_size(8 << 20)
            .build_global()
            .is_ok()
    }) {
        return None;
    }
    if method == 0 {
        arxon_prove::warm_keys();
        return Some("true".into());
    }
    // The bridge never generates a replacement spending key.
    let request: serde_json::Value = serde_json::from_str(body).ok()?;
    let key = request.get("sk_hex")?.as_str()?.trim_start_matches("0x");
    if key.len() != 64 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    macro_rules! invoke {
        ($op:ident) => {{
            let result = arxon_prove::$op(serde_json::from_value(request).ok()?).ok()?;
            serde_json::to_string(&result).ok()
        }};
    }
    match method {
        1 => invoke!(shield),
        2 => invoke!(transfer),
        3 => invoke!(unshield),
        _ => None,
    }
}

/// # Safety
/// Input is a live, NUL-terminated JNI string until this function returns.
#[no_mangle]
pub unsafe extern "C" fn arxon_run(method: i32, input: *const c_char) -> *mut c_char {
    std::panic::catch_unwind(|| {
        let body = unsafe { CStr::from_ptr(input) }.to_str().ok()?;
        CString::new(process(method, body)?)
            .ok()
            .map(CString::into_raw)
    })
    .ok()
    .flatten()
    .unwrap_or(ptr::null_mut())
}

/// # Safety
/// Called exactly once for each non-null pointer returned by arxon_run.
#[no_mangle]
pub unsafe extern "C" fn arxon_free(output: *mut c_char) {
    drop(unsafe { CString::from_raw(output) });
}
