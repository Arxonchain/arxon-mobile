import { useCallback, useEffect, useState } from 'react';
import { changeFromPoints, loadMarketChart, type ChartPoint, type ChartRange } from '@/chainWallet/marketChart';
import type { PricedSymbol } from '@/chainWallet/prices';

type Series = { key: string; points: ChartPoint[]; error: string | null };

export function useMarketChart(symbol: PricedSymbol | null, range: ChartRange) {
  const [attempt,reload]=useState(0);
  const retry=useCallback(()=>{setSeries(null);reload(n=>n+1)},[]);
  const key = symbol + ':' + range;
  const [series, setSeries] = useState<Series | null>(null);
  useEffect(() => {
    if (!symbol) return;
    let alive = true;
    let pending = false;
    const refresh = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const points = await loadMarketChart(symbol, range);
        if (alive) setSeries({ key, points, error: null });
      } catch {
        if (alive) setSeries(old=>({key,points:old?.key===key?old.points:[],error:'Price history unavailable'}));
      } finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange',refresh);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  }, [key, symbol, range, attempt]);
  const current = series?.key === key ? series : null;
  const points = current?.points ?? [];
  return { retry, points, loading: !!symbol && !current, error: current?.error ?? null, change: changeFromPoints(points) };
}
