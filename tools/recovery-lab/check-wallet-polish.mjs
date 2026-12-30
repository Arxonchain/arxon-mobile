import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
const read = path => readFileSync(new URL('../../'+path,import.meta.url),'utf8').replace(/\r/g,'');
const flow = path => read('src/walletFigma/flow/'+path);
const compile = (src,env,symbol) => Function(...Object.keys(env),
  stripTypeScriptTypes(src.replace(/^import .*$/gm,'').replace(/^export /gm,''))+'\nreturn '+symbol)(...Object.values(env));

const tx = compile(flow('openExternal.ts').split('export function explorerTxUrl')[1].replace(/^/, 'function explorerTxUrl'),
  {NETWORKS:{ethereum:{explorer:'https://etherscan.io'}}},'txExplorerUrl');
const hash='0x'+'a'.repeat(64);
const target='https://scan.arxonchain.org/#/tx/'+hash;
assert.equal(tx(hash,'arxon'),target);
assert.equal(tx(hash,'ethereum'),'https://etherscan.io/tx/'+hash);
assert.equal(tx(hash,'solana'),'https://solscan.io/tx/'+hash);
assert.equal(tx(hash,'bitcoin'),'https://mempool.space/tx/'+hash);
const safe = compile(flow('inAppBrowse.ts'),{},'safeBrowseUrl');
assert.equal(safe('https://scan.arxonchain.org/tx/'+hash),target);
assert.equal(safe('javascript:bad()'),null);

let fallback=false;
const now=Date.now();
const chart=compile(read('src/chainWallet/marketChart.ts'),{
 CG_IDS:{ETH:'ethereum'},cacheSet(){},cacheGet(){return null},
 fetch:async url=>{
   if(fallback && url.includes('coingecko'))return {ok:false};
   if(fallback){
     assert.match(url,/pair=ETHUSD&interval=5$/);
     return {ok:true,json:async()=>({result:{last:0,ETHUSD:[[now/1000-86100,1,1,1,12],[now/1000,1,1,1,14]]}})};
   }
   const days=new URL(url).searchParams.get('days');
   const span=days==='max'?1900:Number(days);
   return {ok:true,json:async()=>({prices:Array.from({length:240},(_,i)=>[now-(239-i)*span*360000,100+i])})};
 }
},'loadMarketChart');
const spans=[];
for(const range of ['1H','1D','1W','1M','1Y','All']){
 const pts=await chart('ETH',range);
 assert.ok(pts.length>=2 && pts.length<=72);
 const span=pts.at(-1).t-pts[0].t;
 assert.ok(!spans.length || span>spans.at(-1));
 spans.push(span);
}
fallback=true;
assert.deepEqual((await chart('ETH','1D')).map(x=>x.p),[12,14]);
assert.match(read('src/hooks/useMarketChart.ts'),/series\?\.key === key/);

const native=read('android/app/src/main/java/xyz/arxonchain/app/InAppBrowserOverlay.java');
const portal=JSON.parse(native.match(/view\.evaluateJavascript\((".*__arxonPortalReady.*"), null\);/)[1]);
let link;
const uri='wc:'+'b'.repeat(64)+'@2?relay-protocol=irn';
const field={textContent:uri,before(a){link=a}};
vm.runInNewContext(portal,{window:{},document:{getElementById(){return null},querySelector(){return field},createElement(){return {style:{}}}},MutationObserver:class {observe(){}}});
assert.equal(link.href,uri);
assert.match(native,/request\.hasGesture\(\)/);
assert.match(native,/void minimizeTabs\(\)[^}]+web\.onPause\(\)/);
assert.match(native,/void resumeTabs\(\)[^}]+selectTab/);
assert.doesNotMatch(flow('AccountScreens.tsx'),/navigate\(url\)|'\/privacy'|'\/terms'/);
assert.match(flow('PrivacyScreens.tsx'),/onReveal=\{\(\) => go\('view-shown', false\)/);
assert.match(flow('SendScreens.tsx'),/pending \? 'Submitted'/);
assert.match(flow('VaultScreens.tsx'),/className="aReceipt"/);
console.log('PASS explorer routing, range isolation, six price windows, fallback candles, pairing link, tabs, wallet documents and payment states');
