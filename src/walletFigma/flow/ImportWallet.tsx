import { LabStage } from './LabStage';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { isValidMnemonic, looksLikePrivateKey } from '@/chainWallet/keys';
import { clipboardEventText, onPasteTap } from '@/lib/readClipboard';
import { useLiveFrame } from './liveFrame';
import { useAppHidesFigmaChrome } from './appChrome';
import { font } from '@/walletFigma/tokens';

type Go = (id: string, remember?: boolean) => void;
type Mode = 'phrase' | 'key';

export function ImportWalletScreen({ go, back }: { go: Go; back?: () => void }) {
  const live = useLiveFrame();
  const hideChrome = useAppHidesFigmaChrome();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<Mode>('phrase');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [keyText, setKeyText] = useState('');
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  const goal = words.length > 12 ? 24 : 12;
  const phraseReady = isValidMnemonic(phrase);
  const keyReady = looksLikePrivateKey(keyText);
  const ready = !busy && (mode === 'phrase' ? phraseReady : keyReady);
  const value = mode === 'phrase' ? phrase : keyText;

  // Only the currently mounted form can advance, once its import is committed.
  const inFlight = useRef(false);
  const [accepted,setAccepted] = useState<Mode|null>(null);
  useEffect(() => {
    if (!accepted || !inFlight.current) return;
    if (accepted === 'phrase') {
      const committed = live?.words;
      if (!committed || committed.length !== words.length ||
          !committed.every((w,i) => w === words[i].toLowerCase())) return;
    }
    inFlight.current=false;
    go(accepted === 'phrase' ? 'phrase-confirm' : 'create');
  }, [accepted,live?.words,words,go]);
  useEffect(() => {
    if (!accepted) return;
    const timeout=window.setTimeout(()=>{
      inFlight.current=false;
      setAccepted(null);
      setBusy(false);
      setErr('Import did not advance. Keep this wallet open and check the setup status.');
    },8000);
    return ()=>window.clearTimeout(timeout);
  },[accepted]);

  function applyPaste(text: string) {
    if(inFlight.current) return false;
    const next = text.trim();
    if (!next) return false;
    if (mode === 'phrase') setPhrase(next);
    else setKeyText(next);
    setErr(null);
    return true;
  }

  const paste = onPasteTap((text) => {
    applyPaste(text);
  }, fieldRef);

  async function importWallet() {
    if (busy || inFlight.current) return;
    setErr(null);
    if (mode === 'phrase' && !isValidMnemonic(phrase)) {
      setErr('Enter a valid 12 or 24-word recovery phrase.');
      return;
    }
    if (mode === 'key' && !looksLikePrivateKey(keyText)) {
      setErr('Enter a 64-character private key.');
      return;
    }
    if (!live?.app) {
      setErr('Open Import in the live app to restore a wallet.');
      return;
    }
    inFlight.current=true;
    setBusy(true);
    try {
      if (mode==='key') await live.importKey(keyText);
      else await live.importPhrase(phrase);
      setAccepted(mode);
    } catch {
      inFlight.current=false;
      setBusy(false);
      setErr('Could not import this wallet. Check the details and existing wallet status.');
    }
  }

  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' }}>
      <LabStage stage={accepted ? 'A' : busy ? 'B' : 'I'}/>
      <style>{`textarea::placeholder { color: #5c5f64; }`}</style>
      {hideChrome ? null : (
      <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 44 }}>
        <span style={{ position: 'absolute', left: 21, top: 14, width: 54, textAlign: 'center', fontSize: 14, fontWeight: 600, letterSpacing: -0.28 }}>9:41</span>
        <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: 288.67, top: 17.33 }} />
      </div>
      )}
      <button type="button" disabled={busy} onClick={() => (back ? back() : go('slide16', false))} aria-label="Back" style={backBtn}>
        <img src="/wallet-figma/create/chev.svg" alt="" width={20} height={20} />
      </button>
      <h1 style={{ position: 'absolute', left: 0, top: 65.5, width: 390, margin: 0, textAlign: 'center', fontSize: 17, fontWeight: 700 }}>Import wallet</h1>
      <div style={{ position: 'absolute', left: 18, top: 124, width: 354, height: 48, boxSizing: 'border-box', background: '#1c2025', borderRadius: 12, padding: 4, display: 'flex', gap: 4 }}>
        <Segment disabled={busy} on={mode === 'phrase'} onClick={() => { setMode('phrase'); setErr(null); }}>Recovery phrase</Segment>
        <Segment disabled={busy} on={mode === 'key'} onClick={() => { setMode('key'); setErr(null); }}>Private key</Segment>
      </div>
      <p style={{ position: 'absolute', left: 18, top: 192, width: 354, margin: 0, color: '#8b9097', fontSize: 14, fontWeight: 400, lineHeight: 'normal' }}>
        {mode === 'phrase'
          ? 'Enter your 12 or 24-word recovery phrase. Separate each word with a space.'
          : 'Enter your private key. It stays on this device and is never sent to Arxon.'}
      </p>
      <div style={{ position: 'absolute', left: 18, top: 244, width: 354, height: 190, boxSizing: 'border-box', background: '#1c2025', border: '1px solid #2a3447', borderRadius: 14 }}>
        <textarea
          ref={fieldRef} readOnly={busy}
          value={value}
          onChange={(e) => (mode === 'phrase' ? setPhrase(e.target.value) : setKeyText(e.target.value))}
          onPaste={(e) => {
            const text = clipboardEventText(e.nativeEvent);
            if (!text) return;
            e.preventDefault();
            applyPaste(text);
          }}
          placeholder={mode === 'phrase' ? 'Enter or paste your recovery phrase' : 'Enter or paste your private key'}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          style={field}
        />
        {mode === 'phrase' && <span style={{ position: 'absolute', left: 16, top: 158, color: '#8b9097', fontSize: 13 }}>{words.length} / {goal} words</span>}
        <button type="button" disabled={busy} onPointerDown={paste} style={pasteBtn}>
          <img src="/wallet-figma/import/paste.svg" alt="" width={16} height={16} />
          Paste
        </button>
      </div>
      <div style={{ position: 'absolute', left: 22, top: 454, width: 346, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <img src="/wallet-figma/import/lock.svg" alt="" width={16} height={16} />
        <p style={{ margin: 0, width: 322, color: '#5c5f64', fontSize: 12, lineHeight: 'normal' }}>
          {mode === 'phrase'
            ? 'Your phrase is encrypted and never leaves this device. Arxon can’t recover it for you.'
            : 'Your key is encrypted and never leaves this device. Arxon can’t recover it for you.'}
        </p>
      </div>
      {err ? <p style={{ position: 'absolute', left: 22, top: 627, width: 346, margin: 0, color: '#f25252', fontSize: 12 }}>{err}</p> : null}
      <button type="button" aria-label={busy ? "Importing" : "Import wallet"} disabled={!ready} onClick={() => { if (ready) void importWallet(); }} style={{ ...importBtn, background: ready ? '#accafe' : '#1c2025', color: ready ? '#0c1018' : '#5c5f64', cursor: ready ? 'pointer' : 'default' }}>
        {busy ? '…' : <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m4 12 5 5 11-11"/></svg>}
      </button>
      {hideChrome ? null : (
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 8, display: 'flex', justifyContent: 'center', opacity: 0.25 }}>
        <div style={{ width: 134, height: 5, borderRadius: 100, background: '#fff' }} />
      </div>
      )}
    </div>
  );
}

function Segment({ disabled, on, onClick, children }: { disabled:boolean; on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} style={{ flex: 1, height: '100%', border: 'none', borderRadius: 9, background: on ? '#2a3447' : 'transparent', color: on ? '#accafe' : '#8b9097', fontFamily: font.sans, fontWeight: on ? 600 : 500, fontSize: 14, cursor: 'pointer' }}>
      {children}
    </button>
  );
}

const backBtn: CSSProperties = { position: 'absolute', left: 18, top: 56, width: 40, height: 40, borderRadius: 20, border: 'none', background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 2 };
const field: CSSProperties = { position: 'absolute', left: 16, top: 16, width: 322, height: 120, resize: 'none', border: 'none', outline: 'none', background: 'transparent', color: '#fff', fontFamily: font.sans, fontWeight: 400, fontSize: 15, lineHeight: 'normal' };
const pasteBtn: CSSProperties = { position: 'absolute', left: 246, top: 140, minHeight: 40, border: 'none', borderRadius: 18, background: '#2a3447', color: '#accafe', display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px 8px 12px', fontFamily: font.sans, fontWeight: 600, fontSize: 13, cursor: 'pointer', zIndex: 3, pointerEvents: 'auto' };
const importBtn: CSSProperties = { position:'absolute', left:162, top:709, width:66, height:66, border:'none',borderRadius:20,display:'grid',placeItems:'center',outline:'1px solid #84cfff',outlineOffset:3, fontFamily: font.sans, fontWeight: 600, fontSize: 16 };
