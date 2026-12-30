import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { font } from '@/walletFigma/tokens';
import { bioVerb, biometricsCaps, enableBiometrics } from '@/chainWallet/biometrics';
import { repairPasswordChange, sessionStore } from '@/chainWallet/session';
import { useLiveFrame } from './liveFrame';
import { useAppHidesFigmaChrome } from './appChrome';
import { FaceScanMark } from './BioMark';
import { frostWash } from './LiveScroll';

const art = (name: string) => `/wallet-figma/unlock/${name}`;
type Go = (id: string, remember?: boolean) => void;

export function UnlockScreens({
  id,
  go,
  back,
  password,
}: {
  id: string;
  go: Go;
  back?: () => void;
  password: string;
}) {
  if (id === 'unlock' || id === 'unlock-wrong') {
    return <Unlock wrong={id === 'unlock-wrong'} password={password} go={go} />;
  }
  if (id === 'dapp' || id === 'dapp-tx') {
    return <Request id={id} go={go} back={back} />;
  }
  return <Connected back={() => (back ? back() : go('account', false))} go={go} />;
}

function Unlock({ wrong, password, go }: { wrong: boolean; password: string; go: Go }) {
  const live = useLiveFrame();
  const [value, setValue] = useState(wrong ? 'incorrect' : '');
  const [show, setShow] = useState(false);
  const [finger, setFinger] = useState(false);
  const [face, setFace] = useState(!live?.app);
  const expected = password || 'Arxon123!';
  const [manualSignIn]=useState(()=>{try{return localStorage.getItem('arxon.wallet.manualSignIn')==='1'}catch{return true}});
  const [repair, setRepair] = useState(false);
  const [repaired, setRepaired] = useState(false);

  useEffect(() => {
    if (!live?.app) {
      setFinger(false);
      setFace(true);
      return;
    }
    let mounted = true;
    if(manualSignIn)return;
    void biometricsCaps().then((caps) => {
      if (!mounted) return;
      setFinger(caps.available && caps.fingerprint);
      setFace(caps.available && caps.face && !caps.fingerprint);
    });
    return () => { mounted = false; };
  }, [live?.app]);

  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const accepted = useRef(false);
  const autoBio = useRef(false);
  const leaving = useRef(false);

  // The async unlock can resolve before React commits the new wallet state.
  useEffect(() => {
    if (!live?.app || busy || !live.ready || live.locked || !live.sessionPassword || leaving.current) return;
    if (!live.address || live.startId !== 'home') {
      setIssue('Account unavailable. Keep app data intact. (U3)');
      return;
    }
    leaving.current = true;
    go('home', false);
  }, [live, go, busy]);

  async function attempt(bio: boolean, automatic = false) {
    if ((manualSignIn && bio) || !live?.app || active.current || accepted.current || leaving.current || !live.ready) return;
    active.current = true;
    setBusy(true);
    setIssue('');
    try {
      const enrolled = bio && sessionStore.biometrics();
      if (!enrolled && !value) {
        setIssue('Enter your password first.');
        return;
      }
      const ok = enrolled ? await live.unlockBiometric() : await live.unlock(value);
      if (!ok) {
        if (!automatic) setIssue(enrolled ? 'Use your password to unlock.' : 'Could not verify or open wallet. (U1)');
        return;
      }
      if (bio && !enrolled) {
        try { await enableBiometrics(value); } catch { /* optional */ }
      }
      if(manualSignIn && !bio){try{localStorage.removeItem('arxon.wallet.manualSignIn')}catch{}}
      accepted.current = true;
    } catch {
      setIssue('Wallet restore failed. Keep app data intact. (U2)');
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (manualSignIn || !live?.app || !live.ready || !live.locked || wrong || autoBio.current || !sessionStore.biometrics()) return;
    autoBio.current = true;
    void attempt(true, true);
  }, [live, wrong]);

  function unlock() {
    if (live?.app) void attempt(false);
    else if (value === expected) go('home-funded');
    else go('unlock-wrong', false);
  }

  function bioUnlock() {
    if (live?.app) void attempt(true);
    else go('home-funded');
  }

  if (repair) return <RepairChange close={(done) => {
    setRepair(false);
    setRepaired(done);
    setIssue('');
    setValue('');
  }} />;

  return (
    <Screen>
      <Mark />
      <h1 style={{ ...center, top: 262, width: 340, left: 25, fontSize: 30, fontWeight: 700, color: '#fff' }}>{manualSignIn?'Sign in to wallet':'Welcome back'}</h1>
      <p style={{ ...center, top: 308, width: 320, left: 35, fontSize: 15, color: '#8b9097' }}>{manualSignIn?'Enter your wallet password.':'Enter your password to unlock Arxon.'}</p>
      {repaired && !issue && <p style={{...center, top:341, width:390, color:'#accafe', fontSize:13}}>Repair complete. Enter your new password.</p>}
      {(!repaired && wrong || issue) && <p style={{ position: 'absolute', left: 25, top: 341, margin: 0, color: '#f55c5c', fontWeight: 500, fontSize: 13 }}>{issue || 'Incorrect password. Try again.'}</p>}
      <label style={{ position: 'absolute', left: 18, top: 372, width: 354, height: 56, boxSizing: 'border-box', background: '#1c2025', border: wrong ? '1px solid #f55c5c' : '1px solid #2a3447', borderRadius: 14, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 8 }}>
        <input
          type={show ? 'text' : 'password'}
          value={value}
          autoComplete="current-password" disabled={busy} onKeyDown={e => { if (e.key === 'Enter') unlock(); }}
          placeholder="Enter your password"
          onChange={(e) => setValue(e.target.value)}
          style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', color: '#fff', fontFamily: font.sans, fontSize: 15 }}
        />
        <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} style={iconBtn}>
          <img src="/wallet-figma/create/eye.svg" alt="" width={20} height={20} />
        </button>
      </label>
      <button type="button" disabled={busy || !!(live?.app && !live.ready)} onClick={unlock} style={{ ...unlockBtn, background: '#90b9ff', color: '#0c1018', top: 444, height: 54, borderRadius: 16 }}>{manualSignIn?(busy?'Signing in…':'Sign in'):(busy?'Unlocking…':'Unlock')}</button>
      {(finger || face) ? (
        <div style={{ position: 'absolute', left: 18, top: 510, width: 354, display: 'flex', gap: 10 }}>
          {finger ? (
            <button type="button" disabled={busy} onClick={bioUnlock} style={{ ...bioChip, flex: 1 }}>
              <img src={art('fingerprint.png')} alt="" width={20} height={20} style={{ display: 'block', objectFit: 'contain', filter: 'brightness(0) invert(1)' }} />
              {bioVerb('fingerprint')}
            </button>
          ) : null}
          {face ? (
            <button type="button" disabled={busy} onClick={bioUnlock} style={{ ...bioChip, flex: 1 }}>
              <FaceScanMark />
              Use Face ID
            </button>
          ) : null}
        </div>
      ) : null}
      <button type="button" disabled={busy} onClick={() => go('import')} style={{ position: 'absolute', left: 107, top: finger || face ? 580 : 512, width: 176, minHeight: 44, borderRadius:18, border:'none', background:'transparent', color: '#accafe', fontFamily: font.sans, fontWeight: 600, fontSize: 14, cursor: 'pointer', textAlign: 'center' }}>
        Forgot password?
      </button>

    </Screen>
  );
}

function RepairChange({close}: {close: (done: boolean) => void}) {
  const [old, setOld] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const field: CSSProperties = {width:'100%',height:52,boxSizing:'border-box',padding:14,background:'#191e28',color:'white',border:'1px solid #303947',borderRadius:14,fontSize:16};
  return <Screen>
    <div style={{padding:'86px 22px 0',display:'grid',gap:14}}>
      <h1 style={{fontSize:24,margin:0}}>Repair password change</h1>
      <div style={{fontSize:14,lineHeight:1.5,color:'#bcc7d9'}}>Lab A only. Both passwords are checked on this phone. If they match the interrupted change, your wallet will use the new password. Existing backups stay unchanged.</div>
      <input aria-label="Previous password" style={field} type="password" autoComplete="off" disabled={busy} placeholder="Previous password" value={old} onChange={e=>setOld(e.target.value)} />
      <input aria-label="New password already chosen" style={field} type="password" autoComplete="off" disabled={busy} placeholder="New password already chosen" value={next} onChange={e=>setNext(e.target.value)} />
      <button type="button" style={{...field,background:'#accafe',color:'#091320',fontWeight:600}} disabled={busy || !old || !next || old===next} onClick={async()=>{
        setBusy(true); setFailed(false);
        try {
          await repairPasswordChange(old,next);
          close(true);
        } catch {
          setFailed(true); setBusy(false); setOld(''); setNext('');
        }
      }}>{busy ? 'Checking wallet…' : 'Verify and repair'}</button>
      {failed && <div role="alert" style={{color:'#ff9393'}}>Repair could not finish. Keep the app and data intact. (R1)</div>}
      <button type="button" disabled={busy} style={{...field,background:'transparent'}} onClick={()=>close(false)}>Back to unlock</button>
    </div>
  </Screen>;
}

function Request({ id, go, back }: { id: string; go: Go; back?: () => void }) {
  const live = useLiveFrame();
  const pay = live?.app ? live.wcKind === 'request' : id === 'dapp-tx';
  const peer = live?.wcPeer;
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState('');
  const submitting = useRef(false);
  const [original] = useState(live?.wcReview?.key);
  const changed = !!live?.app && (!original || original !== live.wcReview?.key);
  const disabled = working || !!live?.wcReview?.busy;
  const decide = async (allow: boolean) => {
    if (submitting.current || disabled || (changed && allow)) return;
    if (!live?.app) {
      if (!allow && back) back();
      else go(allow && pay ? 'send-success' : 'home');
      return;
    }
    if (changed) { go('home', false); return; }
    submitting.current = true;
    setWorking(true);
    try {
      if (allow) await live.approveWc();
      else await live.rejectWc();
      go('home', false);
    } catch {
      setFailure('Could not finish the request. Check the Portal before trying again.');
    } finally {
      submitting.current = false;
      setWorking(false);
    }
  };
  const action: CSSProperties = {flex:1, minHeight:50, borderRadius:16, fontSize:15, fontWeight:650, border:0, fontFamily:font.sans};
  return (
    <Screen clock="ready">
      <section role="dialog" aria-modal="true" aria-labelledby="wc-title" className="arx-payment-sheet"
        style={{position:'absolute',bottom:0,width:'100%',maxHeight:'86%',boxSizing:'border-box',display:'flex',flexDirection:'column',borderRadius:'26px 26px 0 0',background:'#101216',border:'1px solid #2b313b',padding:'18px 18px calc(24px + env(safe-area-inset-bottom, 0px))'}}>
        <div style={{fontSize:13,color:'#accafe'}}>WalletConnect · Arxon Testnet</div>
        <h1 id="wc-title" style={{fontSize:23,fontWeight:700,margin:'8px 0 14px'}}>{pay ? 'Review request' : 'Connect wallet'}</h1>
        <div style={{overflowY:'auto',overflowWrap:'anywhere',fontSize:14,lineHeight:1.5}}>
          <div style={{background:'#1a1e25',borderRadius:16,padding:14}}>
            <strong>{peer?.name || 'WalletConnect'}</strong>
            <div dir="ltr" style={{color:'#bbcadf'}}>{peer?.url || 'Origin unavailable'}</div>
            <div style={{borderTop:'1px solid #313741',marginTop:12,paddingTop:12}}>{live?.accountLabel ?? 'Account 01'}</div>
            <div style={{color:'#bbcadf',fontSize:13}}>{live?.address}</div>
          </div>
          {pay ? <>
            <p style={{margin:'12px 0'}}>{live?.wcReview?.method} · {peer?.detail || 'Review all parameters below'}</p>
            <pre dir="ltr" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12,color:'#d3def2'}}>{live?.wcReview?.params}</pre>
            <p style={{color:'#f0c991'}}>Network fee not estimated. Only approve requests you understand.</p>
          </> : <p style={{margin:'12px 0',color:'#c3ccda'}}>Share your public address. Each signature or transaction needs your approval.</p>}
          {(changed || failure) && <p role="alert">{changed ? 'Request changed or expired. Close to review again.' : failure}</p>}
        </div>
        <div style={{display:'flex',gap:10,marginTop:14}}>
          <button type="button" disabled={disabled} onClick={() => void decide(false)} style={{...action,background:'#222832',color:'#fff'}}>{changed ? 'Close' : 'Reject'}</button>
          <button type="button" disabled={disabled || changed} onClick={() => void decide(true)} style={{...action,background:'linear-gradient(150deg,#dceaff,#99bfff)',color:'#09111e',opacity:changed ? .45 : 1}}>{working ? 'Please wait…' : pay ? 'Approve' : 'Connect'}</button>
        </div>
      </section>
    </Screen>
  );
}

function Connected({ back }: { back: () => void; go: Go }) {
  const live = useLiveFrame();
  const sessions = live?.app ? live.wcSessions : [];
  const [uri, setUri] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pairing = useRef(false);
  const canPair = !busy && /^wc:[^\s]+$/.test(uri.trim());
  async function pair(raw?: string) {
    const value = (raw ?? uri).trim();
    if (!live?.app) {
      setNote('Open this wallet on your phone to connect apps.');
      return;
    }
    if (pairing.current) return;
    if (!/^wc:[^\s]+$/.test(value)) {
      setNote('Paste a WalletConnect link from the dapp (starts with wc:).');
      return;
    }
    pairing.current = true;
    setBusy(true);
    setNote('Connecting…');
    try {
      await live.pairWc(value);
      setUri('');
      setNote('Approve the connection when the dapp asks.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not connect that app.');
    } finally {
      pairing.current = false;
      setBusy(false);
    }
  }

  async function scan() {
    if (!live?.scanQr) {
      setNote('Camera scan is not available here.');
      return;
    }
    try {
      const raw = await live.scanQr();
      const value = raw.trim();
      if (value.startsWith('wc:')) await pair(value);
      else setNote('That QR is not a WalletConnect link.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not scan.');
    }
  }

  const noteColor = note && (note.includes('Approve') || note.includes('Connecting')) ? '#accafe' : '#f25252';

  return (
    <Screen clock="ready">
      <button type="button" onClick={back} aria-label="Back" style={{ position: 'absolute', left: 18, top: 56, width: 40, height: 40, borderRadius: 20, border: 'none', background: '#0b0b0c', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 2 }}>
        <img src={art('chev.svg')} alt="" width={20} height={20} />
      </button>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 100, bottom: 0, overflowY: 'auto', padding: '0 18px 32px', boxSizing: 'border-box' }}>
        <h1 style={{ margin: '6px 6px 0', fontSize: 30, fontWeight: 700 }}>Connected apps</h1>
        <p style={{ margin: '10px 6px 18px', width: 336, color: '#8c8f96', fontSize: 15, lineHeight: '22px' }}>
          Apps that can see your address and ask you to approve transactions.
        </p>
        <div style={{ width: '100%', background: '#1c2126', border: '1px solid #293347', borderRadius: 16, overflow: 'hidden' }}>
          {sessions.length === 0 ? (
            <p style={{ margin: 0, padding: '22px 16px', color: '#8b9097', fontSize: 14, lineHeight: 1.4 }}>
              No apps connected. Open a dapp from Explore, then paste or scan its WalletConnect link here.
            </p>
          ) : sessions.map((row, index) => (
            <div key={row.topic}>
              {index > 0 && <div style={{ height: 1, margin: '0 16px', background: '#293347' }} />}
              <AppRow
                mark={(row.name[0] || 'A').toUpperCase()}
                title={row.name}
                detail={`${row.url.replace(/^https?:\/\//, '') || 'WalletConnect'} · Connected`}
                action="Disconnect"
                danger
                onAction={() => { void live?.disconnectWc(row.topic); }}
              />
            </div>
          ))}
        </div>
        <div style={{ marginTop: 16 }}>
          <label style={{ height: 52, boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #26272a', borderRadius: 14, display: 'flex', alignItems: 'center', padding: '0 10px 0 14px', gap: 8 }}>
            <input
              disabled={busy} autoComplete="off" spellCheck={false} value={uri}
              onChange={(e) => { setUri(e.target.value); setNote(null); }}
              placeholder="Paste wc: link from a dapp"
              aria-label="WalletConnect link"
              style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', color: '#fff', fontFamily: font.sans, fontSize: 14 }}
            />
            <button type="button" disabled={busy} onClick={() => void scan()} aria-label="Scan WalletConnect QR" style={iconBtn}>
              <img src="/wallet-figma/send/scan.svg" alt="" width={20} height={20} />
            </button>
          </label>
          <button type="button" disabled={!canPair} onClick={() => void pair()} style={{ opacity: canPair ? 1 : 0.45, width: '100%', minHeight: 48, marginTop: 10, border: 'none', borderRadius: 12, background: '#accafe', color: '#0c1018', fontFamily: font.sans, fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>
            {busy ? 'Connecting...' : 'Connect app'}
          </button>
          {note ? <p style={{ margin: '10px 4px 0', fontSize: 13, color: noteColor }}>{note}</p> : null}
          <p style={{ margin: '12px 4px 0', color: '#8b9097', fontSize: 13, lineHeight: 1.4 }}>
            Disconnecting ends this session. The app may retain your address and any existing token approvals.
          </p>
        </div>
      </div>
    </Screen>
  );
}

function AppRow({ mark, title, detail, action, danger, onAction }: { mark: string; title: string; detail: string; action: string; danger?: boolean; onAction?: () => void }) {
  return (
    <div style={{ height: 72, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 12 }}>
      <span style={{ width: 40, height: 40, borderRadius: 20, background: '#293347', color: '#abc9ff', fontWeight: 700, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 40px' }}>{mark}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>{title}</span>
        <span style={{ display: 'block', marginTop: 2, color: '#8c8f96', fontSize: 12 }}>{detail}</span>
      </span>
      <button type="button" onClick={onAction} style={{ minHeight: 40, minWidth: 72, border: 'none', background: 'transparent', color: danger ? '#f55c5c' : '#abc9ff', fontFamily: font.sans, fontWeight: 600, fontSize: 13, cursor: onAction ? 'pointer' : 'default' }}>{action}</button>
    </div>
  );
}

function Mark() {
  return (
    <div style={{ position: 'absolute', left: 151, top: 151, width: 89, height: 89, borderRadius: 44.5, background: '#5c94f4', padding: 2, boxSizing: 'border-box' }}>
      <div style={{ position: 'relative', width: 85, height: 85, borderRadius: 42.5, background: '#90B9FF', overflow: 'hidden' }}>
        <img src={art('mark.svg')} alt="" width={85} height={85} style={{ position: 'absolute', inset: 0 }} />
        <div style={{ position: 'absolute', left: 16, top: 22.71, width: 57, height: 43.588, background: '#050505', WebkitMaskImage: 'url(/wallet-figma/unlock/mark-mask.png)', maskImage: 'url(/wallet-figma/unlock/mark-mask.png)', WebkitMaskSize: '57px 43.588px', maskSize: '57px 43.588px', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', maskMode: 'luminance' }} />
      </div>
    </div>
  );
}

function Screen({ children, clock = 'flow' }: { children: ReactNode; clock?: 'flow' | 'ready' }) {
  const hide = useAppHidesFigmaChrome();
  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' }}>
      <style>{`input::placeholder { color: #5c5f64; }`}</style>
      {hide ? null : (
      <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 44, zIndex: 3 }}>
        <span style={{ position: 'absolute', left: clock === 'ready' ? 28 : 21, top: clock === 'ready' ? 13 : 14, width: clock === 'ready' ? undefined : 54, textAlign: 'center', fontSize: clock === 'ready' ? 15 : 14, fontWeight: 600, letterSpacing: clock === 'ready' ? 0 : -0.28 }}>9:41</span>
        <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: clock === 'ready' ? 296 : 288.67, top: clock === 'ready' ? 17 : 17.33 }} />
      </div>
      )}
      {children}
      {hide ? null : (
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 8, display: 'flex', justifyContent: 'center', opacity: 0.25, zIndex: 4, pointerEvents: 'none' }}>
        <div style={{ width: 134, height: 5, borderRadius: 100, background: '#fff' }} />
      </div>
      )}
    </div>
  );
}

const center: CSSProperties = { position: 'absolute', margin: 0, textAlign: 'center', fontWeight: 400, lineHeight: 'normal' };
const iconBtn: CSSProperties = { width: 40, height: 40, margin: -10, padding: 0, border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
const unlockBtn: CSSProperties = { position: 'absolute', left: 19, width: 353, height: 55, borderRadius: 8, fontFamily: font.sans, fontWeight: 600, fontSize: 16, cursor: 'pointer' };
const bioChip: CSSProperties = {
  height: 48,
  borderRadius: 16,
  border: '1px solid rgba(61,109,255,0.32)',
  ...frostWash,
  background:'linear-gradient(155deg,#202634,#131821)',
  color: '#f6f9ff',
  fontFamily: font.sans,
  fontWeight: 650,
  fontSize: 13,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '0 10px',
  boxShadow: '0 10px 28px rgba(0,0,0,0.18)',
};
