// Synthetic, public test inputs only. No wallet storage, RPC or private data.
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import {viewKeys,openV2} from './note-v2.mjs'
const dir=fileURLToPath(new URL('../../src/chainWallet/',import.meta.url))
const bundle=await build({stdin:{resolveDir:dir,contents:'export * from "./noteCipher"; export * from "./vaultHash"'},
  bundle:true,platform:'node',format:'cjs',write:false})
const mod={exports:{}}
new Function('module','exports',bundle.outputFiles[0].text)(mod,mod.exports)
const {digest,field,encryptNote,decryptNote}=mod.exports
const word=n=>Buffer.from(n.toString(16).padStart(64,'0'),'hex').reverse()
const asField=b=>field(b.toString('hex'))
const pk=word(digest(1n,7n)), amount=100000000n
const cm=word(digest(3n,asField(pk),amount,19n)), cv=word(digest(9n,amount,23n))
const legacy=encryptNote({pk,amount,rho:word(19n),blinding:word(23n)},new Uint8Array(16))
assert.equal(decryptNote(legacy,pk.toString('hex')).amount,amount)
console.log('V1 risk reproduced with a synthetic note and public receiving key only')
// Independent cryptography 50 HPKE fixture. sk=7, rho=19, blinding=23, all LE.
const fixed = Buffer.from('6172786f6e2d6e6f74652d7632021a84d7b848cb20c43bb00b670af49739506f3dcb1dd63cf509b3e07df6397e647404be4e41127bcfc28663c94cea1c46a4f6446c35c4c60b194ae0281c589d1218cd4f64e98e1398f62246213e0c72a3647d870bbad5bdfa43c4a57a77f9583dc88ede9f9a7dbf014c00edab67bf8fdc3dc78231a901613ec07e58a21a6e5fdc356238b6bfa16e9946c7783edfc7255875b5bd8ed85adb96','hex')
const keys=await viewKeys(word(7n))
const plain=await openV2(keys,pk,cm,cv,fixed)
assert.equal(plain?.amount,amount)
assert.equal(digest(3n,asField(pk),plain.amount,asField(plain.rho)),asField(cm))
assert.equal(digest(9n,plain.amount,asField(plain.blinding)),asField(cv))
assert.equal(decryptNote(fixed,pk.toString('hex')),null)
for (const other of [await viewKeys(pk),await viewKeys(keys.pub),await viewKeys(word(8n)),{pub:keys.pub}])
  assert.equal(await openV2(other,pk,cm,cv,fixed),null)
for (const args of [[pk,cm,cv,Buffer.from(legacy)],[pk,cm,cv,fixed.subarray(1)],
  [word(1n),cm,cv,fixed],[pk,word(2n),cv,fixed],[pk,cm,word(3n),fixed]])
  assert.equal(await openV2(keys,...args),null)
for (let i=0;i<fixed.length;i++){
  const altered=Buffer.from(fixed)
  altered[i]^=1
  assert.equal(await openV2(keys,pk,cm,cv,altered),null)
}
console.log('PASS V2 independent HPKE fixture, commitments, public-only rejection, wrong key, version, truncation and 166 mutations')

export async function verifyAndroid(outputs,codec=2) {
  assert.ok(codec===1 || codec===2)
  assert.equal(outputs.length,3)
  const decode=s=>{assert.match(s,/^0x[0-9a-f]{64}$/);return Buffer.from(s.slice(2),'hex')}
  const sender=await viewKeys(word(7n)), receiver=await viewKeys(word(8n))
  const receiverPk=word(digest(1n,8n))
  for (const [i,row] of outputs.entries()) {
    const [mine,other,id,otherId]=i===1?[receiver,sender,receiverPk,pk]:[sender,receiver,pk,receiverPk]
    const cm=decode(row.cm),cv=decode(row.cv)
    assert.match(row.encrypted_note,/^0x[0-9a-f]{332}$/)
    const wire=Buffer.from(row.encrypted_note.slice(2),'hex')
    const msg=codec===2 ? await openV2(mine,id,cm,cv,wire) : decryptNote(wire,id.toString('hex'))
    assert.equal(msg?.amount,[300000000n,100000000n,200000000n][i])
    assert.equal(digest(3n,asField(id),msg.amount,asField(Buffer.from(msg.rho))),asField(cm))
    assert.equal(digest(9n,msg.amount,asField(Buffer.from(msg.blinding))),asField(cv))
    assert.equal(await openV2(other,otherId,cm,cv,wire),null)
    if(codec===2) assert.equal(decryptNote(wire,id.toString('hex')),null)
    else {
      assert.equal(decryptNote(wire,otherId.toString('hex')),null)
      assert.equal(await openV2(mine,id,cm,cv,wire),null)
    }
  }
  console.log('PASS V'+codec+' Android deposit, payment and change, independent recipient checks')
}
