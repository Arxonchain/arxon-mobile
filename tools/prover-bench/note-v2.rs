// Testnet native-asset trial only. Compiled into a temporary proof benchmark, never the APK.
use hpke::{aead::AesGcm256, kdf::HkdfSha256, kem::X25519HkdfSha256 as ViewKem,
    Deserializable, Kem as ViewKemTrait, OpModeS, Serializable};

fn view_public(sk: &SpendingKey) -> Result<[u8; 32], String> {
    let mut seed = [0u8; 32];
    hkdf::Hkdf::<sha2::Sha256>::new(Some(b"arxon-note-v2"), &fp_to_bytes(&sk.0).0)
        .expand(b"view/7171", &mut seed).map_err(|_| "view derivation")?;
    let private = <ViewKem as ViewKemTrait>::PrivateKey::from_bytes(&seed)
        .map_err(|_| "view key")?;
    let mut public = [0u8; 32];
    public.copy_from_slice(&ViewKem::sk_to_pk(&private).to_bytes());
    Ok(public)
}

fn encrypt_output(out: &OutputNote, view: &[u8; 32]) -> Result<Vec<u8>, String> {
    let pk = fp_to_bytes(&out.note.pk).0;
    let recipient = <ViewKem as ViewKemTrait>::PublicKey::from_bytes(view)
        .map_err(|_| "invalid receiver")?;
    let header = b"arxon-note-v2\x02";
    let mut info = header.to_vec();
    info.extend_from_slice(b"native/7171");
    info.extend_from_slice(&pk);
    info.extend_from_slice(view);
    info.extend_from_slice(&out.cm_bytes().0);
    info.extend_from_slice(&out.cv_bytes().0);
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
