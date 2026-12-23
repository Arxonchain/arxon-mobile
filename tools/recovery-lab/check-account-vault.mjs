import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source = file => readFileSync(new URL('../../src/chainWallet/'+file,import.meta.url),'utf8').replaceAll('\r','');
const ts = (body,deps={}) => Function(...Object.keys(deps),stripTypeScriptTypes('function testScope(){'+body.replace(/^export /gm,'')+'\n}')+';return testScope()')(...Object.values(deps));
const helpers = ts(source('accountVault.ts')+'\nreturn {vaultRows,chooseVaultKey,sameVaultKey}');
const {vaultRows,chooseVaultKey} = helpers;
const list = [0,1,2].map(index => ({index,label:'Account '+index}));
const derive = i => '0x'+String(i+1).repeat(64);
const pk = i => '0x'+String(i+4).repeat(64);
for(const saved of [null,derive(0),derive(1),derive(2)]) {
  for(const {index} of list) assert.equal(chooseVaultKey(index,list,saved,derive),derive(index));
}
assert.throws(()=>chooseVaultKey(0,list,'unknown',derive));
for(const invalid of [-1,3,0x100000000,1.5]) assert.throws(()=>chooseVaultKey(invalid,list,null,derive));
assert.throws(()=>chooseVaultKey(0,[list[0],list[0]],null,derive));
const ctx = source('ChainWalletContext.tsx');
const cut = (src,from,to) => {
  const i=src.indexOf(from), j=src.indexOf(to,i);
  assert.ok(i>=0 && j>i,from);
  return src.slice(i,j);
};
const notes=source('notes.ts');
const {mergeNotes,pickNote,shieldedTotal}=ts(cut(notes,'export function mergeNotes','export async function loadLeaves')+
  notes.slice(notes.indexOf('export function pickNote'))+'\nreturn {mergeNotes,pickNote,shieldedTotal}',{formatEther:String});
const journal=list.map(({index})=>({pk:pk(index),amountWei:String([80,12,5][index]),spent:false,
  cm:'cm'+index,rho:'r'+index,cv:'v'+index}));
assert.deepEqual(vaultRows(journal,null),[]);
assert.deepEqual(list.map(({index})=>shieldedTotal(vaultRows(journal,pk(index)))),[80n,12n,5n]);
assert.throws(()=>pickNote(vaultRows(journal,pk(1)),20n));
assert.equal(pickNote(vaultRows(journal,pk(0)),5n).cm,'cm0');
const spent=mergeNotes(journal,[{...journal[1],spent:true}]);
assert.deepEqual(mergeNotes(spent,journal).map(n=>n.spent),[false,true,false]);
assert.deepEqual(journal.map(n=>n.spent),[false,false,false]);
const keyCode=cut(ctx,'  const ensureKeys = useCallback','\n  useEffect(');
const guardCode=cut(ctx,'  const binding = boundVault.current','  const [notesError');
let selected=0, password='fixture', activePk=null, issue=null, receiver=null, saved=derive(0);
const keyRun={current:0},boundVault={current:null};
const env={...helpers,labV2:true,labAddress:async sk=>'receiver'+sk,useCallback:f=>f,
  keyRun,boundVault,locked:false,mnemonic:'fixture',currentPassword:()=>password,autoLockDue:()=>false,
  sessionStore:{accountIndex:()=>selected,accounts:()=>list},readShieldedSk:async()=>saved,
  deriveShieldedSkHex:(_,i)=>derive(i),proveKeys:async sk=>({sk_hex:sk,pk_hex:pk(selected)}),
  setLabKey:value=>receiver=value,setKeysError:value=>issue=value,setShieldedPk:value=>activePk=value};
const ensure=(extra={})=>ts(keyCode+'\nreturn ensureKeys()', {...env,accountIndex:selected,...extra});
const guard=()=>ts(guardCode+'\nreturn readBoundKey',{...env,accountIndex:selected,shieldedPk:activePk});
await ensure();
const old=guard();
assert.equal(old(),derive(0));
assert.equal(receiver.address,'receiver'+derive(0));
let unblock;
const wait=new Promise(resolve=>unblock=resolve);
const delayed=ensure({proveKeys:async sk=>{await wait;return {sk_hex:sk,pk_hex:pk(0)}}});
await Promise.resolve();
selected=1;
assert.throws(old);
await ensure();
unblock();
await delayed;
assert.equal(activePk,pk(1));
assert.equal(guard()(),derive(1));
selected=0;
await ensure();
assert.throws(old);
assert.equal(guard()(),derive(0));
assert.equal(saved,derive(0));
password=null;
assert.throws(guard());
password='fixture';
saved='unmatched';
await ensure();
assert.ok(issue && activePk===null && receiver===null && !boundVault.current);
assert.equal(saved,'unmatched');
const holdingCode=cut(source('tokenNotes.ts'),'export async function loadCachedVaultHoldings','export async function loadVaultHoldings');
const holdings=ts(holdingCode+'\nreturn loadCachedVaultHoldings',{vaultRows,loadNotes:async()=>journal,loadTokenNotes:async()=>spent,
  shieldedTotal,pushHolding:(rows,name,symbol,amount)=>rows.push(amount)});
const tokens=[{standard:'arx20',address:'token'}];
assert.deepEqual(await holdings(tokens,pk(1)),[12n,0n]);
assert.deepEqual(await holdings(tokens,pk(0)),[80n,80n]);
assert.deepEqual(await holdings(tokens,null),[]);
const envelope=ts(source('walletEnvelope.ts').replace(/^import type .*$/gm,'')+'\nreturn parseWalletSecret');
const multi=envelope(JSON.stringify({v:2,mnemonic:'fixture',notes:journal,accounts:list}));
assert.deepEqual(multi.accounts,list);
assert.deepEqual(multi.notes,journal);
assert.equal(envelope(JSON.stringify({v:2,mnemonic:'fixture',sk:saved+'fixture'})).accounts,undefined);
assert.throws(()=>envelope(JSON.stringify({v:2,mnemonic:'fixture',accounts:[list[0],list[0]]})));
const switchCode=cut(ctx,'  const setAccountIndex = useCallback','  const sessionEpoch');
const setters={};
for(const [,name] of switchCode.matchAll(/^    (set\w+)\(/gm)) setters[name]=value=>setters[name+'Value']=value;
const switching={...env,...setters,accountIndex:0,sessionStore:{...env.sessionStore,setAccountIndex:v=>selected=v},
  rpcGen:{current:1},historyGen:{current:1},syncOwner:{current:{}},boundVault:{current:{index:0}}};
await ts(switchCode+'\nreturn setAccountIndex(2)',switching);
assert.equal(selected,2);
assert.equal(switching.boundVault.current,null);
for(const name of ['setLabKey','setShieldedPk','setSnapshot','setHistory','setBalance'])
  assert.equal(setters[name+'Value'],null);
assert.deepEqual(setters.setNotesValue,[]);
console.log('PASS multi-account backup metadata, legacy envelope and account switch reset');
console.log('PASS three Vaults, legacy matching, note selection, spent state, token balances, stale completion and lock');
