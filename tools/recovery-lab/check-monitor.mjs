import assert from 'node:assert/strict'
import {collect,diagnose} from './monitor-candidate.mjs'
const pid='22500'
const report='MEMINFO in pid 22500 [xyz.arxonchain.app.recoverya]\nTOTAL PSS: 454770'
const history='timestamp=2026-12-27 10:40:00 pid=22500 realUid=1\n process=xyz.arxonchain.app.recoverya reason=3 (LOW_MEMORY) subreason=0\ntimestamp=2026-12-26 pid=22500 realUid=2\n process=renderer reason=13 (OTHER)'
for(const now of ['ABSENT','31234',pid]){
  const read=cmd=>cmd==='pidof'?now:history
  const result=diagnose(pid,read)
  assert.match(result,/reason=3 LOW_MEMORY/)
  assert.doesNotMatch(result,/OTHER/)
  if(now!==pid)await assert.rejects(collect(pid,read),/changed or disappeared/)
}
let attempts=0
const retry=cmd=>cmd==='pidof'?pid:attempts++?report:''
assert.match(await collect(pid,retry,async()=>{}),/^22500,454770,/)
assert.equal(attempts,2)
assert.match(diagnose(pid,cmd=>cmd==='pidof'?pid:''),/No matching/)
await assert.rejects(collect(pid,()=>{throw Error('ADB disconnected')}),/ADB disconnected/)
console.log('PASS Android PID changes, missing reports, exit filtering and ADB failure')
