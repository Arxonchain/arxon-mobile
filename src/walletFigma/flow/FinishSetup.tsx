import { LabStage } from './LabStage';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { biometricsCaps, enableBiometrics, type BioKind } from '@/chainWallet/biometrics';
import { currentPassword } from '@/chainWallet/session';
import { useAppHidesFigmaChrome } from './appChrome';
import { font } from '@/walletFigma/tokens';
import { useLiveFrame } from './liveFrame';
import { FingerprintMark } from './BioMark';

const art = (name: string) => `/wallet-figma/finish/${name}`;
type Go = (id: string, remember?: boolean) => void;

function EnableBiometrics({ go }: { go: Go }) {
  const live = useLiveFrame();
  const [kind, setKind] = useState<BioKind>('fingerprint');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!live?.app) return;
    let active = true;
    setKind('none');
    void biometricsCaps().then(caps => {
      if (active) setKind(caps.available ? caps.kind : 'none');
    }).catch(() => { if (active) setKind('none'); });
    return () => { active = false; };
  }, [live?.app]);
  const livePhone = !!live?.app;
  const title = kind === 'face' ? 'Try Face ID' : 'Try fingerprint';
  async function onEnable() {
    if (!livePhone) {
      go('ready-skip');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await enableBiometrics(currentPassword() || live?.sessionPassword || undefined);
      go('ready-skip');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not enable fingerprint or Face ID.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <h1 style={{ ...centerTitle, top: 315, width: 350, left: 20, fontSize: 30 }}>
        {kind === 'none' ? 'Password unlock' : kind === 'face' ? 'Unlock with Face ID?' : 'Unlock with a fingerprint?'}
      </h1>
      <p style={{ ...centerCopy, top: 378, width: 306, left: 42, fontSize: 16 }}>
        {kind === 'none' ? 'Use your wallet password to unlock Arxon on this device.' : 'Unlock Arxon faster. You can still use your wallet password.'}
      </p>
      {err && <p role="alert" style={{ ...centerCopy, top: 470, width: 320, left: 35, fontSize: 14, color: '#ff9797' }}>{err}</p>}
      <div style={{position:'absolute', bottom:44, width:'100%', display:'grid', justifyItems:'center'}}>
        {kind !== 'none' && <>
          <span style={{fontWeight:600, marginBottom:7}}>{busy ? 'Waiting…' : title}</span>
          <button type="button" aria-label={title} disabled={busy} onClick={() => void onEnable()}
            style={{ ...plain, display:'grid', placeItems:'center', width:96, height:96, opacity:busy ? .55 : 1, transition:'opacity .2s', filter:'drop-shadow(0 0 10px #428dff55)' }}>
            {kind === 'fingerprint' ? <FingerprintMark size={90}/> : <img src={art('face.svg')} alt="" width={80} height={80}/>}
          </button>
        </>}
        <button type="button" disabled={busy} onClick={() => go('ready-skip')} style={{...plain, minHeight:48}}>
          {kind === 'none' ? 'Use password' : 'Not now'}
        </button>
      </div>
    </Screen>
  );
}

export function FinishScreens({ id, go }: { id: string; go: Go }) {
  if (id === 'face') {
    return <EnableBiometrics go={go} />;
  }
  return (
    <Screen>
      <LabStage stage="R"/>
      <img src={art('ready-glow.svg')} alt="" width={433.333} height={433.333} style={{ position: 'absolute', left: -21.67, top: 13.33 }} />
      <img src={art('ready-orbit.svg')} alt="" width={220} height={220} style={{ position: 'absolute', left: 85, top: 120 }} />
      <img src={art('ready-orbit-inner.svg')} alt="" width={150} height={150} style={{ position: 'absolute', left: 120, top: 155 }} />
      <div style={{ position: 'absolute', left: 147, top: 182, width: 96, height: 96, borderRadius: 48, background: '#accafe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img src={art('ready-check.svg')} alt="" width={44} height={44} />
      </div>
      <h1 style={{ ...centerTitle, top: 372, width: 340, left: 25, fontSize: 30 }}>You’re all set!</h1>
      <p style={{ ...centerCopy, top: 420, width: 300, left: 45, fontSize: 16 }}>
        Your Arxon wallet is ready. Fund it to start using Arxon privately.
      </p>
      <button type="button" onClick={() => go('home')} style={{ ...plain, position:'absolute', left:110, top:655, width:170, height:54, borderRadius:30, color:'#07172f', background:'linear-gradient(105deg,#c7e4ff,#8db9ff)', fontWeight:700 }}>Open wallet</button>
    </Screen>
  );
}

function Screen({ children }: { children: ReactNode }) {
  const hide = useAppHidesFigmaChrome();
  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' }}>
      {hide ? null : (
      <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 44 }}>
        <span style={{ position: 'absolute', left: 21, top: 14, width: 54, textAlign: 'center', fontSize: 14, fontWeight: 600, letterSpacing: -0.28 }}>9:41</span>
        <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: 288.67, top: 17.33 }} />
      </div>
      )}
      {children}
      {hide ? null : (
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 8, display: 'flex', justifyContent: 'center', opacity: 0.25 }}>
        <div style={{ width: 134, height: 5, borderRadius: 100, background: '#fff' }} />
      </div>
      )}
    </div>
  );
}

const centerTitle: CSSProperties = { position: 'absolute', margin: 0, textAlign: 'center', fontWeight: 700, lineHeight: 'normal' };
const centerCopy: CSSProperties = { position: 'absolute', margin: 0, textAlign: 'center', color: '#8b9097', fontWeight: 400, lineHeight: 'normal' };
const plain: CSSProperties = { padding:0, border:0, background:'transparent', color:'#accafe', fontFamily:font.sans, fontSize:16, fontWeight:600, cursor:'pointer' };
