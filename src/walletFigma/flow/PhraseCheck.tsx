import { useEffect, useRef, useState } from 'react';
import { useChainWallet } from '@/chainWallet/ChainWalletContext';
import { DEFAULT_RPC } from '@/chainWallet/chain';
import { currentPassword, sessionStore } from '@/chainWallet/session';

export function PhraseCheck() {
  const { locked, mnemonic, shieldedPk, accountIndex, notes, rpcUrl } = useChainWallet();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    setMessage('');
    setBusy(false);
    return () => {
      generation.current++;
    };
  }, [locked, accountIndex, shieldedPk, mnemonic, rpcUrl]);
  if (locked || !mnemonic || !shieldedPk || rpcUrl.replace(/\/$/, '') !== DEFAULT_RPC) return null;
  const check = async () => {
    const id = ++generation.current,
      pass = currentPassword();
    const active = () =>
      generation.current === id &&
      !!pass &&
      currentPassword() === pass &&
      sessionStore.accountIndex() === accountIndex;
    if (!active()) {
      setMessage('Unlock the wallet first.');
      return;
    }
    setBusy(true);
    setMessage('Checking public testnet records. Keep the wallet open.');
    try {
      const { runRecoveryCheck } = await import('@/chainWallet/vaultRecoveryCheck');
      if (!active()) return;
      const result = await runRecoveryCheck(mnemonic, accountIndex, shieldedPk, notes, active);
      if (active()) setMessage(result);
    } catch {
      if (active())
        setMessage('Check incomplete. Refresh and retry when the network is stable. Keep your wallet data.');
    } finally {
      if (generation.current === id) setBusy(false);
    }
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <button
        type="button"
        disabled={busy}
        onClick={check}
        style={{
          background: '#192538',
          color: '#bed4ff',
          border: '1px solid #364864',
          borderRadius: 16,
          padding: 12,
          fontSize: 14,
        }}
      >
        {busy ? 'Checking recovery…' : 'Check phrase recovery'}
      </button>
      {message && (
        <div role="status" style={{ fontSize: 13, lineHeight: 1.5, color: '#c7d4ea' }}>
          {message}
        </div>
      )}
    </div>
  );
}
