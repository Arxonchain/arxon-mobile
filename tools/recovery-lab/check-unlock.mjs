import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
const src=readFileSync(new URL('../../src/walletFigma/flow/UnlockScreens.tsx',import.meta.url),'utf8')
function extract(source) {
  const normalized=source.replace(/\r\n?/g,'\n')
  const start=normalized.indexOf('  const active = useRef(false)')
  const end=normalized.indexOf('  if (repair) return <RepairChange',start)
  assert.ok(start>=0 && end>start,'Cannot locate the unlock handlers before JSX')
  return normalized.slice(start,end)
}
const code=extract(src)
assert.ok(code===extract(src.replace(/\r?\n/g,'\r\n')),'Windows handler extraction differs')
const render=Function('live','useRef','useState','useEffect','go','sessionStore','value','wrong','manualSignIn',
  stripTypeScriptTypes(code)+'\nreturn attempt')
let state=[],effects=[],routes=[],calls=0
const live={app:true,ready:true,locked:true,unlock:async()=>{calls++;return true}}
function draw(){
  let i=0
  effects=[]
  const attempt=render(live,v=>state[i++]??={current:v},v=>{
    const k=i++
    return [state[k]??=v,x=>state[k]=x]
  },fn=>effects.push(fn),id=>routes.push(id),{biometrics:()=>false},'fixture',false)
  effects.forEach(fn=>fn())
  return attempt
}
const attempt=draw()
await Promise.all([attempt(false),attempt(false)])
assert.equal(calls,1)
draw()
assert.deepEqual(routes,[])
live.sessionPassword='fixture'
live.address='fixture'
live.startId='home'
draw()
assert.deepEqual(routes,[])
live.locked=false
draw()
draw()
assert.deepEqual(routes,['home'])
for (const [code,unlock] of [['U1',async()=>false],['U2',async()=>{throw Error('fixture')}],['U3',async()=>true]]) {
  state=[];routes=[]
  Object.assign(live,{locked:true,unlock,address:null,sessionPassword:null})
  await draw()(false)
  if(code==='U3') Object.assign(live,{locked:false,sessionPassword:'fixture'})
  draw()
  assert.ok(state.some(v=>typeof v==='string' && v.includes(code)))
  assert.deepEqual(routes,[])
}
console.log('PASS delayed unlock state, duplicate taps, single Home transition and failed restore messages')

const context=readFileSync(new URL('../../src/chainWallet/ChainWalletContext.tsx',import.meta.url),'utf8')
const begin=context.indexOf('  const unlockSession = useCallback')
const end=context.indexOf('  const lockSession = useCallback',begin)
assert.ok(begin>=0 && end>begin)
for (const mode of ['success','wrong','unreadable','interrupted']) {
  let locked=true, secret=null, pass=null, notes=null
  const deps={
    sessionEpoch:{current:0},useCallback:fn=>fn, nativeBridge:()=>false,
    unlockWithPassword:async password=>{
      if(mode==='wrong') return null
      pass=password
      return 'fixture'
    },
    sessionStore:{getBox:()=>({})},
    storage:{getMnemonic:async()=>null,getShieldedSk:async()=>null,getNotes:async()=>null},
    loadNotes:async()=>{if(mode==='interrupted') deps.sessionEpoch.current++; if(mode==='unreadable') throw Error('fixture read failed'); return [{fixture:true}]},
    setNotes:v=>notes=v,setMnemonic:v=>secret=v,setLocked:v=>locked=v,
    currentPassword:()=>pass,rememberPassword:v=>pass=v,
    debugWalletLog:()=>{},storageLeakFlags:()=>({})
  }
  const unlock=Function(...Object.keys(deps),stripTypeScriptTypes(context.slice(begin,end))+'\nreturn unlockSession')(...Object.values(deps))
  if(mode==='unreadable') await assert.rejects(unlock('test'),/fixture read failed/)
  else assert.equal(await unlock('test'),mode==='success')
  assert.equal(locked,mode!=='success')
  assert.equal(secret,mode==='success'?'fixture':null)
  assert.equal(pass,mode==='success'?'test':null)
  assert.deepEqual(notes,mode==='success'?[{fixture:true}]:null)
}
console.log('PASS wallet unlock callback completion, rejected password and failed note restoration')


const lockEnd=context.indexOf('  const logout = useCallback',end)
assert.ok(lockEnd>end)
let locked=false, pass='fixture', words='fixture', notes=[1], rejectCleanup
const delayed=new Promise((_,reject)=>{rejectCleanup=reject})
const deps={
  useCallback:f=>f,keyRun:{current:0},boundVault:{current:{}},setLabKey(){},setShieldedPk(){},sessionEpoch:{current:0},historyGen:{current:0},syncOwner:{current:{}},
  sessionStore:{hasPassword:()=>true},debugWalletLog(){},console:{warn(){}},
  rememberPassword:v=>pass=v,setLocked:v=>locked=v,setMnemonic:v=>words=v,setNotes:v=>notes=v,
  dropPlainSecretsIfEncrypted:()=>delayed
}
const lock=Function(...Object.keys(deps),stripTypeScriptTypes(context.slice(end,lockEnd))+'\nreturn lockSession')(...Object.values(deps))
const finishing=lock()
assert.deepEqual([locked,pass,words,notes,deps.sessionEpoch.current,deps.syncOwner.current],[true,null,null,[],1,null])
assert.equal(deps.boundVault.current,null)
rejectCleanup(Error('fixture'))
await finishing
assert.equal(locked,true)
const frame=readFileSync(new URL('../../src/walletFigma/flow/liveFrame.tsx',import.meta.url),'utf8')
assert.match(frame,/logout: wallet\.lockSession/)
assert.doesNotMatch(frame,/rememberPassword\(pass\)/)
const start=frame.indexOf('    const expire = (inactive')
const stop=frame.indexOf("    document.addEventListener('visibilitychange'",start)
assert.ok(start>=0 && stop>start)
let expired=true, locks=0, touches=0, refresh=0, stopped=0, mode='5 minutes'
const env={disposed:false,wallet:{locked:false,lockSession(){locks++},refreshBalance(){refresh++}},
  currentPassword:()=>'fixture',sessionStore:{hasPassword:()=>true,autoLock:()=>mode},
  autoLockDue:()=>expired,document:{hidden:false},touchSession:()=>touches++}
const gate=Function(...Object.keys(env),stripTypeScriptTypes(frame.slice(start,stop))+'\nreturn {expire,onVis,onMove,onBrowserInput}')(...Object.values(env))
const event={isTrusted:true,preventDefault(){},stopImmediatePropagation(){stopped++}}
gate.onMove(event)
gate.onVis()
assert.deepEqual([locks,touches,refresh,stopped],[2,0,0,1])
expired=false
gate.onMove(event)
assert.equal(touches,1)
gate.onBrowserInput(); assert.equal(touches,2)
env.document.hidden=true; gate.onBrowserInput(); assert.equal(touches,2)
env.document.hidden=false; expired=true; gate.onBrowserInput(); assert.equal(touches,2); expired=false
assert.equal(gate.expire(true),false)
mode='Immediately'
assert.equal(gate.expire(true),true)
console.log('PASS immediate lock, cleanup failure, inactive app, expired resume and first input')
