import { hashPassword, openSecret, sealSecret, verifyPassword, type PassRecord, type SecretBox } from './cryptoBox';
import { debugWalletLog, storageLeakFlags } from './debugWalletIngest';
import { loadNotes, saveNotes } from './notes';
import { storage } from './storage';
import { parseWalletSecret } from './walletEnvelope';

const LOCK_MINUTES = [5, 10, 20, 30];

export type HdAccount = { index: number; label: string };

export type AutoLock = 'Immediately' | '1 minute' | '5 minutes' | '15 minutes' | '1 hour';

export const AUTOLOCK_MS: Record<AutoLock, number> = {
  Immediately: 0,
  '1 minute': 60_000,
  '5 minutes': 5 * 60_000,
  '15 minutes': 15 * 60_000,
  '1 hour': 60 * 60_000,
};

function parse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const sessionStore = {
  getPass: () => parse<PassRecord | null>(localStorage.getItem('arxon.passHash'), null),
  setPass: (record: PassRecord) => localStorage.setItem('arxon.passHash', JSON.stringify(record)),
  clearPass: () => localStorage.removeItem('arxon.passHash'),

  getBox: () => parse<SecretBox | null>(localStorage.getItem('arxon.mnemonicBox'), null),
  setBox: (box: SecretBox) => localStorage.setItem('arxon.mnemonicBox', JSON.stringify(box)),
  clearBox: () => localStorage.removeItem('arxon.mnemonicBox'),

  getSkBox: () => parse<SecretBox | null>(localStorage.getItem('arxon.shieldedSkBox'), null),
  setSkBox: (box: SecretBox) => localStorage.setItem('arxon.shieldedSkBox', JSON.stringify(box)),
  clearSkBox: () => localStorage.removeItem('arxon.shieldedSkBox'),

  getNotesBox: () => parse<SecretBox | null>(localStorage.getItem('arxon.notesBox'), null),
  setNotesBox: (box: SecretBox) => localStorage.setItem('arxon.notesBox', JSON.stringify(box)),
  clearNotesBox: () => localStorage.removeItem('arxon.notesBox'),

  getBackup: () => parse<SecretBox | null>(localStorage.getItem('arxon.deviceBackup'), null),
  setBackup: (box: SecretBox) => localStorage.setItem('arxon.deviceBackup', JSON.stringify(box)),

  phraseVerified: () => localStorage.getItem('arxon.phraseVerified') === '1',
  setPhraseVerified: (on: boolean) => localStorage.setItem('arxon.phraseVerified', on ? '1' : '0'),

  setupPath: (): 'create' | 'import' | null => {
    const raw = localStorage.getItem('arxon.setupPath');
    return raw === 'create' || raw === 'import' ? raw : null;
  },
  setSetupPath: (value: 'create' | 'import' | null) => {
    if (!value) localStorage.removeItem('arxon.setupPath');
    else localStorage.setItem('arxon.setupPath', value);
  },

  importedOk: () => sessionStorage.getItem('arxon.importedOk') === '1',
  markImported: () => sessionStorage.setItem('arxon.importedOk', '1'),
  clearImported: () => sessionStorage.removeItem('arxon.importedOk'),

  biometrics: () => localStorage.getItem('arxon.biometrics') === '1',
  setBiometrics: (on: boolean) => localStorage.setItem('arxon.biometrics', on ? '1' : '0'),
  bioFinger: () => localStorage.getItem('arxon.bio.finger') === '1',
  setBioFinger: (on: boolean) => localStorage.setItem('arxon.bio.finger', on ? '1' : '0'),
  bioFace: () => localStorage.getItem('arxon.bio.face') === '1',
  setBioFace: (on: boolean) => localStorage.setItem('arxon.bio.face', on ? '1' : '0'),

  vaultLock: () => localStorage.getItem('arxon.vaultLock') !== '0',
  setVaultLock: (on: boolean) => localStorage.setItem('arxon.vaultLock', on ? '1' : '0'),

  autoLock: (): AutoLock => {
    const raw = localStorage.getItem('arxon.autoLock') as AutoLock | null;
    return raw && raw in AUTOLOCK_MS ? raw : '5 minutes';
  },
  setAutoLock: (value: AutoLock) => localStorage.setItem('arxon.autoLock', value),

  accounts: (): HdAccount[] => parse<HdAccount[]>(localStorage.getItem('arxon.hdAccounts'), [{ index: 0, label: 'Account 01' }]),
  setAccounts: (rows: HdAccount[]) => localStorage.setItem('arxon.hdAccounts', JSON.stringify(rows)),
  accountIndex: () => Number(localStorage.getItem('arxon.accountIndex') ?? '0') || 0,
  setAccountIndex: (index: number) => localStorage.setItem('arxon.accountIndex', String(index)),

  vaultFails: () => Number(localStorage.getItem('arxon.vaultFails') ?? '0') || 0,
  setVaultFails: (n: number) => localStorage.setItem('arxon.vaultFails', String(n)),
  vaultLockLevel: () => Number(localStorage.getItem('arxon.vaultLockLevel') ?? '0') || 0,
  setVaultLockLevel: (n: number) => localStorage.setItem('arxon.vaultLockLevel', String(n)),
  vaultLockedUntil: () => Number(localStorage.getItem('arxon.vaultLockedUntil') ?? '0') || 0,
  setVaultLockedUntil: (ms: number) => localStorage.setItem('arxon.vaultLockedUntil', String(ms)),

  hasPassword: () => !!localStorage.getItem('arxon.passHash'),

  testnetAdded: () => localStorage.getItem('arxon.testnetAdded') === '1',
  setTestnetAdded: (on: boolean) => localStorage.setItem('arxon.testnetAdded', on ? '1' : '0'),
};

let sessionPassword: string | null = null;
let lastActive = Date.now();

export function rememberPassword(password: string | null) {
  sessionPassword = password;
  lastActive = Date.now();
  // #region agent log
  debugWalletLog('A', 'session.ts:rememberPassword', 'session password memory', {
    hasSessionPassword: !!sessionPassword,
    cleared: password == null,
  });
  // #endregion
}

export function currentPassword() {
  return sessionPassword;
}

export function touchSession() {
  lastActive = Date.now();
}

export function autoLockDue() {
  if (!sessionPassword && !sessionStore.hasPassword()) return false;
  const ms = AUTOLOCK_MS[sessionStore.autoLock()];
  if (ms === 0) return document.visibilityState === 'hidden';
  return Date.now() - lastActive >= ms;
}

export async function walletBackupPlain(mnemonic: string) {
  const sk = await readShieldedSk();
  const notes = await loadNotes();
  return JSON.stringify({
    v: 2,
    mnemonic,
    accounts: sessionStore.accounts(),
    ...(sk ? { sk } : {}),
    ...(notes.length ? { notes } : {}),
  });
}

export async function sealWalletEnvelope(password: string, mnemonic: string) {
  sessionStore.setBox(await sealSecret(password, await walletBackupPlain(mnemonic)));
}

// During first setup React holds the secret until the user chooses a password.
// A pre-existing wallet (including unreadable records) must never be overwritten.
export function assertNewWalletStorage(secret: string) {
  const old = localStorage.getItem('arxon.mnemonic');
  if (!secret || currentPassword() || localStorage.getItem('arxon.passHash') !== null ||
      localStorage.getItem('arxon.mnemonicBox') !== null ||
      localStorage.getItem('arxon.shieldedSkBox') !== null ||
      localStorage.getItem('arxon.notesBox') !== null ||
      (old !== null && old !== secret) ||
      (old === null && (localStorage.getItem('arxon.shieldedSk') !== null ||
        (localStorage.getItem('arxon.notes') || '[]') !== '[]'))) {
    throw Error('Existing wallet data detected. Keep this installation and unlock the original wallet.');
  }
}

export async function finishNewWallet(password: string, secret: string) {
  if (password.length < 8 || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    throw Error('Invalid setup password.');
  }
  assertNewWalletStorage(secret);
  const envelope = await walletBackupPlain(secret);
  const record = await hashPassword(password);
  const box = await sealSecret(password, envelope);
  if (await openSecret(password, box) !== envelope) throw Error('Wallet verification failed.');
  // Recheck after asynchronous encryption, then write synchronously.
  assertNewWalletStorage(secret);
  sessionStore.setBox(box);
  try {
    sessionStore.setPass(record);
  } catch (error) {
    sessionStore.clearBox();
    throw error;
  }
  rememberPassword(password);
  await storage.clearMnemonic();
}

const rotationKey = 'arxon.pendingPasswordChange';
const rotationFields = ['arxon.mnemonicBox', 'arxon.shieldedSkBox', 'arxon.notesBox', 'arxon.passHash'];
let changingPassword = false;

// Keep only the original encrypted records until the synchronous commit finishes.
function undoInterruptedChange() {
  const raw = localStorage.getItem(rotationKey);
  if (raw === null) return;
  const old = JSON.parse(raw);
  if (!Array.isArray(old) || old.length !== rotationFields.length ||
      old.some(v => v !== null && typeof v !== 'string') || !old[0] || !old[3])
    throw Error('Incomplete password change. Keep wallet data intact.');
  rotationFields.forEach((key, i) => {
    if (old[i] !== null && localStorage.getItem(key) !== old[i]) localStorage.setItem(key, old[i]);
  });
  localStorage.removeItem(rotationKey);
}
if (typeof localStorage !== 'undefined') undoInterruptedChange();

export async function changeWalletPassword(password: string) {
  const previous = currentPassword();
  if (!previous || previous === password || password.length < 8 || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password))
    throw Error('Choose a different valid password.');
  await rotateRecords(previous, password, false);
}

// Legacy Lab A could update the verifier without rotating the encrypted wallet.
// Require the current verifier AND authenticated decryption with the previous password.
export async function repairPasswordChange(previous: string, password: string) {
  if (!previous || !password || previous === password || currentPassword() !== null)
    throw Error('Repair unavailable.');
  await rotateRecords(previous, password, true);
}

async function rotateRecords(previous: string, password: string, repair: boolean) {
  if (changingPassword || localStorage.getItem(rotationKey) !== null) throw Error('Password change pending.');
  changingPassword = true;
  try {
    const old = rotationFields.map(key => localStorage.getItem(key));
    if (!old[0] || !old[3] || !(await checkUnlockPassword(repair ? password : previous))) throw Error('Unlock first.');
    const replacements = new Map<string,string>();
    for (const [i, key] of rotationFields.slice(0, 3).entries()) {
      const raw = old[i];
      if (raw === null) continue;
      const plain = await openSecret(previous, JSON.parse(raw));
      if (i === 0) parseWalletSecret(plain);
      if (repair && i === 2 && !Array.isArray(JSON.parse(plain))) throw Error('Invalid notes.');
      const box = await sealSecret(password, plain);
      if (await openSecret(password, box) !== plain) throw Error('Verification failed.');
      replacements.set(key, JSON.stringify(box));
    }
    if (!repair) {
      const record = await hashPassword(password);
      if (!(await verifyPassword(password, record))) throw Error('Verification failed.');
      replacements.set('arxon.passHash', JSON.stringify(record));
    }
    if (currentPassword() !== (repair ? null : previous) || rotationFields.some((key,i) => localStorage.getItem(key) !== old[i]))
      throw Error('Wallet changed. Retry after unlocking.');
    localStorage.setItem(rotationKey, JSON.stringify(old));
    try {
      replacements.forEach((value,key) => localStorage.setItem(key,value));
      localStorage.removeItem(rotationKey);
    } catch (error) {
      undoInterruptedChange();
      throw error;
    }
    if (repair) return; // Remain locked until normal password unlock.
    rememberPassword(password);
    if (sessionStore.biometrics()) {
      try {
        const {saveBiometricSecret} = await import('./biometrics');
        await saveBiometricSecret(password);
      } catch {
        sessionStore.setBiometrics(false);
      }
    }
  } finally {
    changingPassword = false;
  }
}

export async function setUnlockPassword(password: string) {
  if (localStorage.getItem('arxon.passHash') !== null || localStorage.getItem('arxon.mnemonicBox') !== null)
    throw Error('Unlock the existing wallet to change its password.');
  sessionStore.setPass(await hashPassword(password));
  rememberPassword(password);
  const mnemonic = await storage.getMnemonic();
  if (mnemonic) {
    await sealWalletEnvelope(password, mnemonic);
    await storage.clearMnemonic();
  }
  if (sessionStore.biometrics()) {
    try {
      const { saveBiometricSecret } = await import('./biometrics');
      await saveBiometricSecret(password);
    } catch {
      /* keystore save is best-effort */
    }
  }
  // #region agent log
  debugWalletLog('B', 'session.ts:setUnlockPassword', 'password set storage flags', {
    ...storageLeakFlags(),
    hasSessionPassword: !!currentPassword(),
  }, 'fresh-apk');
  // #endregion
}

export async function checkUnlockPassword(password: string) {
  const record = sessionStore.getPass();
  if (!record) return false;
  return verifyPassword(password, record);
}

export async function sealMnemonic(password: string, mnemonic: string) {
  await sealWalletEnvelope(password, mnemonic);
}

/** Encrypt with the session password when set. Never keep plaintext next to an encrypted box. */
export async function persistWalletSecret(plain: string) {
  const pass = currentPassword();
  if (pass) {
    await sealWalletEnvelope(pass, plain);
    await storage.clearMnemonic();
    // #region agent log
    debugWalletLog('B', 'session.ts:persistWalletSecret', 'secret persisted encrypted', {
      encrypted: true,
      ...storageLeakFlags(),
    });
    // #endregion
    return;
  }
  if (sessionStore.hasPassword() || localStorage.getItem('arxon.mnemonicBox') !== null)
    throw Error('Unlock the wallet before saving a secret.');
  await storage.setMnemonic(plain);
  // #region agent log
  debugWalletLog('B', 'session.ts:persistWalletSecret', 'secret persisted plaintext', {
    encrypted: false,
    ...storageLeakFlags(),
  });
  // #endregion
}

export async function persistShieldedSk(sk: string) {
  const pass = currentPassword();
  if (pass) {
    sessionStore.setSkBox(await sealSecret(pass, sk));
    await storage.clearShieldedSk();
    // #region agent log
    debugWalletLog('B', 'session.ts:persistShieldedSk', 'shielded sk persisted', { encrypted: true, ...storageLeakFlags() });
    // #endregion
    return;
  }
  if (sessionStore.hasPassword() || localStorage.getItem('arxon.shieldedSkBox') !== null)
    throw Error('Unlock the vault before saving a key.');
  await storage.setShieldedSk(sk);
  // #region agent log
  debugWalletLog('B', 'session.ts:persistShieldedSk', 'shielded sk persisted', { encrypted: false, ...storageLeakFlags() });
  // #endregion
}

export async function readShieldedSk(): Promise<string | null> {
  const pass = currentPassword();
  const box = sessionStore.getSkBox();
  if (!box && localStorage.getItem('arxon.shieldedSkBox') !== null) throw Error('Unreadable vault key. Existing data preserved.');
  if (box) {
    if (!pass) throw Error('Unlock the vault first.');
    return openSecret(pass, box);
  }
  return storage.getShieldedSk();
}

export async function migratePlainSecrets(password: string, mnemonic?: string | null) {
  const plain = mnemonic ?? (await storage.getMnemonic());
  if (plain) {
    await sealMnemonic(password, plain);
    await storage.clearMnemonic();
  }
  const sk = await storage.getShieldedSk();
  if (sk && localStorage.getItem('arxon.shieldedSkBox') === null) {
    sessionStore.setSkBox(await sealSecret(password, sk));
    await storage.clearShieldedSk();
  }
  const plainNotes = await storage.getNotes();
  if (plainNotes) {
    await saveNotes(await loadNotes());
  }
  // #region agent log
  debugWalletLog('C', 'session.ts:migratePlainSecrets', 'notes at rest after migrate', {
    ...storageLeakFlags(),
    migratedPlainNotes: !!plainNotes,
  }, 'post-fix');
  // #endregion
}

export async function dropPlainSecretsIfEncrypted() {
  if (sessionStore.getBox()) await storage.clearMnemonic();
  if (sessionStore.getSkBox()) await storage.clearShieldedSk();
  // saveNotes clears legacy records only after a verified encrypted merge.
}

export async function unlockWithPassword(password: string): Promise<string | null> {
  if (!(await checkUnlockPassword(password))) return null;
  const box = sessionStore.getBox();
  const previous = currentPassword();
  if (box) {
    try {
      const opened = parseWalletSecret(await openSecret(password, box));
      if (!opened.mnemonic || opened.mnemonic.startsWith('{')) return null;
      rememberPassword(password);
      if (opened.sk && localStorage.getItem('arxon.shieldedSkBox') === null && !(await storage.getShieldedSk())) await persistShieldedSk(opened.sk);
      // The envelope may predate a deposit or spend. Prefer the live journal.
      if (opened.notes?.length && localStorage.getItem('arxon.notesBox') === null && !(await storage.getNotes())) {
        await saveNotes(opened.notes);
      }
      if (opened.accounts && localStorage.getItem('arxon.hdAccounts') === null) {
        sessionStore.setAccounts(opened.accounts);
      }
      return opened.mnemonic;
    } catch {
      if (currentPassword() === password) rememberPassword(previous);
      return null;
    }
  }
  // Only a genuinely absent encrypted record may use legacy storage.
  if (localStorage.getItem('arxon.mnemonicBox') !== null) return null;
  const legacy = await storage.getMnemonic();
  if (!legacy?.trim()) return null;
  rememberPassword(password);
  return legacy;
}

export async function saveDeviceBackup(password: string, mnemonic: string) {
  const box = await sealSecret(password, await walletBackupPlain(mnemonic));
  sessionStore.setBackup(box);
  try {
    const blob = new Blob([JSON.stringify({ v: 1, kind: 'arxon-wallet-backup', box })], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arxon-wallet-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    /* download is optional; the device copy is the real backup */
  }
  return box;
}

export function registerVaultFail() {
  const next = sessionStore.vaultFails() + 1;
  sessionStore.setVaultFails(next);
  if (next >= 5) {
    const level = Math.min(sessionStore.vaultLockLevel(), 3);
    sessionStore.setVaultLockedUntil(Date.now() + LOCK_MINUTES[level] * 60_000);
    sessionStore.setVaultLockLevel(Math.min(level + 1, 3));
    sessionStore.setVaultFails(0);
    return { locked: true as const, until: sessionStore.vaultLockedUntil() };
  }
  return { locked: false as const, fails: next };
}

export function clearVaultFails() {
  sessionStore.setVaultFails(0);
}

export function vaultLockRemaining() {
  return Math.max(0, sessionStore.vaultLockedUntil() - Date.now());
}

export function addHdAccount(label?: string): HdAccount {
  const rows = sessionStore.accounts();
  const index = rows.reduce((max, row) => Math.max(max, row.index), -1) + 1;
  const next: HdAccount = { index, label: label?.trim() || `Account ${String(index + 1).padStart(2, '0')}` };
  sessionStore.setAccounts([...rows, next]);
  sessionStore.setAccountIndex(index);
  return next;
}
