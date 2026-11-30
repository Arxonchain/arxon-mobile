import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
  getAccount,
  getAssociatedTokenAddress,
} from '@solana/spl-token';
import { solanaSigner } from './altChains';

const SOLANA_RPCS = [
  'https://solana-rpc.publicnode.com',
  'https://api.mainnet-beta.solana.com',
  'https://1rpc.io/sol',
  'https://rpc.ankr.com/solana',
];

function abortAfter(ms: number) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return { signal: ctrl.signal, cancel: () => clearTimeout(t) };
}

export const SOL_USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
export const SOL_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

type RpcResult<T> = { result?: T; error?: { message?: string } };

export async function solanaRpc<T>(method: string, params: unknown[]): Promise<T> {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  const tryOne = async (rpc: string) => {
    const wait = abortAfter(4000);
    try {
      const res = await fetch(rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        signal: wait.signal,
      });
      if (!res.ok) throw new Error(`Solana RPC ${res.status}`);
      const json = (await res.json()) as RpcResult<T>;
      if (json.error?.message) throw new Error(json.error.message);
      if (json.result === undefined) throw new Error('Solana RPC empty');
      return json.result;
    } finally {
      wait.cancel();
    }
  };
  try {
    return await Promise.any(SOLANA_RPCS.map((rpc) => tryOne(rpc)));
  } catch (e) {
    const first = e instanceof AggregateError ? e.errors[0] : e;
    throw first instanceof Error ? first : new Error('Could not reach Solana.');
  }
}

function connection(rpc = SOLANA_RPCS[0]) {
  return new Connection(rpc, { commitment: 'confirmed', disableRetryOnRateLimit: true });
}

async function withSolana<T>(read: (conn: Connection) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const rpc of SOLANA_RPCS) {
    try {
      return await read(connection(rpc));
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error('Could not reach Solana.');
}

async function liveConnection() {
  let last: unknown;
  for (const rpc of SOLANA_RPCS) {
    const wait = abortAfter(8000);
    try {
      const res = await fetch(rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestBlockhash', params: [{ commitment: 'confirmed' }] }),
        signal: wait.signal,
      });
      if (!res.ok) throw new Error(`Solana RPC ${res.status}`);
      const json = (await res.json()) as RpcResult<unknown>;
      if (json.error?.message) throw new Error(json.error.message);
      return connection(rpc);
    } catch (e) {
      last = e;
    } finally {
      wait.cancel();
    }
  }
  throw last instanceof Error ? last : new Error('Could not reach Solana.');
}

function keypair(secret: Uint8Array) {
  return Keypair.fromSeed(secret);
}

export async function solanaBalance(address: string) {
  const owner = address.trim();
  const row = await solanaRpc<{ value: number }>('getBalance', [owner, { commitment: 'confirmed' }]);
  return Number(row.value) / 1e9;
}

type ParsedTokenAccount = {
  account?: { data?: { parsed?: { info?: { tokenAmount?: { uiAmount?: number | null } } } } };
};

export async function solanaTokenBalance(owner: string, mint: string) {
  const row = await solanaRpc<{ value?: ParsedTokenAccount[] }>('getTokenAccountsByOwner', [
    owner.trim(),
    { mint },
    { encoding: 'jsonParsed', commitment: 'confirmed' },
  ]);
  const amt = row.value?.[0]?.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
  return Number(amt || 0);
}

/** Fee in SOL. A new USDT or USDC receiver also needs the token-account rent. */
export async function quoteSolanaFee(from: string, to: string, kind: 'SOL' | 'USDT' | 'USDC') {
  const base = 5_000 / 1e9;
  if (kind === 'SOL' || !from || !to) return base;
  try {
    const mint = new PublicKey(kind === 'USDT' ? SOL_USDT : SOL_USDC);
    const toAta = await getAssociatedTokenAddress(mint, new PublicKey(to));
    const existing = await withSolana((conn) => conn.getAccountInfo(toAta));
    return existing ? base : base + 0.00203928;
  } catch {
    return base;
  }
}

/** Sign and broadcast native SOL from the wallet's Solana address. */
export async function sendSolana(mnemonic: string, index: number, to: string, amount: string) {
  const signer = await solanaSigner(mnemonic, index);
  const from = keypair(signer.secret);
  const lamports = toBaseUnits(amount, 9);
  if (lamports <= 0n) throw new Error('Enter an amount greater than zero.');
  const conn = await liveConnection();
  const balance = await conn.getBalance(from.publicKey, 'confirmed');
  if (BigInt(balance) < lamports + 5000n) {
    throw new Error('Not enough SOL to cover this amount and the network fee.');
  }
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: from.publicKey,
      toPubkey: new PublicKey(to.trim()),
      lamports,
    }),
  );
  return conn.sendTransaction(tx, [from]);
}

/** Sign and broadcast SPL USDT or USDC. Creates the receiver's token account when it is missing. */
export async function sendSolanaStable(mnemonic: string, index: number, symbol: 'USDT' | 'USDC', to: string, amount: string) {
  const signer = await solanaSigner(mnemonic, index);
  const from = keypair(signer.secret);
  const mint = new PublicKey(symbol === 'USDT' ? SOL_USDT : SOL_USDC);
  const owner = new PublicKey(to.trim());
  const fromAta = await getAssociatedTokenAddress(mint, from.publicKey);
  const toAta = await getAssociatedTokenAddress(mint, owner);
  const units = toBaseUnits(amount, 6);
  if (units <= 0n) throw new Error('Enter an amount greater than zero.');
  const conn = await liveConnection();
  const fromAccount = await getAccount(conn, fromAta).catch(() => null);
  if (!fromAccount || fromAccount.amount < units) throw new Error(`Not enough ${symbol} on Solana.`);
  const tx = new Transaction();
  const existing = await conn.getAccountInfo(toAta);
  const sol = await conn.getBalance(from.publicKey, 'confirmed');
  const feeReserve = existing ? 5000 : 2_100_000;
  if (sol < feeReserve) throw new Error('This Solana address needs a little SOL to pay the network fee.');
  if (!existing) {
    tx.add(createAssociatedTokenAccountInstruction(from.publicKey, toAta, owner, mint));
  }
  tx.add(createTransferInstruction(fromAta, toAta, from.publicKey, units));
  return conn.sendTransaction(tx, [from]);
}

function toBaseUnits(amount: string, decimals: number) {
  const cleaned = amount.trim().replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) throw new Error('Enter a valid amount.');
  const [whole, frac = ''] = cleaned.split('.');
  if (frac.length > decimals) throw new Error('Too many decimal places for this coin.');
  const scale = 10n ** BigInt(decimals);
  return BigInt(whole || '0') * scale + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals) || '0');
}
