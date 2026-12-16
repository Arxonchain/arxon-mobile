// Linked only into the disposable comparison binary. One codec per process.
use std::sync::atomic::{AtomicU64, Ordering as ClockOrder};
static KEY_US: AtomicU64 = AtomicU64::new(0);
static SEAL_US: AtomicU64 = AtomicU64::new(0);
static PROVE_US: AtomicU64 = AtomicU64::new(0);
static VERSION: std::sync::OnceLock<u8> = std::sync::OnceLock::new();

pub fn select_bench_codec() -> Result<u8, String> {
    let mode = match std::env::var("ARXON_TRIAL_CODEC").as_deref() {
        Ok("1") => 1,
        Ok("2") => 2,
        _ => return Err("missing synthetic trial codec".into()),
    };
    VERSION.set(mode).map_err(|_| "codec already selected")?;
    Ok(mode)
}

fn legacy_bench() -> bool {
    *VERSION.get().expect("select synthetic codec before benchmark") == 1
}

fn timed_view(sk: &SpendingKey) -> Result<[u8;32], String> {
    if legacy_bench() { return Ok([0u8;32]); }
    let t = std::time::Instant::now();
    let result = view_public(sk);
    KEY_US.fetch_add(t.elapsed().as_micros() as u64, ClockOrder::Relaxed);
    result
}

fn timed_output(out: &OutputNote, view: &[u8;32]) -> Result<Vec<u8>,String> {
    let t = std::time::Instant::now();
    let result = if legacy_bench() { Ok(legacy_output(out)) } else { encrypt_output(out,view) };
    SEAL_US.fetch_add(t.elapsed().as_micros() as u64, ClockOrder::Relaxed);
    result
}

pub fn take_stage_times() -> (u64,u64,u64) {
    (KEY_US.swap(0,ClockOrder::Relaxed),SEAL_US.swap(0,ClockOrder::Relaxed),
     PROVE_US.swap(0,ClockOrder::Relaxed))
}

static CIRCUIT_US: [AtomicU64; 3] = [AtomicU64::new(0), AtomicU64::new(0), AtomicU64::new(0)];

fn timed_circuit<T>(i: usize, job: impl FnOnce() -> T) -> T {
    let t = std::time::Instant::now();
    let result = job();
    CIRCUIT_US[i].store(t.elapsed().as_micros() as u64, ClockOrder::Relaxed);
    result
}
pub fn take_circuits() -> [u64; 3] {
    std::array::from_fn(|i| CIRCUIT_US[i].swap(0,ClockOrder::Relaxed))
}
