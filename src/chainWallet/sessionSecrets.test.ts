import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { shieldFeeLimit } from './chain';
import { persistShieldedSk, setUnlockPassword, unlockWithPassword, persistWalletSecret, rememberPassword, sessionStore } from './session';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
  };
}

describe('persistWalletSecret', () => {
  const previous = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true });
    rememberPassword(null);
  });

  afterEach(() => {
    rememberPassword(null);
    if (previous) Object.defineProperty(globalThis, 'localStorage', { value: previous, configurable: true });
  });

  it('protects old data when migrating, locking and reopening', async () => {
    localStorage.setItem('mining.fixture', 'preserve');
    await persistWalletSecret('legacy fixture');
    await setUnlockPassword('test password');
    rememberPassword(null);
    const encrypted = sessionStore.getBox();
    expect(encrypted).toBeTruthy();
    await expect(persistWalletSecret('replacement')).rejects.toThrow(/Unlock/);
    await expect(persistShieldedSk('replacement')).rejects.toThrow(/Unlock/);
    expect(localStorage.getItem('arxon.mnemonic')).toBeNull();
    expect(localStorage.getItem('arxon.shieldedSk')).toBeNull();
    expect(await unlockWithPassword('wrong')).toBeNull();
    expect(sessionStore.getBox()).toEqual(encrypted);
    expect(await unlockWithPassword('test password')).toBe('legacy fixture');
    expect(localStorage.getItem('mining.fixture')).toBe('preserve');
  });

  it('uses the shield gas ceiling without floating point arithmetic', () => {
    expect(shieldFeeLimit(123456789n)).toBe(987654312000000n);
    expect(() => shieldFeeLimit(0n)).toThrow();
  });

  it('keeps plaintext only when no wallet password is set', async () => {
    await persistWalletSecret('canyon river amber north silver garden orbit maple quiet harbor velvet stone');
    expect(localStorage.getItem('arxon.mnemonic')).toContain('canyon');
    expect(sessionStore.getBox()).toBeNull();
  });

  it('encrypts then deletes plaintext when a password is in session', async () => {
    rememberPassword('Arxon123!');
    await persistWalletSecret('canyon river amber north silver garden orbit maple quiet harbor velvet stone');
    expect(localStorage.getItem('arxon.mnemonic')).toBeNull();
    expect(sessionStore.getBox()).toBeTruthy();
  });
});
