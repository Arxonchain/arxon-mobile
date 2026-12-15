import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { newExpiry, checkExpiry } from './proofWindow';
import { submitRelayed } from './relay';
import { logTxClocks } from './clocks';

const head = vi.hoisted(() => vi.fn());
vi.mock('./chain', () => ({
  DEFAULT_RPC: 'https://rpc-test.arxonchain.org',
  publicClient: () => ({ getBlockNumber: head }),
}));
const rpc = 'https://rpc-test.arxonchain.org';
const hash = '0x' + 'ab'.repeat(32);
beforeEach(() => {
  head.mockReset();
  vi.spyOn(console,'info').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('testnet proof deadline', () => {
  it('covers the observed 97-block delay within the runtime limit', async () => {
    head.mockResolvedValueOnce(1043642n).mockResolvedValueOnce(1043739n);
    const expiry = await newExpiry(rpc);
    expect(expiry).toBe(1043770);
    await checkExpiry(rpc, expiry);
    expect(head).toHaveBeenCalledWith({cacheTime:0});
  });
  it('stops the original expired proof before a relay POST', async () => {
    const post = vi.fn();
    vi.stubGlobal('fetch',post);
    head.mockResolvedValue(1043739n);
    await expect(submitRelayed(rpc,'0xab',()=>checkExpiry(rpc,1043738))).rejects.toThrow('Submission stopped');
    expect(post).not.toHaveBeenCalled();
  });
  it('checks remaining lifetime on fallback attempts',async()=>{
    const post=vi.fn().mockResolvedValue({ok:false,status:503,json:async()=>({})});
    vi.stubGlobal('fetch',post);
    head.mockResolvedValueOnce(100n).mockResolvedValueOnce(101n);
    await expect(submitRelayed(rpc,'0xab',()=>checkExpiry(rpc,112))).rejects.toThrow('Submission stopped');
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('passes through a successful relay response once',async()=>{
    const post=vi.fn().mockResolvedValue({ok:true,json:async()=>({hash})});
    vi.stubGlobal('fetch',post);
    head.mockResolvedValue(100n);
    expect(await submitRelayed(rpc,'0xab',()=>checkExpiry(rpc,200))).toBe(hash);
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('prints one timing line for a reverted payment without the hash',()=>{
    logTxClocks('private pay',hash,{tapAt:1,proofStartAt:2,provedAt:7,sentAt:9,inBlockAt:15},'reverted');
    const line=vi.mocked(console.info).mock.calls[0][0];
    expect(line).not.toContain(hash);
    expect(JSON.parse(line.split('[arxon-tx] ')[1])).toMatchObject({status:'reverted',total_ms:14,prepare_ms:1,prove_ms:5,submit_ms:2,include_ms:6});
  });
});