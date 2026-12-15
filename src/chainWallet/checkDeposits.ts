import { decodeFunctionData, formatEther, type Hex } from 'viem';
import { DEFAULT_RPC, PRECOMPILE, publicClient, fetchNoteLeaves } from './chain';
import { SUBMIT_ABI } from './submit801';
import { decryptNote, toHex } from './noteCipher';
import { loadNotes, saveNotes, saveLeaves, type StoredNote } from './notes';
import { currentPassword, sessionStore } from './session';
import { loadActivity } from './activity';

// Private recovery builds only. Only public, explicitly specified transaction hashes.
const checked = new Set<string>();
export async function checkDeposits(hashes: string, address: string, pk: string, rpc: string) {
  const pass = currentPassword();
  const index = sessionStore.accountIndex();
  if (!pass || rpc !== DEFAULT_RPC || checked.has(address)) return;
  const ids = [...new Set(hashes.trim().toLowerCase().split(','))];
  if (!ids.length || ids.length > 4 || ids.some(h => !/^0x[a-f0-9]{64}$/.test(h))) return;
  const active = () => pass === currentPassword() && index === sessionStore.accountIndex();
  checked.add(address);
  try {
    const client = publicClient(rpc);
    if (await client.getChainId() !== 7171) throw Error();
    const leaves = await fetchNoteLeaves(rpc);
    if (!leaves?.length) throw Error();
    const rows: StoredNote[] = [];
    let earliest = Number.MAX_SAFE_INTEGER;
    for (const id of ids) {
      const hash = id as Hex;
      const [tx, receipt] = await Promise.all([client.getTransaction({hash}), client.getTransactionReceipt({hash})]);
      if (!active()) return;
      if (tx.from.toLowerCase() !== address.toLowerCase()) {
        window.alert('Select the testnet account that made both deposits and reopen the wallet.');
        return;
      }
      if (receipt.status !== 'success' || receipt.transactionHash.toLowerCase() !== id ||
          tx.hash.toLowerCase() !== id || tx.to?.toLowerCase() !== PRECOMPILE.submit ||
          tx.blockHash !== receipt.blockHash) throw Error();
      const block = await client.getBlock({blockNumber: receipt.blockNumber});
      if (block.hash !== receipt.blockHash) throw Error();
      earliest = Math.min(earliest, Number(block.timestamp) * 1000);
      const data = decodeFunctionData({abi: SUBMIT_ABI, data: tx.input});
      if (data.functionName !== 'shield' || data.args[0].length !== 1) throw Error();
      const output = data.args[0][0];
      const leafIndex = leaves.findIndex(cm => cm.toLowerCase() === output.cm.toLowerCase());
      if (leafIndex < 0) throw Error();
      const plain = decryptNote(output.encryptedNote, pk);
      if (!plain) {
        if (active()) window.alert('The deposit could not be opened with this vault key. Keep this installation and all existing backups.');
        return;
      }
      if (plain.amount * 1000000000n !== tx.value || tx.value <= 0n) throw Error();
      rows.push({ cm: output.cm, cv: output.cv, pk: toHex(plain.pk), rho: toHex(plain.rho),
        amountWei: tx.value.toString(), leafIndex, spent: false });
    }
    const journal = await loadNotes();
    const history = await loadActivity();
    if (!active()) return;
    const missing = rows.filter(r => !journal.some(n => n.cm.toLowerCase() === r.cm.toLowerCase()));
    if (!missing.length) return;
    if (history.some(item => item.at >= earliest && ['private','unshield'].includes(item.kind))) {
      window.alert('Later vault activity found. Check spent status before restoring these notes.');
      return;
    }
    const total = formatEther(missing.reduce((v,n) => v + BigInt(n.amountWei), 0n));
    if (!window.confirm('Found ' + missing.length + ' missing shield records for ' + total +
      ' tARX. This does not verify spent status. Only restore if you have never spent or unshielded these deposits on any device. Restore local records?')) return;
    if (!active()) return;
    await saveNotes(missing);
    await saveLeaves(leaves);
    if (active()) window.alert('Missing records saved. No transfer was submitted. Check your shielded balance.');
  } catch {
    if (active()) window.alert('Recovery check incomplete. Keep your wallet data and backups. Do not resubmit the deposits.');
  }
}
