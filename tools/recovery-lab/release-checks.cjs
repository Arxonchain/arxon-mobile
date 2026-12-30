const fs=require('node:fs'),assert=require('node:assert/strict'),ts=require('node:module').stripTypeScriptTypes
const src=require('node:path').join(process.cwd(),'src')+'/',read=n=>fs.readFileSync(src+n,'utf8').replaceAll('\r\n','\n')
const plain=n=>ts(read(n).replace(/^import .*$/gm,'').replaceAll('export ',''))
const fake=new Map(),cacheGet=k=>fake.get(k),cacheSet=(k,data)=>fake.set(k,{data}),ids={BTC:'bitcoin',SOL:'solana',ETH:'ethereum',USDC:'usd-coin',USDT:'tether'};
let outage='',count=0;
const fetch=async link=>{
 count++;
 const url=new URL(link),q=url.searchParams,ex=url.hostname.includes('kraken');
 if(outage==='both'||(ex?'ex':'cg')===outage)throw Error('test outage')
 const now=Date.now(),size=Number(q.get('interval'))||5;
 const rows=Array.from({length:720},(_,i)=>[now-(719-i)*size*60000,100+i])
 return {ok:true,json:async()=>ex?{result:{x:rows.map(([t,p])=>[t/1000,0,0,0,p])}}:{prices:Array.from({length:1000},(_,i)=>[now-(999-i)*86400000*(Number(q.get('days'))||2400)/999,100+i])}}
}
const load=Function('fetch','cacheGet','cacheSet','CG_IDS',plain('chainWallet/marketChart.ts')+';return loadMarketChart')(fetch,cacheGet,cacheSet,ids);
(async()=>{
for(outage of ['','ex','cg'])for(const sym of Object.keys(ids))for(const [range,h] of Object.entries({'1H':1,'1D':24,'1W':168,'1M':720,'1Y':8760,All:Infinity})){
 fake.clear();const [a,b]=await Promise.all([load(sym,range),load(sym,range)]);
 assert.deepEqual(a,b);assert(a.length>=2&&a.length<=72);assert(a[0].t>=Date.now()-h*3600000-1000);
 assert(a.at(-1).t-a[0].t>=(isFinite(h)?h*.75:365*24)*3600000);
}
fake.clear();outage='both';await assert.rejects(load('ETH','1M'));outage='';await load('ETH','1M')
console.log('90 chart cases plus total outage and retry passed')
const vault=read('walletFigma/flow/VaultScreens.tsx')
const fmt=Function('live','id','amount','liveTicker',plain('walletFigma/flow/vaultAmount.ts')+vault.slice(vault.indexOf('  const submission =',vault.indexOf('function Result(')),vault.indexOf('  const vaultNow =',vault.indexOf('function Result(')))+'return shown')
const progress=Function(plain('chainWallet/vaultProgress.ts')+';return vaultProgress')()
for(const id of ['vault-done','priv-done','unshield-done','move-home-done'])for(const [amount,value] of [['.1','0.10'],['0.10','0.10'],['1.234567891','1.234567891'],['0.000000001','0.000000001']]){
 for(const stage of ['Processing','Submitted','In block','Synced','Sync delayed','Unknown']){
 const flight={done:id,submitted:{amount},...progress(stage,'test')}
 assert.equal(fmt({app:true,flight},id,'',()=> 'tARX'),value+' tARX')
 assert.equal(fmt({app:true,flight},'other','0',()=> 'tARX'),'Amount unavailable')
 assert.equal(flight.phase==='done',['Synced','Sync delayed'].includes(stage))
 }}
console.log('96 vault amount and status checks passed')
let raw=null;const readPrefs=Function('localStorage',plain('walletFigma/privacyPrefs.ts')+';return readPrivacyUi')({getItem:()=>raw})
assert.deepEqual(readPrefs(),{privateMode:true,hideLaunch:false,hideActivity:false,shots:true})
raw='{"shots":false,"hideActivity":true}';assert.equal(readPrefs().shots,false);assert.equal(readPrefs().hideActivity,true)
console.log('Default and saved preferences passed')
})()
