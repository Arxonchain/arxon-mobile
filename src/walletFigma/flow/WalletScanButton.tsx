import { walletSheet as ui } from './AccountSheet';
import { font } from '@/walletFigma/tokens';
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

  useEffect(() => {
    if (pairing === 'Connecting to dapp') {
      // A slow SDK subscription is still active. Don't report a failed handshake.
      const slow = window.setTimeout(() => setPairing(current =>
        current === 'Connecting to dapp' ? 'Still connecting' : current
      ), 25000);
      return () => window.clearTimeout(slow);
    }
    if (pairing !== 'Waiting for request') return;
    const timeout = window.setTimeout(() => {
      setPairing('');
      setNotice('No request received yet. Keep the portal open and scan a new code. (WC_REQUEST)');
    }, 25000);
    return () => window.clearTimeout(timeout);
  }, [pairing]);

  async function scanWalletLink() {
    if (!live?.app || camera.current) return;
    const controller = new AbortController();
    camera.current = controller;
    setPairing('');
    setScanning(true);
    setNotice(null);
    let read = false;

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
      setPairing('Connecting to dapp');
      await live.pairWc(link);
      setPairing(v => v ? 'Waiting for request' : '');
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      setPairing('');
      setNotice(!read ? (message === 'permission' ? 'Allow camera access for Arxon Wallet.' : 'Camera could not start. Try again.')
        : message === 'WC_PAIR_TIMEOUT' ? 'Pairing timed out. A request may still arrive. Check the dapp name before approving or scan a fresh code. (WC_PAIR_TIMEOUT)'
        : message === 'WC_OFFLINE' ? 'Your phone is offline. Reconnect and scan again.'
        : /expired|already paired|already exists/i.test(message) ? 'This code expired or was used. Generate a new one.'
        : /not ready|not initialized|not started|WC_START/i.test(message) ? 'WalletConnect is not ready. Reopen the wallet and try again.'
        : /timeout|timed out|socket|relay|network/i.test(message) ? 'QR read. WalletConnect network error. Try another network.'
        : 'The wallet could not pair with this dapp. Scan a fresh code. (WC_PAIR)');
    } finally {

      camera.current = null;
      setScanning(false);
    }
  }

  if (!live?.app) return null;
  const dismiss = () => { setPairing(''); setNotice(null); };
  const message = pairing || notice;
  return <>
    {message && !live.wcKind && createPortal(
      <div style={{ position: 'fixed', inset: 0, zIndex: 2147483647, fontFamily: font.sans, color: '#fff' }}>
        <style>{`@keyframes arxonPairSpin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.arxonPairRing{animation:none!important}}`}</style>
        <button type="button" aria-label="Dismiss" onClick={dismiss} style={ui.dim} />
        <div role="dialog" aria-modal="true" aria-label="WalletConnect"
          style={{ ...ui.sheet, textAlign: 'center', maxHeight: '90dvh', boxSizing: 'border-box' }}>
          <div style={ui.handle} />
          <div style={{ margin: '22px auto 18px', width: 64, height: 64, borderRadius: '50%', background: '#1b293e', position: 'relative', display: 'grid', placeItems: 'center' }}>
            {pairing && <span className="arxonPairRing" style={{ position: 'absolute', inset: -4, borderRadius: '50%', border: '2px solid #2a3447', borderTopColor: '#accafe', animation: 'arxonPairSpin 1s linear infinite' }} />}
            {pairing ? <img src="/wallet-figma/send/scan.svg" alt="" width={28} height={28} />
              : <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#accafe" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4v.1"/></svg>}
          </div>
          <div aria-live="polite">
            <h2 style={ui.title}>{pairing || 'Couldn’t connect'}</h2>
            <p style={{ ...ui.copy, margin: '0 auto 10px', maxWidth: 300, fontSize: 14, color: '#b4bbc6' }}>
              {notice || (pairing === 'Still connecting'
                ? 'Pairing is taking longer than usual. Keep the portal open. You can hide this screen while you wait.'
                : pairing === 'Waiting for request' ? 'Keep the dapp open. You’ll review its request here.' : 'QR code scanned. WalletConnect is setting up your connection.')}
            </p>
          </div>
          <button type="button" style={ui.primary} onClick={pairing ? dismiss : () => void scanWalletLink()}>
            {pairing ? 'Hide' : 'Scan again'}
          </button>
          {!pairing && <button type="button" style={{ ...ui.primary, marginTop: 6, background: 'transparent', color: '#accafe' }} onClick={dismiss}>Close</button>}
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
