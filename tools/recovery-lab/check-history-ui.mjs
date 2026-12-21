import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
function section(file,from,to){
  const s=readFileSync(new URL('../../src/walletFigma/flow/'+file,import.meta.url),'utf8').replace(/\r/g,'')
  const start=s.indexOf(from),end=s.indexOf(to,start)
  assert.ok(start>=0 && end>start,file)
  return s.slice(start,end).replace(/^export /gm,'')
}
const src=section('liveFrame.tsx','function groupActivity','function toLiveInspect')+
  section('ActivityScreens.tsx','function filterLive','function filterRows')+
  section('TestnetHistory.tsx','export function isMainnetActivity','export function TestnetHistory')+
  section('receiptRows.ts','export function receiptStatus','function clipValue')
const {groupActivity,filterLive,receiptStatus}=Function('shownAmount','briefAddr',
  stripTypeScriptTypes(src)+'\nreturn {groupActivity,filterLive,receiptStatus}')(v=>v,v=>v)
const item=(age,kind,network='arxon',token='tARX',to='to')=>{
  const at=new Date()
  at.setDate(at.getDate()-age)
  return {at:+at,kind,network,token,to,hash:String(age),amount:'1'}
}
const all=groupActivity([item(30,'transfer'),item(7,'unshield'),item(6,'transfer','solana','SOL'),
  item(0,'shield'),item(2,'receive'),item(29,'receive','arxon','tARX','')])
const rows=(type='All',token='All tokens',date)=>filterLive(all,type,token,date).flatMap(g=>g.items)
const ids=(...args)=>rows(...args).map(x=>Number(x.hash))
assert.deepEqual(ids(),[0,2,6,7,29,30])
assert.deepEqual(ids('All','ARX','Last 7 days'),[0,2])
assert.deepEqual(ids('Testnet','All tokens','Last 30 days'),[0,2,7,29])
assert.deepEqual(ids('Mainnet','SOL'),[6])
assert.deepEqual(ids('Shield'),[0])
assert.deepEqual(ids('Unshield'),[7])
assert.deepEqual(ids('Private'),[29])
assert.deepEqual(rows('Received').map(x=>x.place),['home','vault'])
for(const [raw,want] of [['submitted','Pending'],['unsuccessful','Failed'],['confirmed','Successful'],['Unverified','Unverified']])
  assert.equal(receiptStatus(raw),want)
console.log('PASS activity ordering, date boundaries, network, asset, privacy and receipt labels')

const mining=readFileSync(new URL('../../src/features/arxon-v2/pages/PointsHistoryV2.tsx',import.meta.url),'utf8')
const functions=mining.slice(mining.indexOf('function pointsGroup'),mining.indexOf('function relTime'))
const {matchesPoints,points}=Function(stripTypeScriptTypes(functions)+'\nreturn {matchesPoints,points}')()
for(const [category,want] of [['task','Rewards'],['mining','Mining'],['referral','Referrals'],['nexus_receive','Nexus'],['arena_stake','Arena'],['unknown','Other']]){
  assert.ok(matchesPoints({category,amount:1},want))
}
assert.ok(matchesPoints({amount:-2},'Deductions'))
assert.ok(!matchesPoints({amount:-2},'Credits'))
assert.notEqual(points(0.03),points(0))
console.log('PASS mining ledger categories, credit and deduction filters and fractional amounts')

// A delayed response must never replace a more recently selected receipt.
const method=section('liveFrame.tsx','    openTx: async','    words,')
let selected,finish
const slow=new Promise(resolve=>{finish=resolve})
const bitcoin='btc-fixture'
const activity=[{items:[{hash:bitcoin,kind:'received',network:'bitcoin',fromAddr:'sender',party:'owner'}]}]
const deps={inspectionId:{current:0},setInspect:v=>selected=v,activity,wallet:{rpcUrl:'fixture'},alt:{},current:{label:'Mine'},briefAddr:v=>v,
  ownLabel:(label,v)=>label+' '+v,inspectTx:()=>slow,toLiveInspect:()=>({rows:[]}),isRelayerText:()=>false}
const open=Function(...Object.keys(deps),'return '+stripTypeScriptTypes('({'+method+'}).openTx'))(...Object.values(deps))
const first=open('0x'+'a'.repeat(64))
await open(bitcoin)
assert.equal(selected.status,'Unverified')
assert.equal(selected.fullRows[0][1],'sender')
finish({})
await first
assert.equal(selected.hash,bitcoin)
console.log('PASS receipt selection race, incoming sender and unverified network status')
