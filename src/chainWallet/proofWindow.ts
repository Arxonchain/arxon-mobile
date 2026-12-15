import { DEFAULT_RPC, publicClient } from './chain';

// Arxon testnet runtime MaxProofValidity = 128. Leave room for relay and block inclusion.
const RESERVE = 12;

export async function newExpiry(rpc: string) {
  const head = await publicClient(rpc).getBlockNumber({ cacheTime: 0 });
  const expiry = Number(head) + (rpc.replace(/\/$/, '') === DEFAULT_RPC ? 128 : 96);
  if (!Number.isSafeInteger(expiry) || expiry <= 0) throw Error('Invalid block height.');
  return expiry;
}

export async function checkExpiry(rpc: string, expiry: number) {
  const head = await publicClient(rpc).getBlockNumber({ cacheTime: 0 });
  const remaining = Number(expiry) - Number(head);
  if (!Number.isSafeInteger(remaining) || remaining > 128 || remaining < RESERVE) {
    console.info('[arxon-tx] ' + JSON.stringify({status:'proof_window_closed',remaining_blocks:remaining}));
    throw Error('Too little time remains on this proof. Submission stopped. Check history before retrying.');
  }
}
