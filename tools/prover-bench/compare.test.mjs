import assert from 'node:assert/strict'
import { compare } from './compare.mjs'
const fixture = 'warm_ms=90\r\nshield_ms=8 verified=2\r\ntransfer_ms=17 verified=3\r\nunshield_ms=11 verified=2\r\nVmHWM: 123 kB\r\nPASS synthetic proofs verified'
let pauses = 0
const report = {log:console.log, table:console.table}
try {
  console.log = console.table = () => {}
  const samples = compare(()=>fixture,()=>{pauses++})
  assert.deepEqual(samples.map(s=>s.threads),[2,3,3,2])
  assert.equal(pauses,3)
  assert.equal(samples[0].peak_kib,123)
  assert.equal(samples[0].shield_ms,8)
  assert.throws(()=>compare(()=>fixture.replace('PASS','FAIL')),/Unverified/)
  assert.throws(()=>compare(()=>fixture.replace('transfer_ms','other')),/Missing timing/)
} finally { Object.assign(console,report) }
console.log('Passed worker comparison checks')
