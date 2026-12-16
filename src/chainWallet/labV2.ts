import { hexToBytes, keccak256, type Hex } from 'viem';
import { scanNative } from './nativeProver';
import type { NotePlain } from './noteCipher';
import type { Output } from './liveOutputs';
import { field } from './vaultHash';

export const labV2 =
  typeof document !== 'undefined' &&
  (document.documentElement.hasAttribute('data-arxon-v2-lab') ||
    (typeof window !== 'undefined' && 'ArxonV2Proof' in window));
const wire = /^0x6172786f6e2d6e6f74652d763202[0-9a-f]{304}$/i;
const word = /^0x[0-9a-f]{64}$/i;

export function receivingAddress(pk: string, view: string) {
  if (!word.test(pk) || !word.test(view) || !field(pk) || /^0x0+$/i.test(view))
    throw Error('Invalid V2 keys');
  const pair = (pk.slice(2) + view.slice(2)).toLowerCase();
  const check = keccak256(('0x0200001c03' + pair) as Hex).slice(2, 18);
  return 'arx2t' + pair + check;
}

export function splitAddress(value: string) {
  const address = value.trim().toLowerCase();
  if (/^arx2t[0-9a-f]{144}$/.test(address)) {
    const recipient_pk = '0x' + address.slice(5, 69);
    const recipient_view = '0x' + address.slice(69, 133);
    if (receivingAddress(recipient_pk, recipient_view) === address) return { recipient_pk, recipient_view };
  }
  throw Error('Paste a complete V2 testnet shielded address.');
}

export function checkOutputs(method: string, result: unknown, body: unknown) {
  const rows = (result as { outputs: { encrypted_note: string }[] }).outputs;
  const input = body as { note?: { amount_wei: string }; amount_wei: string };
  const expected =
    method === 'shield'
      ? 1
      : Number(method === 'transfer') + Number(BigInt(input.note!.amount_wei) > BigInt(input.amount_wei));
  if (!Array.isArray(rows) || rows.length !== expected || rows.some((r) => !wire.test(r.encrypted_note)))
    throw Error('Unexpected V2 outputs. No payment sent.');
}

async function scan(sk: string, pk: string, rows: Output[]) {
  const result = await scanNative({ sk_hex: sk, rows: rows.map((row) => row.slice(0, 3)) });
  if (result.pk.toLowerCase() !== pk.toLowerCase() || !Array.isArray(result.matches))
    throw Error('V2 vault mismatch');
  return result;
}

export async function labAddress(sk: string, pk: string) {
  return receivingAddress(pk, (await scan(sk, pk, [])).view);
}

export async function openRows(sk: string, pk: string, outputs: Map<Hex, Output>, active: () => boolean) {
  const opened = new Map<Hex, NotePlain>();
  if (!labV2) return opened;
  const rows = Array.from(outputs.values()).filter((row) => wire.test(row[2]));
  for (let i = 0; i < rows.length; i += 32) {
    if (!active()) throw Error('Wallet changed');
    const batch = rows.slice(i, i + 32);
    const result = await scan(sk, pk, batch);
    for (const match of result.matches) {
      const row = batch[match.index];
      if (
        !Number.isInteger(match.index) ||
        !row ||
        opened.has(row[0]) ||
        !word.test(match.rho) ||
        !word.test(match.blinding)
      )
        throw Error('Invalid V2 scan');
      opened.set(row[0], {
        pk: hexToBytes(pk as Hex),
        amount: BigInt(match.amount),
        rho: hexToBytes(match.rho),
        blinding: hexToBytes(match.blinding),
      });
    }
  }
  return opened;
}
