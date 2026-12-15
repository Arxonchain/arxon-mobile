import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLiveFrame } from './liveFrame';

export function WalletScanButton({ home }: { home?: 'pill' | 'circle' }) {
  const live = useLiveFrame();
  const [notice, setNotice] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const camera = useRef<AbortController | null>(null);
  const [pairing, setPairing] = useState('');
  useEffect(() => () => camera.current?.abort(), []);
  useEffect(() => { if (live?.wcKind) { setPairing(''); setNotice(null); } }, [live?.wcKind]);

  async function scanWalletLink() {
    if (!live?.app || camera.current) return;
    const controller = new AbortController();
    camera.current = controller;
    setPairing('');
    setScanning(true);
    setNotice(null);
    let read = false;
    let timer = 0;
    try {
      const { scanConnection } = await import('./scanConnection');
      const link = await scanConnection(controller.signal);
      if (!link || controller.signal.aborted) return;
      if (!/^wc:[a-f0-9]{64}@2\?/i.test(link)) {
        setNotice('Scan a WalletConnect QR from a dapp.');
        return;
      }
      read = true;
      const expiry = Number(new URLSearchParams(link.split('?')[1]).get('expiryTimestamp'));
      if (expiry && expiry <= Date.now() / 1000) {
        setNotice('This code expired. Generate a new QR code.');
        return;
      }
      setPairing('QR read. Connecting to WalletConnect…');
      timer = window.setTimeout(() => setPairing(v => v ? 'Still waiting for WalletConnect. Check your network.' : ''), 15000);
      await live.pairWc(link);
      setPairing(v => v ? 'QR read. Waiting for the dapp request.' : '');
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      setPairing('');
      setNotice(!read ? (message === 'permission' ? 'Allow camera access for Arxon Wallet.' : 'Camera could not start. Try again.')
        : /expired|already paired|already exists/i.test(message) ? 'This code expired or was used. Generate a new one.'
        : /not ready|not initialized/i.test(message) ? 'WalletConnect is not ready. Reopen the wallet and try again.'
        : /timeout|timed out|socket|relay|network/i.test(message) ? 'QR read. WalletConnect network error. Try another network.'
        : 'QR read. Pairing failed. Generate a fresh WalletConnect code.');
    } finally {
      window.clearTimeout(timer);
      camera.current = null;
      setScanning(false);
    }
  }

  if (!live?.app) return null;
  const message = pairing || notice;
  return <>
    {message && !live.wcKind && createPortal(
      <div role="status" style={{ position: 'fixed', inset: 0, zIndex: 2147483647, display: 'grid', placeItems: 'center', background: '#000a' }}>
        <div style={{ background: '#10141c', color: 'white', borderRadius: 24, padding: 24, width: '85%', maxWidth: 360 }}>
          {message}
          <button type="button" style={{ display: 'block', marginTop: 20, color: '#abcaff' }}
            onClick={() => { setPairing(''); setNotice(null); }}>{pairing ? 'Hide' : 'Close'}</button>
        </div>
      </div>, document.body)}
    <button type="button" disabled={scanning} onClick={() => void scanWalletLink()}
      aria-label="Scan WalletConnect QR" title="Scan WalletConnect QR"
      style={home ? {
        display: 'grid', placeItems: 'center', width: 40, height: home === 'circle' ? 40 : 36,
        padding: 0, border: 'none', borderRadius: 20, cursor: 'pointer', flexShrink: 0,
        background: home === 'circle' ? '#1c2025' : 'transparent', opacity: scanning ? 0.55 : 1,
      } : {
        display: 'flex', alignItems: 'center', gap: 7, background: '#11151c', border: '1px solid #30353d',
        borderRadius: 22, padding: '10px 14px', fontSize: 13, color: '#c7deff',
      }}>
      <img src="/wallet-figma/send/scan.svg" width={home === 'circle' ? 20 : 17} height={home === 'circle' ? 20 : 17} alt="" />
      {!home && (scanning ? (pairing ? 'Connecting…' : 'Busy…') : 'Scan QR')}
    </button>
  </>;
}
