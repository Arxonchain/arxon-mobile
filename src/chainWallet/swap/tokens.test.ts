import { describe, expect, it } from 'vitest';
import {
  amountFromBalance,
  destAddressFor,
  estimateReceive,
  fromBaseUnits,
  maxSpendable,
  quotedReceive,
  sameWalletAddress,
  swapToken,
  toBaseUnits,
} from './tokens';

describe('swap tokens', () => {
  it('never falls back to ETH for BTC or SOL destinations', () => {
    const addrs = {
      eth: '0x1111111111111111111111111111111111111111',
      sol: 'GZc3PjhMuHqhvKBTZJ6xrm5RPixk9ghMrcy6ZUnAbLPc',
      btc: 'bc1qjkeqhphtd6d24vuq2s52z0ckavw55dw3cvt0vd',
    };
    expect(destAddressFor(swapToken('btc')!, addrs)).toBe(addrs.btc);
    expect(destAddressFor(swapToken('sol')!, addrs)).toBe(addrs.sol);
    expect(destAddressFor(swapToken('eth')!, addrs)).toBe(addrs.eth);
    expect(destAddressFor(swapToken('usdt-sol')!, addrs)).toBe(addrs.sol);
    expect(destAddressFor(swapToken('usdt')!, addrs)).toBe(addrs.eth);
    expect(destAddressFor(swapToken('btc')!, { ...addrs, btc: null })).toBe('');
  });

  it('encodes base units without rounding up', () => {
    expect(toBaseUnits('0.05', 9)).toBe('50000000');
    expect(toBaseUnits('.05', 9)).toBe('50000000');
    expect(fromBaseUnits('50000000', 9)).toBe('0.05');
    expect(toBaseUnits('1.5', 6)).toBe('1500000');
  });

  it('matches EVM addresses case-insensitively and Solana exactly', () => {
    expect(sameWalletAddress('0x2e353892c954F5039Aa8aeC6075ece265132a2Ee', '0x2E353892C954F5039AA8AEC6075ECE265132A2EE')).toBe(true);
    expect(sameWalletAddress('GZc3PjhMuHqhvKBTZJ6xrm5RPixk9ghMrcy6ZUnAbLPc', 'gzc3pjhmuhqhvkbtzj6xrm5rpixk9ghmrcy6zunablpc')).toBe(false);
  });

  it('fills percent and max amounts from a live balance', () => {
    const sol = swapToken('sol')!;
    expect(amountFromBalance(0.135, 0.1, sol)).toBe('0.0135');
    expect(amountFromBalance(0.135, 0.25, sol)).toBe('0.03375');
    expect(Number(maxSpendable(0.135, sol))).toBeLessThan(0.135);
    expect(Number(maxSpendable(0.135, sol))).toBeGreaterThan(0.1);
    expect(maxSpendable(1, swapToken('usdt')!)).toBe('1');
  });

  it('fills You receive from a price estimate and from LI.FI base units', () => {
    expect(estimateReceive(0.135, 140, 3500)).toBeCloseTo(0.0054, 6);
    expect(quotedReceive('417247237677536', 18)).toBeCloseTo(0.000417247237677536, 12);
    expect(quotedReceive('0.0123', 18)).toBeCloseTo(0.0123, 6);
  });
});
