import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8').replaceAll('\r','');
const window = new EventTarget();
const document = Object.assign(new EventTarget(), { documentElement:{classList:{contains:()=>true}} });
const mode = stripTypeScriptTypes(read('src/lib/notificationMode.ts').replace(/^import .*$/m,'').replaceAll('export function','function '));
const {miningVisible, walletNotice} = Function('window','document',mode+';return {miningVisible,walletNotice}')(window,document);
assert.equal(miningVisible(), false);
for (const detail of ['mining','wallet','mining','wallet']) {
  window.dispatchEvent(new CustomEvent('arxon-app-mode',{detail}));
  assert.equal(miningVisible(), detail === 'mining');
}
assert.ok(walletNotice('wallet_transfer') && walletNotice('transaction_received') && !walletNotice('arena_win'));
assert.doesNotMatch(read('src/walletFigma/flow/UnlockScreens.tsx'), /Opening wallet/);
assert.match(read('src/features/arxon-v2/pages/ArenaV2.tsx'), /export .*PredictionMarketV2/);
const script = read('android/app/src/main/res/raw/arxon_portal.js');
let sent;
window.top = window;
window.ArxonAccount = {postMessage: data => { sent=data; }};
const ctx = {window,document,location:{origin:'https://example.org'},navigator:{userActivation:{isActive:true}},EventTarget,CustomEvent,setTimeout,clearTimeout};
vm.runInNewContext(script,ctx);
assert.equal(window.ethereum,undefined);
ctx.location.origin='https://app.arxonchain.org';
vm.runInNewContext(script,ctx);
const rpc = method => window.ethereum.request({method});
assert.equal(await rpc('eth_chainId'),'0x1c03');
assert.equal((await rpc('eth_accounts')).length,0);
const denied=rpc('eth_requestAccounts');
window.ArxonAccount.onmessage({data:'1:cancel'});
await assert.rejects(denied,{code:4001});
const result=rpc('eth_requestAccounts');
assert.equal(sent,'view:2');
const address='0x'+'c'.repeat(40);
window.ArxonAccount.onmessage({data:'1:cancel'});
window.ArxonAccount.onmessage({data:'2:'+JSON.stringify({address,balance:'1'})});
assert.equal((await result)[0],address);
await assert.rejects(rpc('eth_sendTransaction'),{code:4200});
await assert.rejects(rpc('personal_sign'),{code:4200});
window.dispatchEvent(new Event('pagehide'));
assert.equal((await rpc('eth_accounts')).length,0);
console.log('PASS mode isolation, Arena entry, Portal origin, consent, stale replies, signing rejection and disconnect');

// Verify the hosted chooser stays in control and retains the original WC handler.
const native = read('android/app/src/main/java/xyz/arxonchain/app/InAppBrowserOverlay.java');
assert.doesNotMatch(native, /AlertDialog/);
assert.match(native, /consent\("Connect wallet"/);
assert.match(native, /!mainFrame \|\| !PORTAL.equals/);
assert.doesNotMatch(script, /target\.click\(|stopImmediatePropagation/);
const local = {after(){},setAttribute(){},dataset:{},style:{},textContent:'Browser wallet'};
let runs=0, retry, observe;
let choose;
const wc = {dataset:{},style:{},closest:()=>scope,onclick:()=>runs++,addEventListener:(_,fn)=>choose=fn};
local.parentElement=wc.parentElement={};
let priority=false;
local.compareDocumentPosition=()=>priority?2:4;
local.before=button=>{priority=button===wc};
const scope = {
  textContent:'Connecting to the WalletConnect relay is taking longer than expected',
  querySelectorAll:()=>[local,wc], querySelector:()=>retry,
  append:button=>{retry=button}
};
ctx.MutationObserver=class {constructor(fn){observe=fn} observe(){}};
document.getElementById=id=>id==='wc'?wc:null;
document.createElement=()=>({dataset:{},style:{},remove(){retry=null}});
document.dispatchEvent(new Event('DOMContentLoaded'));
assert.equal(local.textContent,'Arxon Wallet · Direct');
assert.equal(priority,true);
assert.ok(retry);
wc.onclick();
assert.equal(runs,1);
scope.textContent='Connected';
observe();
assert.equal(retry,null);
scope.textContent="Loading the wallet library is taking longer than expected"; observe(); assert.ok(retry);
const ui=read('src/walletFigma/flow/UnlockScreens.tsx');
assert.doesNotMatch(ui,/0\.0004 ARX|Sent privately · amount hidden/);
assert.match(ui,/wcReview\?\.params/);
const providerSource=read('src/chainWallet/wcProvider.tsx');
const handler=providerSource.slice(providerSource.indexOf('    const receive = async'),providerSource.indexOf("    window.addEventListener('arxon:pair'"));
assert.ok(handler.length);
let calls=0, started=false;
const receive=Function('pairing','availableForPair','ready','bindKit','projectId','wcReady','pair','setError',
  stripTypeScriptTypes(handler)+';return receive')({current:false},{current:true},false,async()=>{started=true},'fixture',()=>started,async()=>calls++,assert.fail);
const event={detail:'wc:'+'b'.repeat(64)+'@2?relay-protocol=irn'};
await Promise.all([receive(event),receive(event)]);
assert.equal(calls,1);
await receive({detail:'invalid'});
assert.equal(calls,1);
console.log('PASS Portal chooser, custom consent, timeout recovery, review details and pairing during startup');
const wcCode=read('src/chainWallet/wc.ts');
const start=wcCode.indexOf('  const session = getWalletKit().getActiveSessions()[req.topic]');
const end=wcCode.indexOf('  switch (method)',start);
assert.ok(start>0 && end>start);
const check=Function('getWalletKit','resolveAccount','input','req','method','ARXON_CAIP',
  wcCode.slice(start,end)+'return account');
const session={expiry:Date.now()/1000+100,namespaces:{eip155:{methods:['personal_sign'],accounts:['eip155:7171:'+address]}}};
const simulate=(selected=address,method='personal_sign')=>check(
  ()=>({getActiveSessions:()=>({test:session})}),(_,index)=>({address,index}),
  {address:selected,accountIndex:2},{topic:'test'},method,'eip155:7171');
assert.equal(simulate().index,2);
assert.throws(()=>simulate('0x'+'a'.repeat(40)),/Reconnect/);
assert.throws(()=>simulate(address,'eth_sendTransaction'),/Reconnect/);
session.expiry=0;
assert.throws(()=>simulate(),/Reconnect/);
assert.equal(wcCode.match(/walletClient\(input.rpcUrl, input.mnemonic, input.accountIndex\)/g)?.length,2);
console.log('PASS selected account, session expiry and method authorization with mock accounts');

// No WalletConnect transport or relay. The only network target allowed is Arxon RPC.
ctx.AbortController=AbortController;
let reads=0;
ctx.fetch=async (url, options)=>{
  assert.equal(url,'https://rpc-test.arxonchain.org');
  const body=JSON.parse(options.body);
  assert.equal(options.credentials,'omit');
  if (body.method==='eth_getBalance') assert.deepEqual(body.params,[address,'latest']);
  reads++;
  return {ok:true,json:async()=>({id:1,result:'0x42'})};
};
const balance=a=>window.ethereum.request({method:'eth_getBalance',params:[a,'latest']});
await assert.rejects(balance(address),{code:4100});
const direct=rpc('eth_requestAccounts');
window.ArxonAccount.onmessage({data:'3:'+JSON.stringify({address,grant:'public',labTransfer:false})});
assert.equal((await direct)[0],address);
await assert.rejects(window.ethereum.request({method:'personal_sign',params:['gm',address]}),{code:4200});
assert.equal(await balance(address),'0x42');
assert.equal(await rpc('eth_blockNumber'),'0x42');
assert.equal(await rpc('eth_gasPrice'),'0x42');
await assert.rejects(balance('0x'+'d'.repeat(40)),{code:4200});
await assert.rejects(rpc('eth_sendRawTransaction'),{code:4200});
assert.equal(reads,3);
const inflight=balance(address);
window.ethereum.disconnect();
await assert.rejects(inflight,{code:4100});
assert.equal(runs,1);
console.log('PASS direct public reads with mocked Arxon RPC, no relay, stale account rejection and no signing');

// Wallet side. No keys, RPC connections, funds or live signatures.
const directSource=read('src/chainWallet/portalDirect.ts');
const reviewCode=stripTypeScriptTypes(directSource.replace(/^import .*$/gm,'').replaceAll('export function','function'));
const owner='0x'+'b'.repeat(40);
const recipient='0x'+'a'.repeat(40);
let approved=false, activeId='', reviews=[], replies=[], signed=0, sentTx=0, index=0;
const fakeHost={
  portalCurrent:id=>activeId===id, portalApproved:()=>approved,
  portalReview:(id,msg)=>reviews.push([id,msg]),
  portalFinish:(id,value)=>replies.push([id,value])
};
const fakeWindow=Object.assign(new EventTarget(),{ArxonInAppBrowser:fakeHost});
const mockRpc={
  getChainId:()=>7171,getCode:()=>undefined,estimateGas:()=>21000n,getGasPrice:()=>1n,
  getTransactionCount:()=>3,getBalance:()=>30000n,sendRawTransaction:()=>{sentTx++;return 'hash'}
};
const fixture={window:fakeWindow,document:{visibilityState:'visible'},isAddress:a=>/^0x[a-f0-9]{40}$/.test(a),
  useLayoutEffect:f=>f(),miningVisible:()=>false,currentPassword:()=>true,autoLockDue:()=>false,
  sessionStore:{accountIndex:()=>index,testnetAdded:()=>true},resolveAccount:()=>({address:owner,
  signMessage:({message})=>{signed++;return message}}),publicClient:()=>mockRpc,DEFAULT_RPC:'fixture',
  walletClient:()=>({signTransaction:async tx=>{assert.equal(tx.chainId,7171);assert.equal(tx.gas,21000n);return 'mock'}}),
  formatEther:n=>String(n)};
const {parsePortal,usePortalDirect}=Function(...Object.keys(fixture),reviewCode+';return {parsePortal,usePortalDirect}')(...Object.values(fixture));
usePortalDirect({address:owner,accountIndex:0,mnemonic:'fixture',ready:true,locked:false},true);
const tx={from:owner,to:recipient,value:'0x2',chainId:'0x1c03'};
for(const bad of [{data:'0xff'},{value:'0x0'},{chainId:1},{from:recipient},{to:null},{gas:'0x1'}])
  assert.throws(()=>parsePortal('eth_sendTransaction',[{...tx,...bad}],owner));
for(const bad of ['0x00','0x'+'01'.repeat(32),'a\nb','a\u202eb','x'.repeat(241)])
  assert.throws(()=>parsePortal('personal_sign',[bad,owner],owner));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function prepare(id,method,params){
  approved=false;activeId=id;
  fakeWindow.dispatchEvent(new CustomEvent('arxon:prepare',{detail:{id,owner,method,params}}));await flush();
}
const approve=id=>fakeWindow.dispatchEvent(new CustomEvent('arxon:approve',{detail:id}));
await prepare('reject','personal_sign',['gm',owner]);approve('reject');await flush();assert.equal(signed,0);
await prepare('msg','personal_sign',['0x676d',owner]);assert.match(reviews.at(-1)[1],/"gm"/);
approved=true;approve('msg');approve('msg');await flush();assert.equal(signed,1);
await prepare('change','eth_sendTransaction',[tx]);index=1;approved=true;approve('change');await flush();assert.equal(sentTx,0);
index=0;await prepare('expired','eth_sendTransaction',[tx]);activeId='';approved=true;approve('expired');await flush();assert.equal(sentTx,0);
await prepare('send','eth_sendTransaction',[tx]);assert.match(reviews.at(-1)[1],/Maximum total  21002/);
approved=true;approve('send');approve('send');await flush();assert.equal(sentTx,1);
assert.deepEqual(replies.at(-1),['send','hash']);
console.log('PASS mock message and testnet transfer review, approval, expiry, account switch and duplicate taps');
assert.match(native,/getPackageName\(\).equals\("xyz.arxonchain.app.recoverya"\)/);
const again=rpc('eth_requestAccounts');
window.ArxonAccount.onmessage({data:'4:'+JSON.stringify({address:owner,grant:'fixture'})});
await again;
const sign=()=>window.ethereum.request({method:'personal_sign',params:['gm',owner]});
const waiting=sign();
assert.equal(JSON.parse(sent).grant,'fixture');
await assert.rejects(sign(),{code:4001});
window.ArxonAccount.onmessage({data:'5:cancel'});
await assert.rejects(waiting,{code:4001});
const second=sign();
const sig='0x'+'b'.repeat(130);
window.ArxonAccount.onmessage({data:'6:'+sig});
assert.equal(await second,sig);
window.ethereum.disconnect();
assert.equal(JSON.parse(sent).method,'disconnect');
console.log('PASS Lab A bridge grant, cancellation, result validation and disconnect');

// Exercise the button independently of the deployed Portal and without real funds.
let card;
const signButton={textContent:'Sign message',after(node){card=node;node.isConnected=true}};
document.querySelectorAll=()=>[signButton];
document.createElement=()=>({style:{},setAttribute(){},append(...children){this.children=children},remove(){this.isConnected=false}});
observe();
assert.equal(card,undefined);
const reconnect=rpc('eth_requestAccounts');
window.ArxonAccount.onmessage({data:'7:'+JSON.stringify({address:owner,grant:'lab',labTransfer:true})});
await reconnect;
const [, ,button,status]=card.children;
await button.onclick({isTrusted:false});
assert.equal(sent,'view:7');
const cancelReview=button.onclick({isTrusted:true});
const req=JSON.parse(sent);
assert.equal(req.method,'eth_sendTransaction');
assert.equal(req.params[0].from,owner);
assert.equal(req.params[0].to,owner);
assert.equal(req.params[0].chainId,'0x1c03');
assert.equal(BigInt(req.params[0].value),1000000000000000n);
await button.onclick({isTrusted:true});
assert.equal(JSON.parse(sent).id,req.id);
window.ArxonAccount.onmessage({data:req.id+':cancel'});
await cancelReview;
assert.equal(button.disabled,false);
assert.match(status.textContent,/cancelled/);
let receiptStatus='0x1';
ctx.fetch=async (url,options)=>{
  const body=JSON.parse(options.body);
  assert.equal(body.method,'eth_getTransactionReceipt');
  assert.deepEqual(body.params,[hash]);
  return {ok:true,json:async()=>({id:1,result:{transactionHash:hash,from:owner,to:owner,blockNumber:'0x2a',status:receiptStatus}})};
};
const submit=button.onclick({isTrusted:true});
const hash='0x'+'a'.repeat(64);
window.ArxonAccount.onmessage({data:JSON.parse(sent).id+':'+hash});
await submit;
await flush();
assert.equal(button.textContent,'Confirmed');
assert.match(status.textContent,/Block 42/);
assert.equal(button.disabled,true);
assert.equal(status.children[0].href,'https://scan.arxonchain.org/#/tx/'+hash);
window.ethereum.disconnect();
assert.equal(card.isConnected,false);
console.log('PASS simulated Lab A self-transfer, trusted tap, amount, duplicate prevention, cancellation, Explorer link and disconnect');

for (const [result,label] of [['0x0','Failed on chain'],['unknown','Check status']]) {
  receiptStatus=result;
  ctx.sessionStorage={getItem:()=>hash,removeItem(){}};
  ctx.setTimeout=(fn,ms)=>ms===5000 ? queueMicrotask(fn) : setTimeout(fn,ms);
  const connection=rpc('eth_requestAccounts');
  const id=sent.split(':')[1];
  window.ArxonAccount.onmessage({data:id+':'+JSON.stringify({address:owner,grant:'lab',labTransfer:true})});
  await connection;
  await flush();
  assert.equal(card.children[2].textContent,label);
  assert.equal(sent,'view:'+id);
  window.ethereum.disconnect();
}
console.log('PASS mock receipt success, failure and unavailable status after remount without resending');

receiptStatus='0x1';
ctx.sessionStorage={getItem:()=>null};
const readOnly=rpc('eth_requestAccounts');
const lookupId=sent.split(':')[1];
window.ArxonAccount.onmessage({data:lookupId+':'+JSON.stringify({address:owner,grant:'lab',labTransfer:true})});
await readOnly;
await flush();
const [, ,review,report,lookup]=card.children;
const [,field,checkReceipt]=lookup.children;
field.value='bad';
checkReceipt.onclick({isTrusted:true});
assert.match(report.textContent,/full transaction hash/);
field.value=hash;
checkReceipt.onclick({isTrusted:true});
await flush();
assert.equal(review.textContent,'Confirmed');
assert.match(report.textContent,/Block 42/);
assert.equal(sent,'view:'+lookupId);
window.ethereum.disconnect();
console.log('PASS existing receipt lookup without a signing request');

ctx.navigator.userActivation.isActive=false;
window.dispatchEvent(new Event('pageshow'));
const lastMessage=sent;
document.readyState='loading';
window.dispatchEvent(new Event('arxon-resume'));
assert.equal((await rpc('eth_accounts')).length,0);
assert.equal(sent,lastMessage);
await assert.rejects(rpc('eth_requestAccounts'),{code:4001});
assert.doesNotMatch(native,/Reconnect this account|resume:/);
assert.match(native,/expected.equalsIgnoreCase\(owner\)/);
console.log('PASS no implicit reconnect, address bound consent');

// WalletKit sessions outlive the in-memory account during lock and cold start.
const cleanupBegin=providerSource.indexOf('    // An empty in-memory address');
const cleanupEnd=providerSource.indexOf('  }, [walletReady, ready',cleanupBegin);
assert.ok(cleanupBegin>0 && cleanupEnd>cleanupBegin);
let purges=0;
const runCleanup=Function('walletReady','ready','locked','address','mnemonic','sessionStore','wcReady','disconnectAll','refreshSessions',providerSource.slice(cleanupBegin,cleanupEnd));
const checkCleanup=(ready,locked,addr,hasPassword,box)=>runCleanup(true,ready,locked,addr,null,
  {hasPassword:()=>hasPassword,getBox:()=>box},()=>true,async()=>{purges++},()=>{});
checkCleanup(true,true,null,true,{});
checkCleanup(true,false,null,true,{});
checkCleanup(true,false,null,false,{});
checkCleanup(false,false,null,false,null);
checkCleanup(true,false,owner,false,null);
assert.equal(purges,0);
checkCleanup(true,false,null,false,null);
assert.equal(purges,1);
console.log('PASS WalletKit preservation on lock, boot and account changes, cleanup after wallet removal');

await flush();
ctx.navigator.userActivation.isActive=true;
const manual=rpc('eth_requestAccounts');
const seq=sent.split(':')[1];
window.ArxonAccount.onmessage({data:seq+':'+JSON.stringify({address:owner,grant:'new'})});
await manual;
const beforeMinimize=sent;
for(let i=0;i<3;i++){
  document.hidden=true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal((await rpc('eth_accounts')).length,0);
  await assert.rejects(rpc('personal_sign'),{code:4100});
  document.hidden=false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal((await rpc('eth_accounts'))[0],owner);
  assert.equal(sent,beforeMinimize);
}
const minimize=native.slice(native.indexOf('private void minimizeTabs()'),native.indexOf('void resumeTabs()'));
assert.doesNotMatch(minimize,/revokePortal/);
assert.match(minimize,/portalFinish/);
assert.match(native,/selectTab\(web\)/);
const selection=native.slice(native.indexOf('private void selectTab('),native.indexOf('private void destroyTab('));
assert.doesNotMatch(selection,/revokePortal|grantedPage\s*=[^=]/);
assert.match(selection,/portalFinish\(portalId, "cancel"\)/);
assert.match(selection,/validationGeneration\+\+/);
assert.match(selection,/if \(sameDocument\) validateReturn\(tab\);\s*else if \(portalVisible/);
assert.match(native,/destroyTab\(WebView tab\) \{\s*if \(tab == grantedPage\) revokePortal/);
assert.match(native,/if \(view == grantedPage\) revokePortal/);
const ownsGrant=Function('tab','grantedPage','grant','return '+selection.match(/boolean sameDocument = ([^;]+);/)[1]);
const portalTab={},playTab={},otherPortal={};
for(const tab of [portalTab,playTab,otherPortal,playTab,portalTab]){
  assert.equal(ownsGrant(tab,portalTab,'approval'),tab===portalTab);
}
assert.equal(ownsGrant(portalTab,portalTab,null),false);
console.log('PASS tab selection preserves only the original Portal document and rechecks its account');
assert.match(native,/grantedAddress.equalsIgnoreCase/);
console.log('PASS three minimize cycles, hidden request refusal and same document return checks');
window.dispatchEvent(new Event('arxon-account-changed'));
assert.equal(JSON.parse(sent).method,'release');
assert.equal((await rpc('eth_accounts')).length,0);
const obsolete=Function(stripTypeScriptTypes(providerSource.slice(providerSource.indexOf('function obsoletePortal'),providerSource.indexOf('export function WcProvider')))+';return obsoletePortal')();
const accounts=['eip155:7171:'+owner];
assert.equal(obsolete('https://app.arxonchain.org',accounts,owner),false);
assert.equal(obsolete('https://app.arxonchain.org/',accounts,'0x'+'e'.repeat(40)),true);
assert.equal(obsolete('https://other.example',accounts,address),false);
console.log('PASS switch clears direct grant and retires only stale Portal sessions');

const pairBody = providerSource.slice(providerSource.indexOf('  const pair = useCallback'),providerSource.indexOf('  // The native overlay'));
let fire, boot, scans=0, busy=false;
const scan=Function('useCallback','window','ready','wcReady','bindKit','projectId','pairWalletLink','setBusy','setError',
  stripTypeScriptTypes(pairBody)+';return pair')(fn=>fn,{setTimeout(fn,ms){assert.equal(ms,45000);fire=fn},clearTimeout(){}},
  false,()=>false,()=>new Promise(resolve=>{boot=resolve}),'fixture',async()=>{scans++},value=>{busy=value},()=>{});
const stalled=scan('wc:test');
fire();
await assert.rejects(stalled,/WC_PAIR_TIMEOUT/);
assert.equal(busy,false);
boot();
await Promise.resolve();
assert.equal(scans,0);
const fresh=scan('wc:fresh');
boot();
await fresh;
assert.equal(scans,1);
assert.equal(busy,false);
console.log('PASS slow WalletKit startup, timeout cleanup and fresh scan');
