import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { supabase } from '@/integrations/supabase/client';
import { cacheGet, cacheSet } from '@/lib/localCache';
import { useAuth } from '@/contexts/AuthContext';
import { formatPoints, sanitizeUserPoints } from '@/lib/formatPoints';

interface UserPoints {
  id: string;
  user_id: string;
  total_points: number;
  daily_streak: number;
  last_checkin_date: string | null;
  mining_points: number;
  task_points: number;
  social_points: number;
  referral_points: number;
  game_points: number;
  referral_bonus_percentage: number; // Boost from referrals only
  x_post_boost_percentage: number; // Boost from X post submissions (social yapping)
}

type PointsContextType = {
  points: UserPoints | null;
  loading: boolean;
  rank: number | null;
  addPoints: (amount: number, type: 'mining' | 'task' | 'social' | 'referral' | 'game', sessionId?: string) => Promise<{ success: boolean; points?: number; error?: string }>;
  refreshPoints: () => Promise<void>;
  triggerConfetti: () => void;
};

const PointsContext = createContext<PointsContextType | undefined>(undefined);

const pointsCacheKey = (userId: string) => `arxon:points:v7:${userId}`;
const rankCacheKey = (userId: string) => `arxon:rank:v3:${userId}`;
const POINTS_CACHE_MAX_AGE_MS = 30_000;

// Rank computation is an expensive global aggregate.
// Under high concurrency, we must NOT run it on every points update.
const RANK_MIN_INTERVAL_MS = 30 * 60_000; // at most once per 30 minutes per user (reduced to save egress)

export const PointsProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();

  const [points, setPoints] = useState<UserPoints | null>(null);
  const [loading, setLoading] = useState(true);
  const [rank, setRank] = useState<number | null>(null);

  const hydratedUserIdRef = useRef<string | null>(null);
  const rankInFlightRef = useRef(false);
  const lastRankAtRef = useRef(0);

  const scope = useMemo(() => ({ revision: 0, fetchId: 0, active: false }), [user?.id]);
  useLayoutEffect(() => {
    scope.active = true;
    rankInFlightRef.current = false;
    lastRankAtRef.current = 0;
    hydratedUserIdRef.current = null;
    setPoints(null);
    setRank(null);
    setLoading(!!user?.id);
    return () => { scope.active = false; scope.revision++; scope.fetchId++; };
  }, [scope, user?.id]);

  const triggerConfetti = useCallback(() => {
    // Wallet and Mining share a WebView. Keep full-screen canvas layers out of it.
    if (document.documentElement.classList.contains('arxon-shell')) return;
    void import('canvas-confetti').then(({ default: confetti }) => {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#6B8CAE', '#8BA4C4', '#A0B8D4', '#C0D0E0'],
      });
    });
  }, []);

  // Calculate user's actual rank using efficient database function
  // This works for ANY number of users (100k+) without row limits
  const calculateRank = useCallback(async () => {
    if (!user || !scope.active) return;

    const now = Date.now();
    if (rankInFlightRef.current) return;
    if (now - lastRankAtRef.current < RANK_MIN_INTERVAL_MS) return;
    rankInFlightRef.current = true;
    lastRankAtRef.current = now;
    
    try {
      // Use the database function that counts users with higher points
      // This bypasses Supabase's default 1000 row limit and works for any user count
      // Use type assertion to avoid schema cache issues in self-hosted deployments
      const { data, error } = await supabase
        .rpc('get_user_rank' as any, { p_user_id: user.id });

      if (error) {
        console.error('Error fetching rank from database function:', error);
        return;
      }

      // The function returns the exact rank (1-indexed)
      const userRank = data as number;
      
      if (scope.active && userRank && userRank > 0) {
        setRank(userRank);
        cacheSet(rankCacheKey(user.id), userRank);
      }
    } catch (error) {
      console.error('Error calculating rank:', error);
      // Keep existing rank on error
    } finally {
      if (scope.active) rankInFlightRef.current = false;
    }
  }, [user, scope]);

  const fetchPoints = useCallback(async () => {
    if (!user || !scope.active) return;
    const request = ++scope.fetchId;
    let revision = ++scope.revision;
    const current = () => scope.active && scope.revision === revision;
    try {
      // Repair pending credits, then publish one authoritative balance.
      for (const rpc of ['credit_my_pending_mining', 'credit_my_pending_tasks']) {
        try { await supabase.rpc(rpc as any); } catch { /* Older servers can omit repair RPCs. */ }
        if (!scope.active || request !== scope.fetchId) return;
      }
      revision = scope.revision;

      const { data: pointsData, error: pointsError } = await supabase
        .from('user_points')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!current()) return;
      if (pointsError) throw pointsError;

      let nextPoints = pointsData ? sanitizeUserPoints(pointsData) as UserPoints : null;

      if (!nextPoints) {
        const { error: ensureError } = await supabase
          .from('user_points')
          .upsert({ user_id: user.id }, { onConflict: 'user_id', ignoreDuplicates: true });

        if (!current()) return;
        if (ensureError) throw ensureError;

        const { data: ensured, error: ensuredError } = await supabase
          .from('user_points')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();

        if (!current()) return;
        if (ensuredError) throw ensuredError;
        nextPoints = ensured ? sanitizeUserPoints(ensured) as UserPoints : null;
      }

      if (nextPoints && nextPoints.user_id !== user.id) return;
      setPoints(nextPoints);
      if (nextPoints) {
        cacheSet(pointsCacheKey(user.id), nextPoints);
      }

      void calculateRank();
    } catch (error) {
      if (current()) console.error('Error fetching points:', error);
    } finally {
      if (current()) setLoading(false);
    }
  }, [user, calculateRank, scope]);

  const addPoints = useCallback(
    async (
      amount: number,
      type: 'mining' | 'task' | 'social' | 'referral' | 'game',
      sessionId?: string
    ): Promise<{ success: boolean; points?: number; error?: string }> => {
      if (!user || !scope.active) return { success: false, error: 'Not authenticated' };

      // Always round up to whole number (tasks allow up to 10k; others capped at 500)
      const maxAmount = type === 'task' ? 10000 : 500;
      const safeAmount = Math.min(Math.max(Math.ceil(amount), 0), maxAmount);
      if (safeAmount <= 0) return { success: false, error: 'Invalid amount' };

      const startingRevision = scope.revision;
      const applyUserPoints = (userPoints: any) => {
        if (!scope.active || userPoints?.user_id !== user.id) return;
        if (startingRevision !== scope.revision) { void fetchPoints(); return; }
        scope.revision++;
        setLoading(false);
        const next = sanitizeUserPoints(userPoints) as UserPoints;
        setPoints(next);
        cacheSet(pointsCacheKey(user.id), next);

        // Rank is derived from total_points; refresh immediately after a claim.
        lastRankAtRef.current = 0;
        void calculateRank();
      };

      const rpcFallback = async (reason?: string) => {
        if (!scope.active) return { success: false, error: "Account changed" };
        try {
          if (type === 'mining') {
            if (sessionId) {
              const { data, error } = await supabase.rpc('end_and_credit_mining_session' as any, {
                p_session_id: sessionId,
              });
              if (error || !data?.success) {
                return { success: false, error: error?.message || data?.error || reason || 'Fallback failed' };
              }
              if (data.user_points) applyUserPoints(data.user_points);
              const pts = Math.max(0, Math.ceil(Number(data.points || 0)));
              if (pts >= 10) triggerConfetti();
              return { success: true, points: pts };
            }

            const { data, error } = await supabase.rpc('credit_my_pending_mining' as any);
            if (error || !data?.success) {
              return { success: false, error: error?.message || data?.error || reason || 'Fallback failed' };
            }
            if (data.user_points) applyUserPoints(data.user_points);
            const pts = Math.max(0, Math.ceil(Number(data.points || 0)));
            if (pts >= 10) triggerConfetti();
            return { success: true, points: pts };
          }

          return { success: false, error: reason || 'Fallback unavailable for this reward type' };
        } catch (err: any) {
          return { success: false, error: err?.message || reason || 'Fallback failed' };
        }
      };

      const invokeAward = async (attempt = 0): Promise<{ data: any; error: any }> => {
        if (!scope.active) return { data: null, error: new Error("Account changed") };
        const { data, error } = await supabase.functions.invoke('award-points', {
          body: { type, amount: safeAmount, session_id: sessionId },
        });
        if ((!error && data?.success) || attempt >= 2) return { data, error };
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        return invokeAward(attempt + 1);
      };

      try {
        const { data, error } = await invokeAward();

        if (error || !data?.success) {
          const fallback = await rpcFallback(error?.message || data?.error);
          if (fallback.success) return fallback;
          return {
            success: false,
            error: fallback.error || error?.message || data?.error || 'Backend error',
          };
        }

        // INSTANT UI UPDATE: apply returned points immediately
        if (data?.userPoints) {
          applyUserPoints(data.userPoints);
        } else {
          // Best-effort sync if the function didn't return the row
          const { data: latest } = await supabase
            .from('user_points')
            .select('*')
            .eq('user_id', user.id)
            .maybeSingle();

          if (latest) applyUserPoints(latest);
        }

        const awardedPoints = Math.ceil(Number(data?.points ?? safeAmount));
        if (awardedPoints >= 10) triggerConfetti();

        return { success: true, points: awardedPoints };
      } catch (err: any) {
        const fallback = await rpcFallback(err?.message);
        if (fallback.success) return fallback;
        return {
          success: false,
          error: fallback.error || err?.message || 'Network error',
        };
      }
    },
    [calculateRank, triggerConfetti, user, scope, fetchPoints]
  );

  // Hydrate instantly from cache on login (so ARX-P shows immediately), then refresh in background
  useEffect(() => {
    const userId = user?.id;

    if (!userId) {
      hydratedUserIdRef.current = null;
      setPoints(null);
      setRank(null);
      setLoading(false);
      return;
    }

    if (hydratedUserIdRef.current !== userId) {
      hydratedUserIdRef.current = userId;

      const cachedPoints = cacheGet<UserPoints | null>(pointsCacheKey(userId), {
        maxAgeMs: POINTS_CACHE_MAX_AGE_MS,
      });
      const cachedRank = cacheGet<number>(rankCacheKey(userId), {
        maxAgeMs: POINTS_CACHE_MAX_AGE_MS,
      });

      if (cachedPoints?.data?.user_id === userId) {
        // Sanitize cached points to ensure whole numbers
        const sanitized = sanitizeUserPoints(cachedPoints.data) as UserPoints;
        setPoints(sanitized);
        setLoading(false);
      }
      
      // Use cached rank as initial value to avoid showing null
      // Will be recalculated fresh after fetchPoints completes
      if (cachedRank?.data && cachedRank.data > 0) {
        setRank(cachedRank.data);
      }
    }

    // Always refresh in background
    void fetchPoints();
  }, [fetchPoints, user?.id]);

  // Refetch when app/tab becomes visible (no Play Store update needed — server is source of truth)
  useEffect(() => {
    if (!user) return;

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchPoints();
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fetchPoints, user]);

  // Single real-time subscription for user_points (consolidated via provider)
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel('user-points-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_points',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (payload.eventType === 'UPDATE' || payload.eventType === 'INSERT') {
            if (!scope.active || (payload.new as UserPoints).user_id !== user.id) return;
            scope.revision++;
            setLoading(false);
            const next = sanitizeUserPoints(payload.new) as UserPoints;
            setPoints(next);
            cacheSet(pointsCacheKey(user.id), next);
            
            // Recalculate rank whenever points change via realtime
            lastRankAtRef.current = 0;
            void calculateRank();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, calculateRank, scope]);

  const value = useMemo<PointsContextType>(
    () => ({
      points,
      loading,
      rank,
      addPoints,
      refreshPoints: fetchPoints,
      triggerConfetti,
    }),
    [addPoints, fetchPoints, loading, points, rank, triggerConfetti]
  );

  return <PointsContext.Provider value={value}>{children}</PointsContext.Provider>;
};

export const usePoints = () => {
  const context = useContext(PointsContext);
  if (context === undefined) {
    throw new Error('usePoints must be used within a PointsProvider');
  }
  return context;
};
