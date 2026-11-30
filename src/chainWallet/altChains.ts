import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha256';
import { sha512 } from '@noble/hashes/sha512';
import { ripemd160 } from '@noble/hashes/ripemd160';
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { mnemonicToAccount } from 'viem/accounts';

export type AltAddresses = {
  eth: string;
  btc: string | null;
  sol: string | null;
};

export type AltBalances = {
  btc: number;
  sol: number;
  usdt: number;
  usdc: number;
};

const seeds = new Map<string, Uint8Array>();
const addrMem = new Map<string, AltAddresses>();
const balMem = new Map<string, AltBalances>();

function cacheKey(eth: string, index: number) {
  return `${eth.toLowerCase()}.${index}`;
}

function readJson<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota / private mode */
  }
}

function asAltAddresses(row: AltAddresses | null | undefined, eth: string): AltAddresses | null {
  if (!row || typeof row !== 'object') return null;
  const btc = typeof row.btc === 'string' && row.btc ? row.btc : null;
  const sol = typeof row.sol === 'string' && row.sol ? row.sol : null;
  if (!btc && !sol) return null;
  return { eth: typeof row.eth === 'string' && row.eth ? row.eth : eth, btc, sol };
}

function asAltBalances(row: AltBalances | null | undefined): AltBalances | null {
  if (!row || typeof row !== 'object') return null;
  const btc = Number(row.btc);
  const sol = Number(row.sol);
  const usdt = Number(row.usdt);
  const usdc = Number(row.usdc);
  if (![btc, sol, usdt, usdc].every((n) => Number.isFinite(n) && n >= 0)) return null;
  return { btc, sol, usdt, usdc };
}

export function readCachedAltAddresses(eth?: string | null, index = 0): AltAddresses | null {
  if (!eth) return null;
  const key = cacheKey(eth, index);
  const hit = asAltAddresses(addrMem.get(key), eth);
  if (hit) return hit;
  const stored = asAltAddresses(readJson<AltAddresses>(`arxon.altAddr.${key}`), eth);
  if (stored) addrMem.set(key, stored);
  return stored;
}

export function writeCachedAltAddresses(eth: string, index: number, addrs: AltAddresses) {
  const key = cacheKey(eth, index);
  addrMem.set(key, addrs);
  writeJson(`arxon.altAddr.${key}`, addrs);
}

export function readCachedAltBalances(eth?: string | null, index = 0): AltBalances | null {
  if (!eth) return null;
  const key = cacheKey(eth, index);
  const hit = asAltBalances(balMem.get(key));
  if (hit) return hit;
  const stored = asAltBalances(readJson<AltBalances>(`arxon.altBal.${key}`));
  if (stored) balMem.set(key, stored);
  return stored;
}

export function writeCachedAltBalances(eth: string, index: number, balances: AltBalances) {
  const key = cacheKey(eth, index);
  balMem.set(key, balances);
  writeJson(`arxon.altBal.${key}`, balances);
}

/** Receive address for a mainnet asset. Never fall back to ETH for BTC or SOL. */
export function mainnetReceiveAddress(
  asset: string,
  addrs: { eth?: string | null; btc?: string | null; sol?: string | null },
) {
  const s = asset.trim().toUpperCase();
  if (s === 'BTC') return addrs.btc || '';
  if (s === 'SOL') return addrs.sol || '';
  return addrs.eth || '';
}

export async function addressesFromMnemonic(mnemonic: string, addressIndex = 0): Promise<AltAddresses> {
  const eth = mnemonicToAccount(mnemonic.trim(), { addressIndex }).address;
  const [btc, sol] = await Promise.all([
    bitcoinAddress(mnemonic, addressIndex).catch(() => null),
    solanaAddress(mnemonic, addressIndex).catch(() => null),
  ]);
  const next = { eth, btc, sol };
  writeCachedAltAddresses(eth, addressIndex, next);
  return next;
}

function seedFromMnemonic(mnemonic: string) {
  const key = mnemonic.normalize('NFKD');
  const hit = seeds.get(key);
  if (hit) return hit;
  const seed = pbkdf2(sha512, key, 'mnemonic'.normalize('NFKD'), { c: 2048, dkLen: 64 });
  seeds.set(key, seed);
  return seed;
}

/** Same BIP84 key the Bitcoin receive address is derived from. */
export async function bitcoinSigner(mnemonic: string, index = 0) {
  const [{ HDKey }, { bech32 }] = await Promise.all([import('@scure/bip32'), import('@scure/base')]);
  const child = HDKey.fromMasterSeed(seedFromMnemonic(mnemonic)).derive(`m/84'/0'/0'/0/${index}`);
  if (!child.privateKey || !child.publicKey) throw new Error('No BTC key');
  const hash = ripemd160(sha256(child.publicKey));
  return {
    address: bech32.encode('bc', [0, ...bech32.toWords(hash)]),
    privateKey: child.privateKey,
    publicKey: child.publicKey,
  };
}

/** Same SLIP-0010 key the Solana receive address is derived from. */
export async function solanaSigner(mnemonic: string, index = 0) {
  const [{ ed25519 }, { base58 }] = await Promise.all([import('@noble/curves/ed25519.js'), import('@scure/base')]);
  const seed = seedFromMnemonic(mnemonic);
  const master = hmac(sha512, new TextEncoder().encode('ed25519 seed'), seed);
  let key = master.slice(0, 32);
  let chain = master.slice(32);
  const path = [44 + 0x80000000, 501 + 0x80000000, index + 0x80000000, 0x80000000];
  for (const step of path) {
    const data = new Uint8Array(37);
    data[0] = 0;
    data.set(key, 1);
    data[33] = (step >>> 24) & 0xff;
    data[34] = (step >>> 16) & 0xff;
    data[35] = (step >>> 8) & 0xff;
    data[36] = step & 0xff;
    const next = hmac(sha512, chain, data);
    key = next.slice(0, 32);
    chain = next.slice(32);
  }
  return { address: base58.encode(ed25519.getPublicKey(key)), secret: key };
}

async function bitcoinAddress(mnemonic: string, index: number) {
  return (await bitcoinSigner(mnemonic, index)).address;
}

async function solanaAddress(mnemonic: string, index: number) {
  return (await solanaSigner(mnemonic, index)).address;
}
