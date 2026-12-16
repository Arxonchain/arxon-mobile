// Isolated RFC 9180 base-mode reader for synthetic testnet notes. No live wallet imports.
// X25519 / HKDF-SHA256 / AES-256-GCM. Single message, sequence zero, empty AAD.
import { webcrypto } from 'node:crypto'
const subtle = webcrypto.subtle
const bytes = s => Buffer.from(s, 'ascii')
const join = (...xs) => Buffer.concat(xs)
const header = join(bytes('arxon-note-v2'),Buffer.of(2))
const suite = join(bytes('HPKE'),Buffer.from('002000010002','hex'))
const kem = join(bytes('KEM'),Buffer.from('0020','hex'))
const empty = Buffer.alloc(0)
const label = (suite, name, data) => join(bytes('HPKE-v1'),suite,bytes(name),data)
const word = b => { if (b.length !== 32) throw Error('Expected 32 bytes'); return b }
async function hmac(salt, data) {
  const key = await subtle.importKey('raw',salt.length ? salt : Buffer.alloc(32),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  return Buffer.from(await subtle.sign('HMAC',key,data))
}
const extract = (s,salt,name,data) => hmac(salt,label(s,name,data))
async function expand(s,key,name,ctx,len) {
  if (len < 1 || len > 32) throw Error('Single block only')
  return (await hmac(key,join(Buffer.of(0,len),label(s,name,ctx),Buffer.of(1)))).subarray(0,len)
}
export async function viewKeys(sk) {
  const root = await subtle.importKey('raw',word(sk),'HKDF',false,['deriveBits'])
  const seed = Buffer.from(await subtle.deriveBits({name:'HKDF',hash:'SHA-256',
    salt:bytes('arxon-note-v2'),info:bytes('view/7171')},root,256))
  const der = join(Buffer.from('302e020100300506032b656e04220420','hex'),seed)
  try {
    const tmp = await subtle.importKey('pkcs8',der,'X25519',true,['deriveBits'])
    const pub = Buffer.from((await subtle.exportKey('jwk',tmp)).x,'base64url')
    const key = await subtle.importKey('pkcs8',der,'X25519',false,['deriveBits'])
    return {key,pub}
  } finally { seed.fill(0); der.fill(0) }
}
export async function openV2(keys, pk, cm, cv, raw) {
  if (raw.length !== 166 || !raw.subarray(0,14).equals(header)) return null
  try {
    const enc = raw.subarray(14,46)
    const epk = await subtle.importKey('raw',enc,'X25519',false,[])
    const dh = Buffer.from(await subtle.deriveBits({name:'X25519',public:epk},keys.key,256))
    if (!dh.some(Boolean)) return null
    const prk = await extract(kem,empty,'eae_prk',dh)
    dh.fill(0)
    const shared = await expand(kem,prk,'shared_secret',join(enc,word(keys.pub)),32)
    const info = join(header,bytes('native/7171'),word(pk),keys.pub,word(cm),word(cv))
    const ctx = join(Buffer.of(0),await extract(suite,empty,'psk_id_hash',empty),await extract(suite,empty,'info_hash',info))
    const secret = await extract(suite,shared,'secret',empty)
    const key = await subtle.importKey('raw',await expand(suite,secret,'key',ctx,32),'AES-GCM',false,['decrypt'])
    const iv = await expand(suite,secret,'base_nonce',ctx,12)
    const plain = Buffer.from(await subtle.decrypt({name:'AES-GCM',iv},key,raw.subarray(46)))
    if (plain.length !== 104 || !plain.subarray(0,32).equals(pk)) return null
    return {amount:plain.readBigUInt64LE(32),rho:plain.subarray(40,72),blinding:plain.subarray(72)}
  } catch { return null }
}
