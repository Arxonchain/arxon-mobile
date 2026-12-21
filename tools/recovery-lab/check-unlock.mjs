import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
const src=readFileSync(new URL('../../src/walletFigma/flow/UnlockScreens.tsx',import.meta.url),'utf8')
function extract(source) {
  const normalized=source.replace(/\r\n?/g,'\n')
  const start=normalized.indexOf('  const active = useRef(false)')
  const end=normalized.indexOf('  return (\n    <Screen>',start)
  assert.ok(start>=0 && end>start,'Cannot locate the unlock handlers before JSX')
  return normalized.slice(start,end)
}
const code=extract(src)
assert.ok(code===extract(src.replace(/\r?\n/g,'\r\n')),'Windows handler extraction differs')
const render=Function('live','useRef','useState','useEffect','go','sessionStore','value','wrong',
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
