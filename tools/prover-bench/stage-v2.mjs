// Strict anchors against the pinned source. Do not patch a developer checkout.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {viewKeys} from './note-v2.mjs'
function once(s, match, replacement) {
  if (s.split(match).length !== 2) throw Error('Unexpected benchmark template near '+match)
  return s.replace(match,()=>replacement)
}

export async function stageTrial(crate, src, file) {
  const manifest=join(crate,'Cargo.toml')
  const before=readFileSync(manifest,'utf8')
  if (!before.includes('[dependencies]') || before.slice(before.indexOf('[dependencies]')+14).includes('\n['))
    throw Error('Unexpected prover manifest')
  writeFileSync(manifest,before+'\nhpke = {version="=0.12.0", default-features=false, features=["alloc","x25519"]}\nhkdf = "=0.12.4"\nsha2 = "=0.10.9"\n')
  const from=src.indexOf('fn encrypt_output('), end=src.indexOf('fn output_json(')
  if (from<0 || end<from) throw Error('Unexpected note codec')
  src=src.slice(0,from)+file('note-v2.rs')+'\n'+src.slice(end)
  src=once(src,'use arxon_zk::wallet::note_cipher::{encrypt_note, NotePlain, NOTE_NONCE_LEN};','')
  src=once(src,'recipient_pk: String,','recipient_pk: String, recipient_view: String,')
  src=once(src,'let encrypted = encrypt_output(&out);','let encrypted = encrypt_output(&out, &view_public(&sk)?)?;')
  src=once(src,'outputs: &[OutputNote],','outputs: &[OutputNote], views: &[[u8; 32]],')
  src=once(src,'let enc: Vec<Vec<u8>> = outputs.iter().map(encrypt_output).collect();',
    'if token.is_some() || outputs.len() != views.len() {return Err("invalid trial outputs".into());}\n'+
    'let enc = outputs.iter().zip(views).map(|(o,v)| encrypt_output(o,v)).collect::<Result<Vec<_>,String>>()?;')
  const parts=src.split('&outputs,\n\t\tanchor,')
  if(parts.length!==3) throw Error('Unexpected transfer or withdrawal template')
  src=parts[0]+'&outputs, &views, anchor,'+parts[1]+'&outputs, &vec![view_public(&sk)?; outputs.len()], anchor,'+parts[2]
  src=once(src,'let paid = OutputNote::new(recipient_pk, pay_units, &mut rng);',
    'let mut views = vec![parse_hex32(&req.recipient_view)?]; if change > 0 { views.push(view_public(&sk)?); }\n'+
    'let paid = OutputNote::new(recipient_pk, pay_units, &mut rng);')
  const secret=n=>Buffer.concat([Buffer.of(n),Buffer.alloc(31)])
  const view=(await viewKeys(secret(8))).pub.toString('hex')
  let phone=file('phone.rs')
  for(const [role,n] of [['sender',7],['receiver',8]])
    phone=once(phone,'let '+role+' = keys(KeysReq { sk_hex: None })?;',
      'let '+role+' = keys(KeysReq { sk_hex: Some("'+secret(n).toString('hex')+'".into()) })?;')
  phone=once(phone,'"recipient_pk": receiver.pk_hex,','"recipient_pk": receiver.pk_hex, "recipient_view": "'+view+'",')
  phone=once(phone,'let notes = sent[','println!("V2_OUTPUTS={}", json!([first["outputs"][0],sent["outputs"][0],sent["outputs"][1]]));\n    let notes = sent[')
  return {src,phone}
}
