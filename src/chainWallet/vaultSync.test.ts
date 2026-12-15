import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Hex } from 'viem';
import { vaultSignal, currentTree, syncDue } from './vaultSync';
import { confirmedPaymentTimes, indexPaymentTimes } from './paymentTimes';
import { proveMs, includeMs } from './clocks';
import type { ActivityItem } from './activity';

const mocks = vi.hoisted(() => ({ read: vi.fn(), fetch: vi.fn() }));
vi.mock('./chain', () => ({
  DEFAULT_RPC: 'https://rpc-test.arxonchain.org',
  PRECOMPILE: { view: '0x800' },
  VIEW_ABI: [],
  publicClient: () => ({ readContract: mocks.read }),
  fetchNoteLeaves: mocks.fetch,
}));
const hex = (n: number) => ('0x' + n.toString(16).padStart(64, '0')) as Hex;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  indexPaymentTimes([]);
});
describe('sync scheduling and payment clocks', () => {
  it('polls both signals once regardless of response order', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [
        { id: 2, result: '0x2100000000000000' },
        { id: 1, result: hex(1) },
      ],
    }));
    vi.stubGlobal('fetch', fetcher);
    const signal = await vaultSignal();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(signal).toBe(hex(1) + '0x2100000000000000');
    expect(syncDue(signal, signal, 100, 20100)).toBe(false);
    expect(syncDue(signal, hex(1) + '0x2200000000000000', 100, 20100)).toBe(true);
    expect(syncDue(signal, signal, 100, 120100)).toBe(true);
  });
  it('rejects partial status responses', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => [{ id: 1, result: hex(1) }] }));
    expect(await vaultSignal()).toBeNull();
  });
  it('reuses only a verified root and protects the cache from mutation', async () => {
    mocks.read.mockResolvedValue(hex(10));
    mocks.fetch.mockResolvedValue([hex(11)]);
    const tree = await currentTree('rpc');
    tree.pop();
    expect(await currentTree('rpc')).toEqual([hex(11)]);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    mocks.read.mockResolvedValueOnce(hex(12)).mockResolvedValueOnce(hex(13));
    await expect(currentTree('rpc')).rejects.toThrow();
    mocks.read.mockResolvedValue(hex(13));
    mocks.fetch.mockResolvedValue([hex(15), hex(20)]);
    expect(await currentTree('rpc')).toHaveLength(2);
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
  });
  it('aligns private payment times without rewriting the original timing record', () => {
    const item: ActivityItem = {
      hash: hex(1),
      kind: 'private',
      network: 'arxon',
      to: '',
      amount: '0.1',
      maskBits: 0,
      at: 100,
      clocks: { tapAt: 100 },
    };
    indexPaymentTimes([[hex(2), hex(3), hex(4), { hash: hex(1), at: 500 }]]);
    expect(confirmedPaymentTimes([item])[0]).toMatchObject({ at: 500, clocks: { tapAt: 100 } });
    expect(item.at).toBe(100);
    expect(confirmedPaymentTimes([{ ...item, kind: 'transfer' }])[0].at).toBe(100);
  });
  it('separates preparation, proof, and inclusion', () => {
    const timings = { tapAt: 100, proofStartAt: 300, provedAt: 400, sentAt: 650, inBlockAt: 1400 };
    expect(proveMs(timings)).toBe(100);
    expect(includeMs(timings)).toBe(750);
  });
});
