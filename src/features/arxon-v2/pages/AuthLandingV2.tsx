import { createPortal } from 'react-dom';
import { Intro } from '@/walletFigma/flow/Intro';
/**
 * V2-only auth landing (ARXON_UI_V2). Classic builds use pages/AuthPage.tsx.
 */
import { useState, useEffect, useCallback, type CSSProperties, type InputHTMLAttributes, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { publicErrorToast } from '@/lib/publicError';
import { Eye, EyeOff, Mail, Lock, Check, Users } from 'lucide-react';
import { applyPendingReferralCode } from '@/lib/referral/applyPendingReferral';
import { TurnstileWidget, isTurnstileConfigured } from '@/components/auth/TurnstileWidget';
import LegalLinks from '@/components/legal/LegalLinks';
import { captchaStaleMessage, isCaptchaTokenStale } from '@/lib/auth/captchaToken';
import { Capacitor } from '@capacitor/core';
import { font, ink } from '@/walletFigma/tokens';

type AuthMode = 'signin' | 'signup' | 'forgot';

const PRESS_CSS = `
.arxon-auth-v2 button {
  -webkit-tap-highlight-color: transparent;
  transition: scale 90ms ease, translate 90ms ease, filter 90ms ease;
}
.arxon-auth-v2 button:active:not(:disabled) {
  scale: 0.97;
  translate: 0 1px;
  filter: brightness(0.9);
}
.arxon-auth-v2 input::placeholder {
  color: #8c8f99;
  opacity: 1;
}
.arxon-auth-v2 a {
  color: #accafe;
  text-decoration: none;
}
.arxon-auth-v2 input:-webkit-autofill,
.arxon-auth-v2 input:-webkit-autofill:hover,
.arxon-auth-v2 input:-webkit-autofill:focus {
  -webkit-text-fill-color: #ffffff;
  caret-color: #accafe;
  box-shadow: 0 0 0 1000px #050505 inset;
  transition: background-color 9999s ease-out;
}
`;

const authStyles = `
.axAuth{height:100dvh;overflow-y:auto;background:radial-gradient(115% 450px at 25% -95px,#6abaff,#235aba 40%,#0a1b3c 74%,transparent),#050609;color:white;overscroll-behavior:contain}
.axAuth main{display:flex;flex-direction:column;min-height:100%;width:min(100%,440px);margin:auto;box-sizing:border-box;padding:max(42px,env(safe-area-inset-top)) 7% max(22px,env(safe-area-inset-bottom))}
.axAuth h1{margin:8px 0 10px;font-size:clamp(32px,5dvh,43px);font-weight:650;line-height:1.04;letter-spacing:-.05em}
.axAuth h1 span{color:#9ec5ff}
.axAuth p{font-size:14px;color:#bdc8da;line-height:1.5;margin:0 0 16px}
.axAuth small{font-size:10px;letter-spacing:2px;color:#b7d1f9}
.axAuth form{display:grid;gap:10px;min-width:0}
.axAuth .row{display:flex;align-items:center;gap:10px;width:100%;max-width:100%}
.axAuth .field:focus-within{border-color:#92c7ff!important}
.axAuth .confirm{flex:none;display:grid;place-items:center;padding:0;width:46px;height:46px;background:linear-gradient(145deg,#e0f6ff,#7eaaff);border-radius:50%;color:#082249;outline:1px solid #6eafff;outline-offset:3px;border:0;box-shadow:0 0 16px #247fff55;cursor:pointer}
.axAuth .confirm:disabled{opacity:.49}
.axAuth .link{border:0;padding:0;background:none;color:#accafe;min-height:42px;font-size:14px;font-weight:600;cursor:pointer}
.axAuth .swap{align-self:center;margin-top:9px}
.axAuth .legal{font-size:11px;text-align:center;margin:4px 0;color:#9aabbd}
.axAuth .assist{justify-self:start;font-size:13px;min-height:34px}
.axAuth .copy{animation:axEnter .48s cubic-bezier(.2,.8,.2,1) both}
@keyframes axEnter{from{transform:translateY(28px);opacity:0}to{transform:none;opacity:1}}
body:has(.axMiningFull) div:has(> [data-tour=mode-toggle]){display:none!important}
.axAuth{position:fixed;inset:0;z-index:110;height:auto;overflow-x:hidden}
.axAuth main{padding:calc(max(24px,env(safe-area-inset-top)) + clamp(32px,6dvh,72px)) clamp(14px,6vw,30px) max(16px,env(safe-area-inset-bottom))}
.axAuth .copy{display:flex;flex-direction:column;flex:1;min-width:0}
.axAuth h1{margin:0 0 28px;font-size:clamp(34px,5.2dvh,46px)}
.axAuth form{display:flex;flex-direction:column;gap:15px;flex:1}
.axAuth .assist{align-self:flex-start}
.axAuth .confirm{align-self:center;margin:auto auto 8px;width:60px;height:60px;outline-offset:5px;box-shadow:0 0 0 9px #101d36,0 0 0 10px #4b86c5}
.axAuth .legal{margin:0 auto 12px;max-width:310px;line-height:1.6}
.axAuth .swap{margin-top:14px}
.axAuth button{touch-action:manipulation;transition:scale .18s,filter .18s}
.axAuth button:active:not(:disabled){scale:.92;filter:brightness(1.22)}
@media(max-height:760px){.axAuth main{padding-top:max(40px,env(safe-area-inset-top))}.axAuth form{gap:12px}.axAuth h1{margin-bottom:20px}}
`;

const fieldRow: CSSProperties = {
  width: "100%", minWidth:0, maxWidth:400,
  height: 54,
  minHeight: 48,
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '0 12px',
  borderRadius: 32,
  border: '1px solid rgba(255,255,255,0.08)',
  background: 'linear-gradient(105deg,#142238,#0b111e)',
  boxSizing: 'border-box',
};

const fieldInput: CSSProperties = {
  flex: 1,
  minWidth: 0,
  height: 48,
  border: 'none',
  outline: 'none',
  background: 'transparent',
  color: ink.text,
  caretColor: ink.accent,
  fontFamily: font.sans,
  fontSize: 15, textAlign: 'center',
  fontWeight: 500,
};

const iconMute: CSSProperties = { color: ink.secondary, flexShrink: 0 };

function Field({
  icon,
  trailing,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="field" style={fieldRow}>
      {icon}
      <input aria-label={input.placeholder} {...input} style={{ ...fieldInput, ...input.style }} />
      {trailing ?? <span style={{width:16}}/>}
    </div>
  );
}

function isAlreadyRegisteredError(message?: string) {
  const m = (message || '').toLowerCase();
  return m.includes('already exists') || m.includes('already registered') || m.includes('please log in');
}

export default function AuthLandingV2() {
  const [searchParams] = useSearchParams();
  const initialMode = (searchParams.get('mode') as AuthMode) || 'signin';

  const [intro, setIntro] = useState(() => {
    if (searchParams.toString() || /access_token=|type=recovery/.test(window.location.hash)) return false;
    try { return localStorage.getItem('arxon.mining.intro.v3') !== 'seen'; }
    catch { return true; }
  });
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaVerifiedAt, setCaptchaVerifiedAt] = useState<number | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  const { signIn, signUp, resetPassword } = useAuth();
  const captchaRequired = isTurnstileConfigured();
  const { toast } = useToast();
  const navigate = useNavigate();

  /** Clear token + remount widget so Success UI never outlives a consumed/expired token. */
  const invalidateCaptcha = useCallback(() => {
    setCaptchaToken(null);
    setCaptchaVerifiedAt(null);
    setCaptchaResetKey((k) => k + 1);
  }, []);

  const handleCaptchaVerify = useCallback((token: string) => {
    setCaptchaToken(token);
    setCaptchaVerifiedAt(Date.now());
  }, []);

  useEffect(() => {
    const ref = searchParams.get('ref');
    if (ref) {
      setReferralCode(ref.trim().toUpperCase());
    } else {
      try {
        const stored =
          localStorage.getItem('arxon_referral_code') ||
          sessionStorage.getItem('arxon_referral_code');
        if (stored) setReferralCode(stored.trim().toUpperCase());
      } catch {}
    }
  }, [searchParams]);

  useEffect(() => {
    setCaptchaToken(null);
    setCaptchaVerifiedAt(null);
  }, [mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Client-side validation before consuming a single-use Turnstile token.
    if (mode === 'signup') {
      if (password !== confirmPassword) {
        toast({
          title: 'Passwords do not match',
          description: 'Please make sure both passwords are identical.',
          variant: 'destructive',
        });
        return;
      }
      if (password.length < 8) {
        toast({
          title: 'Password too short',
          description: 'Use at least 8 characters.',
          variant: 'destructive',
        });
        return;
      }
    }

    const token = captchaToken?.trim() || '';
    if (captchaRequired && !token) {
      toast({
        title: 'Security check required',
        description: 'Complete the verification below (or tap Retry), then try again.',
        variant: 'destructive',
      });
      return;
    }
    if (captchaRequired && isCaptchaTokenStale(captchaVerifiedAt)) {
      invalidateCaptcha();
      toast({
        title: 'Security check expired',
        description: captchaStaleMessage(),
        variant: 'destructive',
      });
      return;
    }

    // Keep the Turnstile token until the auth request finishes. Tokens are single-use
    // server-side — remounting before the response only causes false "expired" errors.
    setLoading(true);
    let authFailed = false;

    try {
      if (mode === 'signup') {
        const ref = referralCode.trim().toUpperCase();
        if (ref) {
          try {
            localStorage.setItem('arxon_referral_code', ref);
            sessionStorage.setItem('arxon_referral_code', ref);
          } catch {}
        }

        const { error, user: newUser } = await signUp(email, password, ref || undefined, token || undefined);
        if (error) {
          authFailed = true;
          if (isAlreadyRegisteredError(error.message)) {
            toast({
              title: 'Account already exists',
              description: 'An account already exists with this email — please log in.',
              variant: 'destructive',
            });
            setMode('signin');
            return;
          }
          throw error;
        }
        try { await applyPendingReferralCode(); } catch {}
        toast({
          title: 'Check your email',
          description: newUser?.email_confirmed_at
            ? 'You can sign in with your email and password.'
            : 'We sent a confirmation link. Open it to activate your account (check spam too).',
        });
        setMode('signin');
      } else if (mode === 'signin') {
        const { error } = await signIn(email, password, token || undefined);
        if (error) {
          authFailed = true;
          throw error;
        }
        const miningHome = Capacitor.isNativePlatform() || import.meta.env.VITE_WALLET_SHELL === 'true';
        navigate(miningHome ? '/mine' : '/');
      } else if (mode === 'forgot') {
        const { error } = await resetPassword(email, token || undefined);
        if (error) {
          authFailed = true;
          throw error;
        }
        toast({
          title: 'Check your email',
          description: 'Reset link sent. You stay signed out until you open the email link and set a new password.',
        });
        setMode('signin');
      }
    } catch (err: any) {
      authFailed = true;
      if (isAlreadyRegisteredError(err?.message)) {
        toast({
          title: 'Account already exists',
          description: 'An account already exists with this email — please log in.',
          variant: 'destructive',
        });
        setMode('signin');
      } else {
        toast(publicErrorToast(err, 'auth'));
      }
    } finally {
      setLoading(false);
      if (authFailed) invalidateCaptcha();
    }
  };

  if (intro && !searchParams.toString()) return createPortal(
    <div className="axMiningFull" style={{position:'fixed',inset:0,zIndex:110,background:'#050609'}}>
      <style>{'body:has(.axMiningFull) div:has(> [data-tour=mode-toggle]){display:none!important}'}</style>
      <Intro mining done={next => {
        try { localStorage.setItem('arxon.mining.intro.v3', 'seen'); } catch { /* optional preference */ }
        setMode(next);
        setIntro(false);
      }}/>
    </div>, document.body
  );

  const submitDisabled =
    loading ||
    (mode === 'signup' && !!confirmPassword && password !== confirmPassword) ||
    (captchaRequired && !captchaToken);


  const join = mode === 'signup';
  const reset = mode === 'forgot';
  const action = join ? 'Create account' : reset ? 'Send reset link' : 'Sign in';
  const changeMode = (next:AuthMode) => {
    setPassword(''); setConfirmPassword(''); setShowPassword(false);
    invalidateCaptcha(); setMode(next);
  };
  const submit = <button className="confirm" type="submit" aria-label={action} title={action} disabled={submitDisabled}>
    {loading ? '…' : <Check size={23} strokeWidth={2.4}/>}
  </button>;
  const eye = <button type="button" aria-label={showPassword?'Hide password':'Show password'}
    onClick={()=>setShowPassword(!showPassword)} style={{background:'transparent',border:0,color:'#b9ceeb',padding:5,display:'grid',placeItems:'center',minHeight:42}}>
    {showPassword?<EyeOff size={18}/>:<Eye size={18}/>}
  </button>;
  return createPortal(<div className="arxon-auth-v2 axAuth axMiningFull" style={{fontFamily:font.sans}}>
    <style>{PRESS_CSS+authStyles}</style>
    <main>
      <section key={mode} className="copy">
        <h1>{join?'Join Arxon':reset?'Forgot your':'Welcome'}<br/><span>{join?'Mining.':reset?'password?':'back.'}</span></h1>
        {reset && <p>Enter your email to receive a reset link.</p>}
        <form onSubmit={handleSubmit}>
          <div className="row">
            <Field id="email" type="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email" icon={<Mail size={17} style={iconMute}/>}/>
          </div>
          {!reset && <div className="row">
            <Field id="password" type={showPassword?'text':'password'} placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete={join?'new-password':'current-password'} icon={<Lock size={17} style={iconMute}/>} trailing={eye}/>
          </div>}
          {join && <>
            <div className="row">
              <Field id="confirmPassword" type={showPassword?'text':'password'} placeholder="Confirm password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required autoComplete="new-password" icon={<Lock size={17} style={iconMute}/>}/>
            </div>
            <div className="row">
              <Field id="referral" type="text" placeholder="Referral code (optional)" value={referralCode} onChange={e=>setReferralCode(e.target.value.toUpperCase())} autoComplete="off" icon={<Users size={17} style={iconMute}/>}/>
            </div>
            {confirmPassword && confirmPassword!==password && <span role="status" style={{fontSize:13,color:'#ffb4b4'}}>Passwords don’t match yet.</span>}
          </>}
          {mode==='signin' && <button type="button" className="link assist" disabled={loading} onClick={()=>changeMode('forgot')}>Forgot password?</button>}
            {captchaRequired ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '2px 0' }}>
                <TurnstileWidget
                  key={mode}
                  action={mode}
                  resetKey={captchaResetKey}
                  onVerify={handleCaptchaVerify}
                  onExpire={() => {
                    setCaptchaToken(null);
                    setCaptchaVerifiedAt(null);
                  }}
                  onError={() => {
                    setCaptchaToken(null);
                    setCaptchaVerifiedAt(null);
                  }}
                />
              </div>
            ) : null}


          {!reset && <p className="legal">By continuing, you agree to our <LegalLinks linkClassName="hover:underline" separator=" and " /></p>}
          {submit}
        </form>
      </section>
      <button type="button" disabled={loading} className="link swap" onClick={()=>changeMode(mode==='signin'?'signup':'signin')}>
        {join?'Already mining? Sign in':reset?'Sign in':'New to Arxon? Sign up'}
      </button>
    </main>
  </div>, document.body);
}
