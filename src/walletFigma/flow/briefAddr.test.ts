import { describe, expect, it } from 'vitest';
import { briefAddr } from './briefAddr';

describe('briefAddr', () => {
  it('truncates Ethereum, Solana, and Bitcoin addresses', () => {
    expect(briefAddr('0x2e353892c954F5039Aa8aeC6075ece265132a2Ee')).toBe('0x2e35.......2a2Ee');
    expect(briefAddr('GZc3PjhMuHqhvKBTZJ6xrm5RPixk9ghMrcy6ZUnAbLPc')).toBe('GZc3…bLPc');
    expect(briefAddr('bc1qjkeqhphtd6d24vuq2s52z0ckavw55dw3cvt0vd')).toBe('bc1qjk…t0vd');
  });
});
