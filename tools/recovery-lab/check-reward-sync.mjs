// Run the hook callbacks against deferred server responses and a synthetic visibility clock.
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
function run(name,start,end,deps,tail=''){
  const src=readFileSync(new URL('../../src/hooks/'+name+'.tsx',import.meta.url),'utf8').replaceAll('\r','')
  const i=src.indexOf(start),j=src.indexOf(end,i+1)
  assert.ok(i>=0 && j>i)
  return Function(...Object.keys(deps),stripTypeScriptTypes('function test(){'+src.slice(i,j)+tail+'}')+';return test()')(...Object.values(deps))
}
const scope={revision:0,fetchId:0,active:true}
const credited=[],pending=[],calls=[]
const db={
  async rpc(name){calls.push(name)},
  from(){return this}, select(){return this},eq(){return this},
  maybeSingle(){return new Promise(resolve=>pending.push((points,id='A')=>resolve({data:{user_id:id,total_points:points}})))}
}
const refresh=run('usePoints','const fetchPoints = useCallback','const addPoints = useCallback',{
  user:{id:'A'},scope,supabase:db,useCallback:f=>f,sanitizeUserPoints:x=>x,
  setPoints:value=>credited.push(value.total_points),setLoading(){},calculateRank(){},pointsCacheKey:x=>x,cacheSet(){}
},'return fetchPoints')
const wait=()=>new Promise(resolve=>setImmediate(resolve))
const slow=refresh()
await wait()
const fast=refresh()
await wait()
pending[1](91)
await fast
pending[0](42)
await slow
assert.deepEqual(credited,[91])
assert.deepEqual(calls.slice(0,2),['credit_my_pending_mining','credit_my_pending_tasks'])
const mismatch=refresh()
await wait()
pending[2](90,'B')
await mismatch
const realtime=refresh()
await wait()
scope.revision++
pending[3](19)
await realtime
const logout=refresh()
await wait()
scope.active=false
pending[4](20)
await logout
assert.deepEqual(credited,[91])
console.log('PASS reward refresh ordering, account mismatch, realtime replacement and logout')
const doc=new EventTarget()
doc.hidden=false
const timers=new Set(),ticks=[]
let now=10
const dispose=run('useMining','const stopTimer = () =>','}, [isMining, sessionId, recomputeFromStartTime, tickMs]',{
  document:doc,intervalRef:{current:null},tickMs:1000,
  recomputeFromStartTime:()=>ticks.push(now),
  setInterval:()=>{const id=Symbol();timers.add(id);return id},
  clearInterval:id=>timers.delete(id)
})
assert.equal(timers.size,1)
doc.hidden=true
doc.dispatchEvent(new Event('visibilitychange'))
assert.equal(timers.size,0)
now=130
doc.hidden=false
doc.dispatchEvent(new Event('visibilitychange'))
assert.deepEqual(ticks,[10,130])
assert.equal(timers.size,1)
dispose()
doc.dispatchEvent(new Event('visibilitychange'))
assert.equal(timers.size,0)
console.log('PASS hidden mining timer suspension, immediate resume and cleanup')
