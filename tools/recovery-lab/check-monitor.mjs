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
const {pressure}=await import('./monitor-candidate.mjs')
assert.equal(pressure('MemAvailable:  1528684 kB\nSwapTotal: 6291452 kB\nSwapFree: 3897732 kB','900'),'1528684,2393720,900')
assert.equal(pressure('',''),'NA,NA,NA')
const {readFileSync}=await import('node:fs')
const native=readFileSync(new URL('../../android/app/src/main/java/xyz/arxonchain/app/InAppBrowserOverlay.java',import.meta.url),'utf8')
const detach=native.slice(native.indexOf('private void detachSurface'),native.indexOf('private void selectTab'))
assert.match(detach,/pages.removeView\(tab\)/)
assert.doesNotMatch(detach,/destroy\(|loadUrl\(|revokePortal/)
assert.match(native,/detachSurface\(item\)[\s\S]+pages.addView\(tab,[\s\S]+tab.onResume\(\)[\s\S]+validateReturn\(tab\)/)
assert.match(native,/web.onPause\(\);\s*detachSurface\(web\);/)
const gloss=readFileSync(new URL('../../src/walletFigma/flow/LiveScroll.tsx',import.meta.url),'utf8')
assert.doesNotMatch(gloss.slice(0,gloss.indexOf('export const frostWash')),/filter:|<span/)
console.log('PASS memory diagnostic parser and browser attachment source checks')
