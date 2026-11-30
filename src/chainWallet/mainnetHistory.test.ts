import { describe, expect, it } from 'vitest';
import { activityMatchesToken, btcDelta, solDelta } from './mainnetHistory';

describe('solDelta', () => {
  it('detects a SOL receive from pre/post balances', () => {
    const owner = 'GZc3PjhMuHqhvKBTZJ6xrm5RPixk9ghMrcy6ZUnAbLPc';
    const row = solDelta(owner, {
      meta: { preBalances: [1, 50_000_000, 1], postBalances: [1, 135_000_000, 1] },
      transaction: { message: { accountKeys: ['Sender111111111111111111111111111111111111', owner, '11111111111111111111111111111111'] } },
    });
    expect(row?.token).toBe('SOL');
    expect(row?.signed).toBe(85_000_000);
    expect(row?.amount).toBe('0.085');
  });
});

describe('btcDelta', () => {
  it('detects a BTC receive onto the wallet address', () => {
    const owner = 'bc1qjkeqhphtd6d24vuq2s52z0ckavw55dw3cvt0vd';
    const row = btcDelta(owner, {
      txid: 'abc',
      vin: [{ prevout: { scriptpubkey_address: 'bc1qother', value: 20_000 } }],
      vout: [{ scriptpubkey_address: owner, value: 15_000 }],
    });
    expect(row?.sats).toBe(15_000);
  });
});

describe('activityMatchesToken', () => {
  it('keeps SOL rows on the Solana token and ETH rows on Ethereum', () => {
    expect(activityMatchesToken('SOL', { token: 'SOL', network: 'solana' })).toBe(true);
    expect(activityMatchesToken('SOL', { token: 'USDT', network: 'solana' })).toBe(false);
    expect(activityMatchesToken('ETH', { token: 'ETH', network: 'ethereum' })).toBe(true);
    expect(activityMatchesToken('USDT', { token: 'USDT', network: 'solana' })).toBe(true);
    expect(activityMatchesToken('BTC', { token: 'BTC', network: 'bitcoin' })).toBe(true);
  });
});
