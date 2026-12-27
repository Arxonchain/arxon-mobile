import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const src=readFileSync(new URL('../../src/features/arxon-v2/pages/DashboardNeon.tsx', import.meta.url),'utf8')
assert.doesNotMatch(src,/setLiveEarn|setLiveTodayBoost/)
assert.match(src,/liveEarn=\{isMiningLive \? miningEarn : undefined\}/)
const start=src.indexOf('const period = 60_000;')
assert.ok(start>0)
const body=src.slice(start,src.indexOf('}, [fetchDashBattles]);',start))
const doc=new EventTarget(), timers=new Map()
let now=0,calls=0
const dispose=Function('document','Date','fetchDashBattles','setTimeout','clearTimeout',
  stripTypeScriptTypes('function mount(){'+body+'}')+';return mount()')(
  doc,{now:()=>now},()=>calls++,(fn,ms)=>timers.set(fn,ms)&&fn,fn=>timers.delete(fn))
function visibility(hidden,time){
  now=time
  doc.hidden=hidden
  doc.dispatchEvent(new Event('visibilitychange'))
}
assert.deepEqual([...timers.values()],[60000])
visibility(true,5000)
assert.equal(timers.size,0)
visibility(false,20000)
assert.deepEqual([...timers.values()],[40000])
assert.equal(calls,0)
visibility(true,30000)
visibility(false,160000)
visibility(false,160000)
assert.equal(calls,1)
assert.deepEqual([...timers.values()],[60000])
now+=60000
timers.keys().next().value()
assert.equal(calls,2)
dispose()
visibility(false,400000)
assert.equal(timers.size,0)
assert.equal(calls,2)
console.log('PASS dashboard pause, resume, refresh cadence and cleanup')
