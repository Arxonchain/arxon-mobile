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
const wc = {dataset:{},style:{},closest:()=>scope,onclick:()=>runs++};
const scope = {
  textContent:'Connecting to the WalletConnect relay is taking longer than expected',
  querySelectorAll:()=>[local,wc], querySelector:()=>retry,
  append:button=>{retry=button}
};
ctx.MutationObserver=class {constructor(fn){observe=fn} observe(){}};
document.getElementById=id=>id==='wc'?wc:null;
document.createElement=()=>({dataset:{},style:{},remove(){retry=null}});
document.dispatchEvent(new Event('DOMContentLoaded'));
assert.equal(local.textContent,'Connect directly · View only');
assert.ok(retry);
wc.onclick();
assert.equal(runs,1);
scope.textContent='Connected';
observe();
assert.equal(retry,null);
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
window.ArxonAccount.onmessage({data:'3:'+JSON.stringify({address})});
assert.equal((await direct)[0],address);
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
