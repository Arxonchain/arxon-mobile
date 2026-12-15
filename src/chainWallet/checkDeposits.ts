import { formatEther, type Hex } from 'viem';
import { DEFAULT_RPC, publicClient, fetchNoteLeaves } from './chain';
import { decryptNote, toHex } from './noteCipher';
import { loadNotes, saveNotes, saveLeaves, type StoredNote } from './notes';
import { currentPassword, readShieldedSk, sessionStore } from './session';
import { field, digest } from './vaultHash';
import { outputs } from './vaultOutputs';

const checked = new Set<string>();
// Twox128(NullifierRegistry) followed by Twox128(storage item).
const prefix = '0x54f07c022b388cd2d1fc2a50438d440d';
const spent = prefix+'85339c907952920c9c82b8f62ea3c236';
const count = prefix+'e8f870fe9db213273774c6fc5efc7355';
async function query(method:string,params:unknown[]) {
  const res=await fetch(DEFAULT_RPC+'/',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(45000)});
  const data=await res.json();
  if (!res.ok || data.error || data.result==null) throw Error();
  return data.result;
}

// Fetch the entire public registry. Never send individual wallet nullifiers to RPC.
async function registry() {
  const head=await query('chain_getBlockHash',[]);
  if (!/^0x[a-f0-9]{64}$/.test(head)) throw Error();
  const [keys,n]=await Promise.all([query('state_getKeysPaged',[spent,500,null,head]),query('state_getStorage',[count,head])]);
  if (!Array.isArray(keys)||!/^0x[a-f0-9]{16}$/.test(n)||keys.length<29 ||
      keys.length!==Number(BigInt('0x'+n.slice(2).match(/../g).reverse().join('')))) throw Error();
  const set=new Set(keys.map((k:string)=>{
    if (!k.startsWith(spent)||!/^0x[a-f0-9]{160}$/.test(k)) throw Error();
    return field(k.slice(-64));
  }));
  if (set.size!==keys.length) throw Error();
  return set;
}

export function inspectVault(sk:string,pk:string,leaves:Hex[],used:Set<bigint>,journal:StoredNote[]) {
  const secret=field(sk), owner=field(pk);
  if (!secret || digest(1n,secret)!==owner) throw Error();
  const nk=digest(2n,secret);
  const found:StoredNote[]=[];
  let spentMatches=0, existing=0;
  for (const [leafIndex,[cm,cv,cipher]] of outputs.entries()) {
    if (leaves[leafIndex]?.toLowerCase()!==cm) throw Error();
    const old=journal.find(n=>n.cm.toLowerCase()===cm);
    const plain=decryptNote(cipher,pk);
    if (!plain && (!old || field(old.pk)!==owner)) continue;
    const rho=plain ? toHex(plain.rho) : old!.rho;
    const amount=plain ? plain.amount : BigInt(old!.amountWei)/1000000000n;
    if (digest(3n,owner,amount,field(rho))!==field(cm) ||
        (plain && digest(9n,amount,field(toHex(plain.blinding)))!==field(cv))) throw Error();
    if (used.has(digest(4n,nk,field(cm))) || old?.spent) { spentMatches++; continue; }
    if (old) { existing++; continue; }
    if (amount>0n) found.push({cm,cv,pk:toHex(plain!.pk),rho,amountWei:(amount*1000000000n).toString(),leafIndex,spent:false});
  }
  return {found,spentMatches,existing};
}

export async function checkDeposits(mode:string,address:string,pk:string,rpc:string) {
  const pass=currentPassword(), index=sessionStore.accountIndex();
  if (!pass || checked.has(address) || mode!=='scan7171') return;
  checked.add(address);
  const active=()=>pass===currentPassword() && index===sessionStore.accountIndex();
  try {
    if (rpc.replace(/\/$/,'')!==DEFAULT_RPC || await publicClient(rpc).getChainId()!==7171) throw Error();
    const sk=await readShieldedSk();
    if (!sk || !active()) throw Error();
    const [leaves,used]=await Promise.all([fetchNoteLeaves(rpc),registry()]);
    if (!leaves || !active()) throw Error();
    const {found,spentMatches,existing}=inspectVault(sk,pk,leaves,used,await loadNotes());
    if (!active()) return;
    const summary='First '+outputs.length+' outputs checked. Already saved: '+existing+'. Spent or marked spent: '+spentMatches+'. ';
    if (!found.length) { window.alert(summary+'No additional verified notes for this key. Keep old backups.'); return; }
    const total=formatEther(found.reduce((v,n)=>v+BigInt(n.amountWei),0n));
    if (!window.confirm(summary+'Restore '+found.length+' missing notes worth '+total+' tARX locally? No transaction will be sent.')) return;
    const latest=await registry();
    if (latest.size!==used.size || [...used].some(v=>!latest.has(v)) || await readShieldedSk()!==sk || !active()) throw Error();
    const backup=sessionStore.getNotesBox();
    const backupName='arxon.vaultBeforeRecovery.7171.'+address.toLowerCase();
    if (backup && !localStorage.getItem(backupName)) localStorage.setItem(backupName,JSON.stringify(backup));
    await saveLeaves(leaves);
    if (!active()) return;
    await saveNotes(found);
    const saved=await loadNotes();
    if (!active() || !found.every(n=>saved.some(m=>m.cm===n.cm && !m.spent && m.amountWei===n.amountWei))) throw Error();
    window.alert('Verified '+total+' tARX in saved records. Check your shielded balance. No transfer was sent.');
  } catch {
    checked.delete(address);
    if (active()) window.alert('Vault check incomplete. Keep wallet data and backups. Do not repeat deposits.');
  }
}
