// Local lab bridge. The viewing secret and spending key never appear in scan replies.
pub fn scan_v2(request: &serde_json::Value) -> Option<serde_json::Value> {
    let sk = parse_sk(request.get("sk_hex")?.as_str()?).ok()?;
    if sk.0 == Fp::from(0u64) { return None; }
    let rows = request.get("rows")?.as_array()?;
    if rows.len() > 32 { return None; }
    let mut matches = Vec::new();
    for (index, row) in rows.iter().enumerate() {
        let cm = parse_hex32(row.get(0)?.as_str()?).ok()?;
        let cv = parse_hex32(row.get(1)?.as_str()?).ok()?;
        let raw = row.get(2)?.as_str()?.strip_prefix("0x")?;
        if raw.len() != 332 { return None; }
        let wire = hex::decode(raw).ok()?;
        if let Some(out) = open_output(&sk, &cm, &cv, &wire) {
            matches.push(serde_json::json!({
                "index": index, "amount": out.note.amount.to_string(),
                "rho": hex_field(&fp_to_bytes(&out.note.rho)),
                "blinding": hex_field(&fp_to_bytes(&out.blinding))
            }));
        }
    }
    Some(serde_json::json!({
        "codec": 2, "pk": hex_field(&fp_to_bytes(&sk.pk())),
        "view": hex_bytes(&view_public(&sk).ok()?), "matches": matches
    }))
}
