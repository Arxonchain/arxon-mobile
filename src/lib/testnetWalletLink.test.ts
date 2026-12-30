import { expect, it, vi } from 'vitest';
import { clearTestnetLink, readTestnetLink, writeTestnetLink } from './testnetWalletLink';

it('isolates mining links by account and ignores corrupt saved links', () => {
  const entries = new Map<string,string>();
  const dispatchEvent = vi.fn();
  vi.stubGlobal('window', { dispatchEvent, localStorage: {
    setItem: (k:string,v:string) => entries.set(k,v),
    getItem: (k:string) => entries.get(k),
    removeItem: (k:string) => entries.delete(k),
  } });
  try {
    const address = '0x' + 'AB'.repeat(20);
    writeTestnetLink('a', address);
    expect(readTestnetLink('a')?.address).toBe(address.toLowerCase());
    expect(readTestnetLink('b')).toBeNull();
    entries.set('arxon.testnetWalletLink.b', JSON.stringify({address:'0x123'}));
    expect(readTestnetLink('b')).toBeNull();
    clearTestnetLink('a');
    expect(readTestnetLink('a')).toBeNull();
    expect(dispatchEvent).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
