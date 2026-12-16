// Only appended to the disposable Android fixture executable.
pub fn check_receiver() -> Result<(), String> {
    let sk = SpendingKey(Fp::from(7u64));
    let expected = OutputNote {
        note: Note { pk: sk.pk(), amount: 100_000_000, rho: Fp::from(19u64) },
        blinding: Fp::from(23u64),
    };
    let cm = expected.cm_bytes().0;
    let cv = expected.cv_bytes().0;
    let mut wire = hex::decode("FIXED_WIRE").map_err(|_| "fixture hex")?;
    let got = open_output(&sk, &cm, &cv, &wire).ok_or("independent fixture")?;
    if got.note.amount != expected.note.amount || got.note.rho != expected.note.rho
        || got.blinding != expected.blinding { return Err("wrong plaintext".into()); }
    for other in [SpendingKey(Fp::from(8u64)), SpendingKey(sk.pk())] {
        if open_output(&other, &cm, &cv, &wire).is_some() { return Err("wrong key".into()); }
    }
    if open_output(&sk, &cv, &cv, &wire).is_some() || open_output(&sk, &cm, &cm, &wire).is_some() {
        return Err("wrong commitment".into());
    }
    for i in 0..wire.len() {
        if open_output(&sk, &cm, &cv, &wire[..i]).is_some() { return Err("truncation".into()); }
        wire[i] ^= 1;
        if open_output(&sk, &cm, &cv, &wire).is_some() { return Err("mutation".into()); }
        wire[i] ^= 1;
    }
    wire.push(0);
    if open_output(&sk, &cm, &cv, &wire).is_some() { return Err("trailing byte".into()); }
    Ok(())
}

pub fn recover_fixture(owner: &str, other: &str, row: &serde_json::Value)
    -> Result<serde_json::Value, String> {
    let value = |name: &str| row[name].as_str().ok_or("missing output field");
    let cm = parse_hex32(value("cm")?)?;
    let cv = parse_hex32(value("cv")?)?;
    let wire = hex::decode(value("encrypted_note")?.trim_start_matches("0x"))
        .map_err(|_| "wire hex")?;
    if open_output(&parse_sk(other)?, &cm, &cv, &wire).is_some() {
        return Err("cross wallet recovery".into());
    }
    let out = open_output(&parse_sk(owner)?, &cm, &cv, &wire).ok_or("native recovery")?;
    serde_json::to_value(secrets_of(&out)).map_err(|_| "serialization".into())
}
