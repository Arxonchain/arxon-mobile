import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const read=name=>readFileSync(new URL('../../src/'+name,import.meta.url),'utf8').replaceAll('\r','')
const wallet=name=>read('chainWallet/'+name+'.ts')
function part(s,start,end){
  const i=s.indexOf(start),j=s.indexOf(end,i+1)
  assert.ok(i>=0 && j>i,start)
  return s.slice(i,j)
}
function load(body,deps={}){
  return Function(...Object.keys(deps),stripTypeScriptTypes('function run(){\n'+body.replace(/^export /gm,'').replace(/^import .*$/gm,'')+'\n}\nrun();').replace(/run\(\);\s*$/,'return run();'))(...Object.values(deps))
}
const parseWalletSecret=load(wallet('walletEnvelope')+'\nreturn parseWalletSecret')
assert.equal(parseWalletSecret(' phrase   fixture ').mnemonic,'phrase fixture')
for(const bad of ['','{}','[]','{',...[{v:3},{sk:7},{notes:{}},{notes:[null]},{accounts:[]}].map(x=>JSON.stringify({mnemonic:'fixture',...x}))])
  assert.throws(()=>parseWalletSecret(bad))
const accounts=[{index:0,label:'One'},{index:1,label:'Two'}]
let saved=null
const unlock=load(part(wallet('session'),'export async function unlockWithPassword','export async function saveDeviceBackup')+'\nreturn unlockWithPassword',{
  checkUnlockPassword:async()=>true,currentPassword:()=>null,rememberPassword:()=>{},parseWalletSecret,
  sessionStore:{getBox:()=>true,setAccounts:rows=>saved=rows},localStorage:{getItem:k=>k==='arxon.hdAccounts'?saved:null},
  openSecret:async()=>JSON.stringify({v:2,mnemonic:'fixture',accounts})
})
assert.equal(await unlock('test'),'fixture')
assert.deepEqual(saved,accounts)
saved[1].label='Newer'
assert.equal(await unlock('test'),'fixture')
assert.equal(saved[1].label,'Newer')
console.log('PASS missing account list recovery, newer metadata preservation and malformed backup checks')
const tokens=wallet('swap/tokens'),exec=wallet('swap/execute')
const {assertSwapIntent,quoteExpired}=load(part(tokens,'export function destAddressFor','function trimAmount')+
  part(tokens,'export function toBaseUnits','export function fromBaseUnits')+wallet('swap/lifi')+'\nreturn {assertSwapIntent,quoteExpired}')
const from={id:'usdt',chain:'ethereum',lifiChain:1,address:'0xAb',decimals:6}
const to={id:'sol',chain:'solana',lifiChain:1151111081099710,address:'Sol',decimals:9}
const input={from,to,addrs:{eth:'0xCd',sol:'Destination'},amount:'1.2'}
const q={action:{fromToken:from,toToken:to,fromChainId:1,toChainId:to.lifiChain,fromAddress:'0xcd',toAddress:'Destination',fromAmount:'1200000',slippage:.005},
  estimate:{toAmount:'100',toAmountMin:'99'},transactionRequest:{chainId:1,from:'0xCD'},fetchedAt:100}
assertSwapIntent(q,input)
for(const change of [{fromToken:to},{toToken:{...to,decimals:2}},{toAddress:'destination'},{fromAddress:''},{fromAmount:'12'},{slippage:.02},{fromChainId:2},{toChainId:1}])
  assert.throws(()=>assertSwapIntent({...q,action:{...q.action,...change}},input))
for(const change of [{estimate:{toAmount:'1',toAmountMin:'2'}},{transactionRequest:{chainId:2}},{transactionRequest:{from:'0xEE'}}])
  assert.throws(()=>assertSwapIntent({...q,...change},input))
for(const now of [99,45100]) assert.ok(quoteExpired(q,now))
assert.ok(!quoteExpired(q,45099))
assert.ok(quoteExpired({fetchedAt:NaN}))
async function approval(mode){
  let index=0,allowance=1n
  const events=[]
  const client={readContract:async()=>allowance,waitForTransactionReceipt:async({hash})=>{
    events.push('receipt '+hash)
    if(mode==='switch')index=1
    if(mode==='timeout')throw Error()
    allowance=hash==='reset'||mode==='low'?0n:20n
    return {status:mode==='fail'?'reverted':'success'}
  }}
  const ensure=load(part(exec,'function checkSession','export async function executeQuote')+
    part(exec,'async function ensureAllowance','async function sendSol')+'return ensureAllowance',{
    sessionStore:{accountIndex:()=>index},currentPassword:()=>true,autoLockDue:()=>mode==='locked',quoteExpired:()=>false,
    createPublicClient:()=>client,ETHEREUM:{},ETHEREUM_RPC:'',ETHEREUM_RPC_TIMEOUT_MS:1,http:()=>{},
    resolveAccount:()=>({address:'owner'}),ERC20_ALLOWANCE_ABI:[],ERC20_APPROVE_ABI:[],USDT_ETH:'token',
    ethereumWalletClient:()=>({writeContract:async()=>{events.push('reset');return 'reset'},sendTransaction:async()=>{events.push('approve');return 'approve'}}),
    encodeFunctionData:()=>''})
  const run=()=>ensure('fixture',0,'token','spender',20n,q)
  if(mode==='ok')await run()
  else await assert.rejects(run(),/Approval|locked|allowance/)
  assert.deepEqual(events,mode==='locked'?[]:['ok','low'].includes(mode)?['reset','receipt reset','approve','receipt approve']:['reset','receipt reset'])
}
for(const mode of ['ok','switch','timeout','low','fail','locked'])await approval(mode)
console.log('PASS quote matching, expiry, approval receipts, account switch and allowance checks')
const runMining=load(part(read('features/arxon-v2/pages/MiningV2.tsx'),'const miningBusy','const handleMiningToggle')+'return runMining',{useRef:current=>({current}),useCallback:f=>f})
let count=0
await Promise.all([runMining(async()=>count++),runMining(async()=>count++)])
assert.equal(count,1)
await assert.rejects(runMining(async()=>{throw Error('offline')}))
await runMining(async()=>count++)
assert.equal(count,2)
console.log('PASS mining action serialization and retry after failure')
const tasks=read('features/arxon-v2/pages/TasksV2.tsx')
let calls=0,rows=new Map()
const confirmTask=load(part(tasks,'const claimBusy','const totalRewards')+'return confirmComplete',{
  useRef:current=>({current}),user:{},setPendingConfirm(){},setCompleting(){},userTasks:rows,
  supabase:{rpc:async()=>{calls++;return {data:{success:true,points:3}}}},
  setUserTasks:fn=>rows=fn(rows),refreshPoints:async()=>{},triggerConfetti(){},toast(){},window:new EventTarget()
})
const task={id:'sample',points_reward:10}
await Promise.all([confirmTask(task),confirmTask(task)])
assert.equal(calls,1)
assert.equal(rows.get(task.id).points_awarded,3)
console.log('PASS duplicate task tap and server awarded amount')
const {sample}=await import('./monitor-candidate.mjs')
const mem='** MEMINFO in pid 6863 [xyz.arxonchain.app.recoverya] **\nGraphics: 111613\nTOTAL PSS: 268626 TOTAL RSS: 361453 TOTAL SWAP PSS: 69759\nActivities: 1\nWebViews: 2'
assert.equal(sample(mem,'6863'),'6863,268626,361453,69759,111613,2,1')
assert.throws(()=>sample(mem,'123'))
assert.throws(()=>sample('','6863'))
console.log('PASS Android sample parser and restart detection')
