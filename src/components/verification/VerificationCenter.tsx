import { useState, type CSSProperties, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Mail, Globe, ShieldCheck, Wallet, CheckCircle2, Lock, ChevronDown } from 'lucide-react';
import { useVerification } from '@/hooks/useVerification';
import { COUNTRIES } from '@/lib/verification/countries';
import { toast } from '@/hooks/use-toast';
import { publicErrorToast } from '@/lib/publicError';
import { v2 } from '@/features/arxon-v2/design/tokens';
import { fadeUp } from '@/features/arxon-v2/design/Kit';
import { Field, pc, PrimaryBtn } from '@/features/arxon-v2/design/ProfileChrome';
import { neon } from '@/features/arxon-v2/design/neonTokens';
import { useNavigate } from 'react-router-dom';
import { startTestnetConnect } from '@/lib/testnetConnectSession';
import { useFourTxClaim } from '@/hooks/useFourTxClaim';
import { shortAddress } from '@/lib/testnetWalletLink';

type Props = { variant?: 'v2' | 'mobile' | 'web' };

const STEP_ICONS = {
  email: Mail,
  country: Globe,
  age: ShieldCheck,
  wallet: Wallet,
};

export default function VerificationCenter({ variant = 'v2' }: Props) {
  const v = useVerification();
  const navigate = useNavigate();
  const { linkedAddress } = useFourTxClaim(true);
  const [newEmail, setNewEmail] = useState('');
  const [countryCode, setCountryCode] = useState(v.profile?.country_code ?? '');
  const [ageChecked, setAgeChecked] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const accent = v2.accent.mining;
  const isMobileStyle = variant === 'mobile';

  const run = async (key: string, fn: () => Promise<void>, okMsg: string) => {
    setBusy(key);
    try {
      await fn();
      toast({ title: 'Success', description: okMsg });
    } catch (e: unknown) {
      toast(publicErrorToast(e, 'verify'));
    } finally {
      setBusy(null);
    }
  };

  const progressPct = v.requiredCount > 0 ? Math.round((v.completedCount / v.requiredCount) * 100) : 0;

  const inputStyle: CSSProperties = {
    width: '100%',
    padding: '12px 14px',
    borderRadius: 14,
    boxSizing: 'border-box',
    background: isMobileStyle ? v2.brand.raised : pc.glyph,
    border: `1px solid ${isMobileStyle ? v2.brand.border : 'rgba(255,255,255,0.08)'}`,
    outline: 'none',
    fontSize: 14,
    color: '#fff',
    fontFamily: neon.font,
  };

  return (
    <div>
      <motion.div
        data-tour="verify-panel"
        variants={fadeUp}
        initial="hidden"
        animate="show"
        style={{
          marginBottom: 16,
          borderRadius: 22,
          padding: 18,
          background: 'linear-gradient(122deg,#182d4d,#101722)',
          border: '1px solid #304564',
          color: '#fff',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <strong style={{ fontSize: 16 }}>
              {v.isComplete ? 'Verification complete' : 'Your progress'}
            </strong>
            <div style={{ fontSize: 13, color: '#d3e1fa', marginTop: 4 }}>
              {v.completedCount} of {v.requiredCount} steps complete
            </div>
          </div>
          <strong style={{ fontSize: 27, color: '#c4ddff' }}>{progressPct}%</strong>
        </div>
        <div
          role="progressbar"
          aria-label="Verification"
          aria-valuenow={progressPct}
          style={{ height: 6, marginTop: 16, background: '#344765', borderRadius: 6 }}
        >
          <div style={{ width: progressPct + '%', height: '100%', background: '#aed2ff', borderRadius: 6 }} />
        </div>
      </motion.div>

      <div data-tour="verify-steps" style={{ display: 'grid', gap: 12 }}>
        {/* Email */}
        <StepShell
          id="email"
          title="Email connection"
          desc={
            v.emailVerified
              ? v.emailLocked
                ? `${v.user?.email} — permanently linked`
                : `${v.user?.email} · ${v.remainingEmailChanges} changes left`
              : `Confirm ${v.user?.email ?? 'your email'} is tied to this account`
          }
          done={v.emailVerified}
        >
          {!v.emailVerified && (
            <PrimaryBtn
              label={busy === 'email-resend' ? 'Sending…' : 'Resend verification email'}
              disabled={busy === 'email-resend'}
              onClick={() =>
                void run(
                  'email-resend',
                  v.resendEmailVerification,
                  'Verification email sent. Check your inbox.',
                )
              }
            />
          )}
          {v.emailVerified && !v.emailLocked && v.remainingEmailChanges > 0 && (
            <div style={{ marginTop: v.emailVerified ? 0 : 12 }}>
              <Field value={newEmail} onChange={setNewEmail} placeholder="New email address" type="email" />
              <PrimaryBtn
                label={busy === 'email-change' ? 'Updating…' : 'Change email'}
                disabled={busy === 'email-change' || !newEmail.trim()}
                onClick={() =>
                  void run(
                    'email-change',
                    () => v.changeEmail(newEmail),
                    'Check both inboxes to confirm the new email.',
                  )
                }
              />
              <p style={{ fontSize: 10, color: '#c1cddd', margin: '8px 0 0' }}>
                After {v.remainingEmailChanges} more change{v.remainingEmailChanges === 1 ? '' : 's'}, email
                will be locked forever.
              </p>
            </div>
          )}
          {v.emailLocked && (
            <p
              style={{
                fontSize: 11,
                color: '#c1cddd',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                margin: 0,
              }}
            >
              <Lock size={14} /> Email cannot be changed on this account.
            </p>
          )}
        </StepShell>

        {/* Country */}
        <StepShell
          id="country"
          title="Country"
          desc={
            countryDoneDesc(v.profile?.country, v.profile?.country_code) ??
            'Select the country you primarily use Arxon from'
          }
          done={Boolean(v.profile?.country_code && v.profile.country_code !== 'XX')}
        >
          <div style={{ position: 'relative' }}>
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              style={{ ...inputStyle, appearance: 'none', paddingRight: 36 }}
            >
              <option value="">Select country</option>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={16}
              style={{
                position: 'absolute',
                right: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#c1cddd',
                pointerEvents: 'none',
              }}
            />
          </div>
          <div style={{ marginTop: 10 }}>
            <PrimaryBtn
              label={busy === 'country' ? 'Saving…' : 'Save country'}
              disabled={!countryCode || busy === 'country'}
              onClick={() => void run('country', () => v.saveCountry(countryCode), 'Country saved.')}
            />
          </div>
        </StepShell>

        {/* Age */}
        <StepShell
          id="age"
          title="Age confirmation"
          desc={v.profile?.age_confirmed_at ? 'Age 18+ confirmed' : 'Confirm you are at least 18.'}
          done={Boolean(v.profile?.age_confirmed_at)}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              cursor: 'pointer',
              marginBottom: 12,
            }}
          >
            <input
              type="checkbox"
              checked={ageChecked}
              onChange={(e) => setAgeChecked(e.target.checked)}
              style={{ marginTop: 3, accentColor: accent }}
            />
            <span style={{ fontSize: 12, color: '#c1cddd', lineHeight: 1.5 }}>
              I confirm that I am at least 18 years old and agree to use Arxon in compliance with local laws.
            </span>
          </label>
          <PrimaryBtn
            label={busy === 'age' ? 'Saving…' : 'Confirm age'}
            disabled={!ageChecked || busy === 'age'}
            onClick={() => void run('age', v.confirmAge, 'Age confirmation saved.')}
          />
        </StepShell>

        <StepShell
          id="wallet"
          title="Connect wallet"
          desc={
            linkedAddress
              ? `Linked ${shortAddress(linkedAddress)}. Same Arxon testnet wallet as mining tasks.`
              : 'Link your Arxon Testnet address.'
          }
          done={Boolean(v.steps.find((s) => s.id === 'wallet')?.done || linkedAddress)}
        >
          <PrimaryBtn
            label="Connect wallet"
            onClick={() => {
              startTestnetConnect('/settings?tab=verification');
              navigate('/mine/connect');
            }}
          />
        </StepShell>
      </div>
    </div>
  );
}

function countryDoneDesc(country: string | null | undefined, code: string | null | undefined) {
  if (!code || code === 'XX') return null;
  return country ? `${country} (${code})` : code;
}

function StepShell({
  id,
  title,
  desc,
  done,
  children,
}: {
  id: keyof typeof STEP_ICONS;
  title: string;
  desc: string;
  done: boolean;
  children?: ReactNode;
}) {
  const Icon = done ? CheckCircle2 : STEP_ICONS[id];
  return (
    <section
      data-tour-priority={!done}
      style={{
        borderRadius: 19,
        padding: 16,
        background: '#10141b',
        border: '1px solid #252d3a',
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: 13,
            color: done ? '#75edbd' : '#b9d6ff',
            background: done ? '#14382f' : '#22334f',
          }}
        >
          <Icon size={18} />
        </span>
        <div style={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            <strong style={{ color: '#f5f8ff', fontSize: 15 }}>{title}</strong>
            {done && <span style={{ fontSize: 12, color: '#75edbd' }}>Done</span>}
          </div>
          <p style={{ margin: '5px 0 0', fontSize: 13, color: '#c1cddd', lineHeight: 1.5 }}>{desc}</p>
        </div>
      </div>
      {!done && children && <div style={{ marginTop: 16 }}>{children}</div>}
    </section>
  );
}
