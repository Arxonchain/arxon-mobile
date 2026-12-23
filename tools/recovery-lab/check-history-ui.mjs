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
const {groupActivity,filterLive,receiptStatus,receiptDetails,matchesWallet}=Function('shownAmount','briefAddr',
  stripTypeScriptTypes(src)+'\nreturn {groupActivity,filterLive,receiptStatus,receiptDetails,matchesWallet}')(v=>v,v=>v)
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
assert.deepEqual(ids('Vault moves'),[0,7,29])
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
const deps={receiptDetails,inspectionId:{current:0},setInspect:v=>selected=v,activity,wallet:{rpcUrl:'fixture'},alt:{},current:{label:'Mine'},briefAddr:v=>v,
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

const tx={amount:'0.1 tARX',status:'Successful',rows:[['From','owner'],['To','contract'],['Gas','payer · relayer'],['Amount','0xabcdef']],fullFrom:'owner',fullTo:'contract'}
const vault=receiptDetails(tx,{model:'unshield',at:1700000000000})
assert.equal(vault.rows.find(r=>r[0]==='Amount')[1],tx.amount)
assert.ok(vault.rows.some(([k,v])=>k==='From' && v==='Shielded wallet'))
assert.ok(vault.rows.some(([k,v])=>k==='To' && v==='Public wallet'))
const priv=receiptDetails(tx,{model:'private'})
assert.equal(priv.amount,'Amount hidden')
assert.ok(!JSON.stringify(priv).match(/owner|contract|0xabcdef|0\.1 tARX/))
const share=Function('receiptStatus',stripTypeScriptTypes(section('ReceiptScreens.tsx','function shareFields','export function ReceiptScreens'))+'\nreturn shareFields')(receiptStatus)
assert.deepEqual(share({...priv,hash:'sensitive'}).rows,[['Network','Arxon Testnet'],['Status','Successful']])
const dash=readFileSync(new URL('../../src/features/arxon-v2/pages/DashboardNeon.tsx',import.meta.url),'utf8')
const format=Function(stripTypeScriptTypes(dash.slice(dash.indexOf('function formatLedgerChange'),dash.indexOf('const ACTIVITY_FALLBACK_LABEL')))+'\nreturn formatLedgerChange')()
assert.equal(format(-1000),'-1,000')
assert.equal(format(0.03),'+0.03')
assert.equal(format(0),'0')
console.log('PASS vault direction, receipt amount, private summary and signed ledger values')

for (const model of ['shield','unshield']) {
  assert.ok(matchesWallet({model,place:'vault'},'vault'))
  assert.ok(!matchesWallet({model,place:'vault'},'home'))
}
const belongs=Function(stripTypeScriptTypes(section('liveFrame.tsx','function belongsToWallet','function groupActivity'))+';return belongsToWallet')()
const firstOwner='0xAAA', secondOwner='0xBBB'
for (const other of [secondOwner,'0xCCC']) {
  assert.ok(!belongs({kind:'transfer',from:firstOwner,to:other},other,null))
  assert.ok(!belongs({kind:'receive',to:firstOwner},other,null))
  assert.ok(!belongs({kind:'transfer',to:firstOwner},other,null))
  assert.ok(belongs({kind:'transfer',from:other.toLowerCase(),to:firstOwner},other,null))
}
assert.ok(!belongs({kind:'receive',network:'solana',to:'Sola'},firstOwner,{sol:'sola'}))
assert.ok(belongs({kind:'receive',network:'bitcoin',to:'btc'},firstOwner,{btc:'btc'}))
assert.ok(!matchesWallet({model:'private',place:'vault'},'home'))
assert.ok(!matchesWallet({model:'public',place:'home'},'vault'))
for (const kind of ['shield','private','unshield']) {
  assert.equal(belongs({kind},firstOwner,null,0),false)
  assert.equal(belongs({kind,vaultIndex:1},firstOwner,null,0),false)
  assert.equal(belongs({kind,vaultIndex:1},secondOwner,null,1),true)
}
console.log('PASS public account isolation and indexed Vault history')
