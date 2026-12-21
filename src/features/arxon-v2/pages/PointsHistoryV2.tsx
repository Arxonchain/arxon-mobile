import { useCallback, useEffect, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { usePullRefresh } from '@/walletFigma/flow/pullRefresh';
import { MineLoad } from '../components/MineLoad';
import { V2Page } from '../design/Kit';
import {
  EmptyCopy,
  GlassSheet,
  pc,
  ProfileHead,
  TokenRow,
} from '../design/ProfileChrome';

interface LedgerEntry {
  id: string;
  amount: number;
  balance_after: number | null;
  category: string;
  description: string;
  created_at: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  mining: 'Mining',
  task: 'Task',
  social: 'Social',
  referral: 'Referral',
  checkin: 'Check-in',
  campaign: 'Campaign',
  arena_stake: 'Arena stake',
  arena_reward: 'Arena win',
  nexus_send: 'Nexus send',
  nexus_receive: 'Nexus receive',
  nexus_bonus: 'Nexus bonus',
  restoration: 'Restored',
  game: 'Game',
  dice_stake: 'Dice stake',
  dice_win: 'Dice win',
  dice_free_roll: 'Dice free roll',
  dice_refund: 'Dice refund',
};

const filters = ['All', 'Credits', 'Deductions', 'Mining', 'Rewards', 'Referrals', 'Nexus', 'Arena', 'Other'];
function pointsGroup(category: string) {
  if (category === 'mining') return 'Mining';
  if (category === 'referral') return 'Referrals';
  if (['task','checkin','campaign','social'].includes(category)) return 'Rewards';
  if (category?.startsWith('arena_')) return 'Arena';
  if (category?.startsWith('nexus_')) return 'Nexus';
  return 'Other';
}
function matchesPoints(entry: LedgerEntry, filter: string) {
  if (filter === 'All') return true;
  if (filter === 'Credits') return entry.amount > 0;
  if (filter === 'Deductions') return entry.amount < 0;
  return pointsGroup(entry.category) === filter;
}
function points(value: number) {
  return value.toLocaleString(undefined, {maximumFractionDigits: 8});
}

function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function PointsHistoryV2() {
  const { user } = useAuth();
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [filter, setFilter] = useState('All');
  const [failed, setFailed] = useState(false);
  const visible = entries.filter(entry => matchesPoints(entry,filter));
  const [loading, setLoading] = useState(true);

  const fetchHistory = useCallback(async (silent = false) => {
    if (!user) return;
    if (!silent) setLoading(true);
    try {
      const { data, error } = await supabase
        .from('points_ledger' as any)
        .select('id, amount, balance_after, category, description, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw error;
      setFailed(false);
      setEntries(
        (data || []).map((row: any) => ({
          id: row.id,
          amount: Number(row.amount),
          balance_after: row.balance_after != null ? Number(row.balance_after) : null,
          category: row.category,
          description: row.description,
          created_at: row.created_at,
        }))
      );
    } catch (err) {
      setFailed(true);
      console.error('Failed to load points history:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { void fetchHistory(true); }, [fetchHistory]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`points-ledger-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'points_ledger', filter: `user_id=eq.${user.id}` },
        () => { void fetchHistory(); }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchHistory, user]);

  const pull = usePullRefresh(() => fetchHistory(true), { threshold: 28 });

  return (
    <V2Page pull={pull}>
      <ProfileHead
        title="Points history"
        subtitle="Latest 100 entries · ARX-P"
      />
      <div style={{ padding: '0 16px 12px' }}>
        <div role="group" aria-label="Filter points" style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '4px 0 14px' }}>
          {filters.map(name => (
            <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}
              style={{ flexShrink: 0, padding: '0 15px', minHeight: 40, borderRadius: 22, border: '1px solid #29292b',
                background: filter === name ? '#accafe' : '#0b0b0c', color: filter === name ? '#050505' : '#fff', fontFamily: 'inherit', fontWeight: 600 }}>
              {name}
            </button>
          ))}
        </div>
        <MineLoad waiting={loading} extra={pull.busy} kind="rows" rowCount={6} radius={22}>
          {failed ? (
            <GlassSheet>
              <EmptyCopy title="Couldn’t load points" body="Check your connection and try again." />
              <button type="button" style={{ width: '100%', minHeight: 44, background: '#accafe', color: '#050505', border: 0, borderRadius: 16 }} onClick={() => void fetchHistory()}>Retry</button>
            </GlassSheet>
          ) : visible.length === 0 && entries.length > 0 ? (
            <GlassSheet><EmptyCopy title="No matching entries" body="Select All to see recent activity." /></GlassSheet>
          ) : entries.length === 0 ? (
            <GlassSheet>
              <EmptyCopy title="No history yet" body="Complete tasks, mine, or use Nexus and activity will show here." />
            </GlassSheet>
          ) : (
            <GlassSheet title={`${visible.length} of ${entries.length} entries`}>
              {visible.map((entry) => {
                const credit = entry.amount > 0;
                const label = CATEGORY_LABELS[entry.category] || entry.category;
                return (
                  <TokenRow
                    key={entry.id}
                    wrap
                    icon={credit ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                    glyphBg={credit ? 'rgba(61,220,132,0.22)' : 'rgba(242,82,82,0.22)'}
                    title={entry.description?.replace(/\s*\([+-]?[\d,.]+\s*ARX-P\)\s*$/i, '').trim() || label}
                    sub={`${label} · ${relTime(entry.created_at)}${entry.balance_after != null ? ` · Balance ${points(entry.balance_after)} ARX-P` : ''}`}
                    trailing={
                      <span style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: credit ? pc.good : pc.danger,
                        flexShrink: 0,
                        fontVariantNumeric: 'tabular-nums',
                      }}>
                        {credit ? '+' : ''}{points(entry.amount)}
                      </span>
                    }
                  />
                );
              })}
            </GlassSheet>
          )}
        </MineLoad>
      </div>
    </V2Page>
  );
}
