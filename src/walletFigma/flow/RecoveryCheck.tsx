import { useEffect, useRef, useState } from 'react';
import { useChainWallet } from '@/chainWallet/ChainWalletContext';
import { DEFAULT_RPC } from '@/chainWallet/chain';
import { currentPassword, sessionStore } from '@/chainWallet/session';
import { runRecoveryCheck } from '@/chainWallet/vaultRecoveryCheck';

export function RecoveryCheck() {
  const wallet = useChainWallet();
  const { mnemonic, accountIndex, shieldedPk, locked, rpcUrl, network } = wallet;
  const generation = useRef(0);
  const busy = useRef(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    setMessage('');
    setRunning(false);
    busy.current = false;
    return () => {
      generation.current++;
    };
  }, [mnemonic, accountIndex, shieldedPk, locked, rpcUrl, network]);
  if (locked || !mnemonic || !shieldedPk || network !== 'arxon' || rpcUrl.replace(/\/$/, '') !== DEFAULT_RPC)
    return null;

  async function check() {
    const pass = currentPassword();
    if (!mnemonic || !shieldedPk || busy.current) return;
    if (!pass) {
      setMessage('Unlock the wallet again to check recovery.');
      return;
    }
    const id = ++generation.current;
    const active = () =>
      id === generation.current && pass === currentPassword() && accountIndex === sessionStore.accountIndex();
    busy.current = true;
    setRunning(true);
    setMessage('');
    try {
      const result = await runRecoveryCheck(mnemonic, accountIndex, shieldedPk, wallet.notes, active);
      if (active()) setMessage(result);
    } catch {
      if (active()) setMessage('Could not complete the scan. Wait for sync to finish and try again.');
    } finally {
      if (id === generation.current) {
        busy.current = false;
        setRunning(false);
      }
    }
  }

  return (
    <section
      style={{
        background: '#101215',
        border: '1px solid #24282e',
        borderRadius: 20,
        padding: 16,
        marginBottom: 12,
      }}
    >
      <strong style={{ fontSize: 16 }}>Shielded recovery</strong>
      <p role="status" style={{ color: '#c1c8d2', fontSize: 13, lineHeight: 1.45, margin: '8px 0 12px' }}>
        {running
          ? 'Rebuilding unspent notes from testnet records…'
          : message ||
            'Check this account’s shielded tARX using the phrase already on this device. This sends no payment and changes no wallet data.'}
      </p>
      <button
        type="button"
        disabled={running}
        onClick={() => void check()}
        style={{
          background: '#accafe',
          color: '#101722',
          border: 0,
          borderRadius: 22,
          padding: '11px 18px',
          fontWeight: 600,
          opacity: running ? 0.65 : 1,
        }}
      >
        {running ? 'Checking…' : 'Check recovery'}
      </button>
    </section>
  );
}
