import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

function extract(file, start, end) {
  const src = readFileSync(new URL('../../src/hooks/'+file+'.tsx', import.meta.url),'utf8')
  const a = src.indexOf(start), b = src.indexOf(end,a)
  assert.ok(a >= 0 && b > a)
  return src.slice(a,b)
}
const effect = extract('usePoints','const triggerConfetti = useCallback','// Calculate user')
  .replace("import('canvas-confetti')",'load()')
let native = true, loads = 0, paints = 0
const triggerConfetti = Function('document','useCallback','load', effect+';return triggerConfetti')(
  {documentElement:{classList:{contains:key=>native && key==='arxon-shell'}}},
  fn=>fn, async()=>{ loads++; return {default:()=>paints++} })
const source = extract('useMining','const claimPoints = async','// Timer and points calculation')
for (const points of [18,0,null]) {
  const messages = [], calls = []
  let refreshed = 0, session = 'test'
  const deps = {
    sessionId:session, user:{id:'mock'}, earnedPoints:18, claimInProgressRef:{current:false},
    triggerConfetti, toast:m=>messages.push(m), publicErrorToast:()=>({title:'error'}),
    console:{error(){}}, refreshPoints:async()=>refreshed++, setSessionId:v=>session=v,
    supabase:{rpc:async(...args)=>{
      calls.push(args)
      return points===null ? {error:'failed'} : {data:{success:true,points}}
    }}
  }
  for (const name of ['setIsClaiming','setIsMining','setSessionMaxed','setElapsedTime','setEarnedPoints','clearActiveSessionCache','cancelMiningNotification']) deps[name]=()=>{}
  for (const name of ['lastDbPointsRef','lastDbWriteAtRef','sessionStartTimeRef','endingRef']) deps[name]={}
  const claim = Function(...Object.keys(deps),stripTypeScriptTypes(source)+';return claimPoints')(...Object.values(deps))
  await claim()
  assert.deepEqual(calls,[['end_and_credit_mining_session',{p_session_id:'test'}]])
  assert.equal(messages.length,1)
  assert.equal(refreshed,points===null?0:1)
  assert.equal(session,points===null?'test':null)
  assert.equal(deps.claimInProgressRef.current,false)
  if (points) {
    assert.match(messages[0].description,/\+18 ARX-P/)
    assert.equal(messages[0].style.animation,'none')
    assert.equal(messages[0].style.background,'#101722')
  } else assert.equal(messages[0].title,points===null?'error':'Claim Issue')
}
triggerConfetti()
assert.equal(loads,0)
native=false
triggerConfetti()
await Promise.resolve()
assert.equal(paints,1)
