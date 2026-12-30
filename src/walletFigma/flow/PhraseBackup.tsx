import { FinishScreens } from './FinishSetup';
import { LabStage } from './LabStage';
import { CheckAction } from './Intro';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { font } from '@/walletFigma/tokens';
import { useLiveFrame } from './liveFrame';
import { useAppHidesFigmaChrome } from './appChrome';
import { quizPositions, phraseQuiz, phraseQuizReady, resolvePhraseWords } from './phraseWords';

const art = (name: string) => `/wallet-figma/phrase/${name}`;

type Go = (id: string, remember?: boolean) => void;



export function PhraseBackupScreens({ id, go, back }: { id: string; go: Go; back?: () => void }) {
  const live = useLiveFrame();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const resolved = resolvePhraseWords({ app: !!live?.app, words: live?.words });
  const words = resolved.words;
  const usable = resolved.usable;

  async function loadPhrase() {
    if (!live?.app) return;
    setLoading(true);
    setLoadError(null);
    try {
      await live.ensureWords();
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load recovery phrase.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (live?.app && (id === 'caution1' || id === 'caution2' || id === 'caution3' || id === 'phrase-hidden' || id === 'phrase-shown' || id === 'phrase-confirm' || id === 'phrase-done')) {
      void loadPhrase();
    }
    // load from the live wallet whenever this backup step is shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, live?.app]);
  if (['caution1','caution2','caution3'].includes(id)) {
    return <Screen>
      <Back top={56} onClick={() => back ? back() : go('slide16',false)}/>
      <h1 style={{...headline,top:174,fontSize:32}}>Protect your backup</h1>
      <div style={{position:'absolute',top:265,left:24,width:342,fontSize:16,lineHeight:1.5,color:'#c3d3e9'}}>
        <p>Make sure only you can see your screen. Anyone with your recovery phrase can access your wallet.</p>
        <p style={{marginTop:22}}>Write every word in order and store the paper offline. Avoid screenshots, notes apps and cloud storage.</p>
        <p style={{marginTop:22}}>Never share your phrase. Arxon will never ask you for it.</p>
      </div>
      <button type="button" style={{...primary,top:685,borderRadius:28}} onClick={()=>go('phrase-hidden')}>I understand</button>
    </Screen>;
  }
  if (id === 'phrase-hidden' || id === 'phrase-shown') {
    return (
      <Phrase
        words={usable ? words : []}
        revealed={id === 'phrase-shown' && usable}
        ready={usable}
        loading={loading}
        error={loadError}
        onRetry={() => void loadPhrase()}
        onBack={() => (back ? back() : go(id === 'phrase-shown' ? 'phrase-hidden' : 'caution1', false))}
        onReveal={() => { if (usable) go('phrase-shown'); }}
        onHide={() => (back ? back() : go('phrase-hidden', false))}
        onWritten={() => { if (usable) go('phrase-confirm'); }}
      />
    );
  }
  if (id === 'phrase-confirm') {
    return (
      <Confirm
        words={usable ? words : []}
        ready={usable}
        loading={loading}
        error={loadError}
        onRetry={() => void loadPhrase()}
        onBack={() => (back ? back() : go('phrase-shown', false))}
        onVerify={() => { if (usable) go('create'); }}
      />
    );
  }
  return <FinishScreens id="ready-skip" go={go}/>;
}

function Phrase({
  words,
  revealed,
  ready,
  loading,
  error,
  onRetry,
  onBack,
  onReveal,
  onHide,
  onWritten,
}: {
  words: string[];
  revealed: boolean;
  ready: boolean;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
  onReveal: () => void;
  onHide: () => void;
  onWritten: () => void;
}) {
  const canReveal = ready && !loading;
  return (
    <Screen>
      <Back top={56} onClick={onBack} />
      <h1 style={{ ...headline, top: 112, fontSize: 30 }}>Your recovery phrase</h1>
      <p style={{ ...copy, top: 158, width: 336, fontSize: 15 }}>
        Write down every word in order. You’ll need the full phrase to restore your wallet.
      </p>
      <div style={{ position: 'absolute', left: 18, top: 243, width: 354, maxHeight: 338, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {Array.from({ length: ready ? words.length / 2 : 6 }, (_, row) => (
          <div key={row} style={{ display: 'flex', gap: 10 }}>
            {[0, 1].map((col) => {
              const index = row * 2 + col;
              return (
                <span key={index} style={wordChip}>
                  <span style={{ width: 26, color: '#5c5f64', fontSize: 13 }}>{String(index + 1).padStart(2, '0')}</span>
                  <span style={{ color: revealed && ready ? '#fff' : '#8b9097', fontWeight: 500, fontSize: 16 }}>{revealed && ready ? words[index] : '••••••'}</span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {!revealed && !canReveal && <div style={{...veil, color:'#fff'}} role="status">
        {loading ? 'Loading your phrase…' : error || 'Recovery phrase not ready'}
        {error && <button type="button" onClick={onRetry} style={{color:'#accafe'}}>Try again</button>}
      </div>}
      {revealed && (
        <button type="button" onClick={onHide} style={hideBtn}>
          <img src={art('eye-off-sm.svg')} alt="" width={16} height={16} />
          Hide
        </button>
      )}
      {revealed ? <CheckAction disabled={!canReveal} onClick={onWritten} label="I’ve written it down"/> :
        canReveal && <div style={{position:'absolute', top:701, width:390, display:'flex', gap:10, alignItems:'center', justifyContent:'center'}}>
          Reveal passphrase
          <button type="button" aria-label="Reveal passphrase" onClick={onReveal} style={{background:'#accafe',color:'#0a2449',border:0,borderRadius:'50%',width:52,height:52,display:'grid',placeItems:'center'}}>
            <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" fill="none"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>}
    </Screen>
  );
}

function Confirm({ words, ready: phraseReady, loading, error, onRetry, onBack, onVerify }: {
  words: string[];
  ready: boolean;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
  onVerify: () => void;
}) {
  const [positions] = useState(quizPositions);
  const checks = phraseReady ? phraseQuiz(words, positions) : [];
  const [picks, setPicks] = useState<Array<string | null>>([null, null, null]);
  const selected = picks.filter(Boolean).length;
  const ready = phraseReady && phraseQuizReady(words, picks);
  return (
    <Screen>
      <Back top={56} onClick={onBack} />
      <LabStage stage="Q"/>
      <h1 style={{ ...headline, top: 112, fontSize: 30 }}>Confirm your phrase</h1>
      <p style={{ ...copy, top: 158, width: 336, fontSize: 15 }}>
        Tap the correct word for each position to make sure you saved it.
      </p>
      {phraseReady ? checks.map((check, group) => (
        <div key={check.label}>
          <p style={{ position: 'absolute', left: 24, top: 232 + group * 104, margin: 0, fontSize: 14 }}>
            <span style={{ color: '#8b9097', fontWeight: 400 }}>Word </span>
            <span style={{ fontWeight: 700 }}>{check.label}</span>
          </p>
          <div style={{ position: 'absolute', left: 18, top: 260 + group * 104, display: 'flex', gap: 9 }}>
            {check.options.map((word) => {
              const on = picks[group] === word;
              return (
                <button key={word} type="button" onClick={() => setPicks((prev) => prev.map((item, i) => (i === group ? word : item)))} style={{ width: 112, height: 52, borderRadius: 12, border: on ? '1.5px solid #accafe' : '1px solid #2a3447', background: on ? '#2a3447' : '#1c2025', color: on ? '#accafe' : '#fff', fontFamily: font.sans, fontWeight: on ? 600 : 500, fontSize: 15, cursor: 'pointer' }}>
                  {word}
                </button>
              );
            })}
          </div>
        </div>
      )) : (
        <p style={{ position: 'absolute', left: 24, top: 240, width: 342, margin: 0, color: '#8b9097', fontSize: 15, lineHeight: 1.4 }}>
          {loading ? 'Loading your phrase…' : error || 'Recovery phrase is not ready to confirm.'}
          {error ? (
            <button type="button" onClick={onRetry} style={{ display: 'block', marginTop: 12, border: 'none', background: 'none', color: '#accafe', fontFamily: font.sans, fontWeight: 600, fontSize: 14, cursor: 'pointer', padding: 0 }}>Try again</button>
          ) : null}
        </p>
      )}
      <p style={{ position: 'absolute', left: 24, top: 548, margin: 0, color: '#8b9097', fontSize: 13 }}>{phraseReady ? `${selected} of 3 words selected` : ''}</p>
      <CheckAction disabled={!ready} onClick={onVerify} label="Verify recovery phrase"/>
    </Screen>
  );
}

function Screen({ children, clock = 'flow' }: { children: ReactNode; clock?: 'flow' | 'ready' }) {
  const hide = useAppHidesFigmaChrome();
  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' }}>
      {hide ? null : (
      <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 44 }}>
        <span style={{ position: 'absolute', left: clock === 'ready' ? 28 : 21, top: clock === 'ready' ? 13 : 14, width: clock === 'ready' ? undefined : 54, textAlign: 'center', fontSize: clock === 'ready' ? 15 : 14, fontWeight: 600, letterSpacing: clock === 'ready' ? 0 : -0.28 }}>9:41</span>
        <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: clock === 'ready' ? 296 : 288.67, top: clock === 'ready' ? 17 : 17.33 }} />
      </div>
      )}
      {children}
      {hide ? null : (
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 8, display: 'flex', justifyContent: 'center', opacity: 0.25 }}>
        <div style={{ width: 134, height: 5, borderRadius: 100, background: '#293342' }} />
      </div>
      )}
    </div>
  );
}

function Back({ top, onClick }: { top: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Back" style={{ position: 'absolute', left: 18, top, width: 40, height: 40, borderRadius: 20, border: 'none', background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 2 }}>
      <img src="/wallet-figma/create/chev.svg" alt="" width={20} height={20} />
    </button>
  );
}

const headline: CSSProperties = { position: 'absolute', left: 24, margin: 0, fontWeight: 700, lineHeight: 'normal' };
const copy: CSSProperties = { position: 'absolute', left: 24, margin: 0, color: '#8b9097', fontWeight: 400, lineHeight: 'normal' };
const primary: CSSProperties = { position: 'absolute', left: 19, width: 353, height: 55, border: 'none', borderRadius: 8, background: '#accafe', color: '#0c1018', fontFamily: font.sans, fontWeight: 600, fontSize: 16, cursor: 'pointer' };

const wordChip: CSSProperties = { width: 172, height: 48, boxSizing: 'border-box', background: '#1c2025', border: '1px solid #2a3447', borderRadius: 12, display: 'flex', alignItems: 'center', gap: 12, padding: '0 14px' };
const veil: CSSProperties = { position: 'absolute', left: 18, top: 243, width: 354, height: 338, border: 'none', borderRadius: 14, background: 'rgba(5,5,5,0.72)', backdropFilter: 'blur(6px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, cursor: 'pointer', fontFamily: font.sans };
const hideBtn: CSSProperties = { position: 'absolute', left: 294, top: 593, border: 'none', borderRadius: 18, background: '#1c2025', color: '#fff', display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px 8px 12px', fontFamily: font.sans, fontWeight: 500, fontSize: 13, cursor: 'pointer' };
