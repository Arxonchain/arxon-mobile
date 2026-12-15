//! Standalone synthetic benchmark. Never reads wallet state or submits payments.
use arxon_prove::{keys, shield, transfer, unshield, warm_keys, KeysReq};
use serde_json::{json, Value};
use std::time::Instant;

fn measure<T: serde::Serialize>(
    label: &str,
    count: usize,
    run: impl FnOnce() -> Result<T, String>,
) -> Result<Value, String> {
    let start = Instant::now();
    let response = run()?;
    let elapsed = start.elapsed().as_millis();
    let check = Instant::now();
    arxon_prove::verify_benchmark(count)?;
    println!(
        "{label}_ms={elapsed} verification_ms={} verified={count}",
        check.elapsed().as_millis()
    );
    serde_json::to_value(response).map_err(|_| "serialization".into())
}

fn benchmark() -> Result<(), String> {
    let sender = keys(KeysReq { sk_hex: None })?;
    let receiver = keys(KeysReq { sk_hex: None })?;
    let start = Instant::now();
    warm_keys();
    println!("warm_ms={}", start.elapsed().as_millis());
    let amount = "300000000000000000";
    let pay = "100000000000000000";
    let change = "200000000000000000";
    let deposit = serde_json::from_value(json!({
        "sk_hex": sender.sk_hex, "amount_wei": amount, "mask_bits": 7, "expiry_block": 100
    }))
    .map_err(|_| "shield request")?;
    let first = measure("shield", 2, || shield(deposit))?;
    let send = serde_json::from_value(json!({
        "sk_hex": sender.sk_hex, "recipient_pk": receiver.pk_hex,
        "amount_wei": pay, "mask_bits": 7, "expiry_block": 101,
        "leaves": [first["note"]["cm"]],
        "note": {"amount_wei": amount, "rho": first["note"]["rho"], "leaf_index": 0}
    }))
    .map_err(|_| "transfer request")?;
    let sent = measure("transfer", 3, || transfer(send))?;
    let notes = sent["notes"].as_array().ok_or("missing outputs")?;
    if notes.len() != 2
        || notes[0]["amount_wei"] != pay
        || notes[1]["amount_wei"] != change
        || notes[0]["pk_hex"] != receiver.pk_hex.as_str()
        || notes[1]["pk_hex"] != sender.pk_hex.as_str()
    {
        return Err("wrong output".into());
    }
    let withdraw = serde_json::from_value(json!({
        "sk_hex": receiver.sk_hex, "recipient": "11".repeat(20),
        "amount_wei": pay, "mask_bits": 7, "expiry_block": 102,
        "leaves": [first["note"]["cm"], notes[0]["cm"], notes[1]["cm"]],
        "note": {"amount_wei": pay, "rho": notes[0]["rho"], "leaf_index": 1}
    }))
    .map_err(|_| "unshield request")?;
    let result = measure("unshield", 2, || unshield(withdraw))?;
    if result["amount_wei"] != pay || result["notes"] != json!([]) {
        return Err("wrong withdrawal".into());
    }
    if let Ok(status) = std::fs::read_to_string("/proc/self/status") {
        if let Some(peak) = status.lines().find(|s| s.starts_with("VmHWM:")) {
            println!("{peak}");
        }
    }
    println!("PASS synthetic proofs verified");
    Ok(())
}

fn main() {
    if benchmark().is_err() {
        eprintln!("Synthetic benchmark failed");
        std::process::exit(1);
    }
}
