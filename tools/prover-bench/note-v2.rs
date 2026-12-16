// Testnet native-asset trial only. Compiled into a temporary proof benchmark, never the APK.
use hpke::{aead::AesGcm256, kdf::HkdfSha256, kem::X25519HkdfSha256 as ViewKem,
    Deserializable, Kem as ViewKemTrait, OpModeS, Serializable};

fn view_private(sk: &SpendingKey) -> Result<<ViewKem as ViewKemTrait>::PrivateKey, String> {
    let mut seed = [0u8; 32];
    hkdf::Hkdf::<sha2::Sha256>::new(Some(b"arxon-note-v2"), &fp_to_bytes(&sk.0).0)
        .expand(b"view/7171", &mut seed).map_err(|_| "view derivation")?;
    let private = <ViewKem as ViewKemTrait>::PrivateKey::from_bytes(&seed)
        .map_err(|_| "view key")?;
    Ok(private)
}

fn view_public(sk: &SpendingKey) -> Result<[u8; 32], String> {
    let private = view_private(sk)?;
    let mut public = [0u8; 32];
    public.copy_from_slice(&ViewKem::sk_to_pk(&private).to_bytes());
    Ok(public)
}

fn encrypt_output(out: &OutputNote, view: &[u8; 32]) -> Result<Vec<u8>, String> {
    let pk = fp_to_bytes(&out.note.pk).0;
    let recipient = <ViewKem as ViewKemTrait>::PublicKey::from_bytes(view)
        .map_err(|_| "invalid receiver")?;
    let header = V2_HEADER;
    let info = note_info(&pk, view, &out.cm_bytes().0, &out.cv_bytes().0);
    let mut plain = pk.to_vec();
    plain.extend_from_slice(&out.note.amount.to_le_bytes());
    plain.extend_from_slice(&fp_to_bytes(&out.note.rho).0);
    plain.extend_from_slice(&fp_to_bytes(&out.blinding).0);
    let (enc, mut sender) = hpke::setup_sender::<AesGcm256, HkdfSha256, ViewKem, _>(
        &OpModeS::Base, &recipient, &info, &mut OsRng
    ).map_err(|_| "encapsulation failed")?;
    let body = sender.seal(&plain, &[]).map_err(|_| "seal failed")?;
    let mut wire = header.to_vec();
    wire.extend_from_slice(&enc.to_bytes());
    wire.extend_from_slice(&body);
    if wire.len() != 166 { return Err("unexpected note length".into()); }
    Ok(wire)
}

const V2_HEADER: &[u8; 14] = b"arxon-note-v2\x02";

fn note_info(pk: &[u8;32], view: &[u8;32], cm: &[u8;32], cv: &[u8;32]) -> Vec<u8> {
    let mut info = V2_HEADER.to_vec();
    info.extend_from_slice(b"native/7171");
    info.extend_from_slice(pk);
    info.extend_from_slice(view);
    info.extend_from_slice(cm);
    info.extend_from_slice(cv);
    info
}

// Untrusted rows are misses, including authenticated plaintext with invalid commitments.
fn open_output(sk: &SpendingKey, cm: &[u8;32], cv: &[u8;32], wire: &[u8]) -> Option<OutputNote> {
    if wire.len() != 166 || !wire.starts_with(V2_HEADER) { return None; }
    let private = view_private(sk).ok()?;
    let pk = sk.pk();
    let mut view = [0u8;32];
    view.copy_from_slice(&ViewKem::sk_to_pk(&private).to_bytes());
    let info = note_info(&fp_to_bytes(&pk).0, &view, cm, cv);
    let enc = <ViewKem as ViewKemTrait>::EncappedKey::from_bytes(&wire[14..46]).ok()?;
    let mut receiver = hpke::setup_receiver::<AesGcm256, HkdfSha256, ViewKem>(
        &hpke::OpModeR::Base, &private, &enc, &info
    ).ok()?;
    let plain = receiver.open(&wire[46..], &[]).ok()?;
    if plain.len() != 104 || plain[..32] != fp_to_bytes(&pk).0 { return None; }
    let amount = u64::from_le_bytes(plain[32..40].try_into().ok()?);
    let rho = fp_from_bytes(&FieldBytes(plain[40..72].try_into().ok()?))?;
    let blinding = fp_from_bytes(&FieldBytes(plain[72..104].try_into().ok()?))?;
    let out = OutputNote { note: Note { pk, amount, rho }, blinding };
    if amount == 0 || out.cm_bytes().0 != *cm || out.cv_bytes().0 != *cv { return None; }
    Some(out)
}
