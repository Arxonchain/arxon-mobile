import { Keypair } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import {
  addressesFromMnemonic,
  mainnetReceiveAddress,
  readCachedAltAddresses,
  readCachedAltBalances,
  solanaSigner,
  writeCachedAltBalances,
} from './altChains';

const PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

describe('mainnetReceiveAddress', () => {
  const addrs = {
    eth: '0x1111111111111111111111111111111111111111',
    btc: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
    sol: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk',
  };

  it('never falls back to ETH for SOL or BTC', () => {
    expect(mainnetReceiveAddress('SOL', addrs)).toBe(addrs.sol);
    expect(mainnetReceiveAddress('BTC', addrs)).toBe(addrs.btc);
    expect(mainnetReceiveAddress('SOL', { ...addrs, sol: null })).toBe('');
    expect(mainnetReceiveAddress('BTC', { ...addrs, btc: '' })).toBe('');
  });

  it('uses the Ethereum address for ETH and stables', () => {
    expect(mainnetReceiveAddress('ETH', addrs)).toBe(addrs.eth);
    expect(mainnetReceiveAddress('USDT', addrs)).toBe(addrs.eth);
    expect(mainnetReceiveAddress('USDC', addrs)).toBe(addrs.eth);
  });
});

describe('solanaSigner', () => {
  it('matches Keypair.fromSeed and is stable for account 0', async () => {
    const signer = await solanaSigner(PHRASE, 0);
    const keypair = Keypair.fromSeed(signer.secret);
    expect(keypair.publicKey.toBase58()).toBe(signer.address);
    const again = await addressesFromMnemonic(PHRASE, 0);
    expect(again.sol).toBe(signer.address);
  });
});

describe('alt address cache', () => {
  it('returns BTC and SOL together and remembers them for the next open', async () => {
    const first = await addressesFromMnemonic(PHRASE, 0);
    expect(first.btc).toMatch(/^bc1/);
    expect(first.sol).toBeTruthy();
    expect(readCachedAltAddresses(first.eth, 0)).toEqual(first);
    writeCachedAltBalances(first.eth, 0, { btc: 0, sol: 1.25, usdt: 0, usdc: 2 });
    expect(readCachedAltBalances(first.eth, 0)).toEqual({ btc: 0, sol: 1.25, usdt: 0, usdc: 2 });
  });
});
