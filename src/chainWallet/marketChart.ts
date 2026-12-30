import { cacheGet, cacheSet } from '@/lib/localCache';
import { CG_IDS, type PricedSymbol } from './prices';

export type ChartRange = '1H' | '1D' | '1W' | '1M' | '1Y' | 'All';

export type ChartPoint = { t: number; p: number };

export const CHART_RANGES: ChartRange[] = ['1H', '1D', '1W', '1M', '1Y', 'All'];

const RANGE_DAYS: Record<ChartRange, string> = {
  '1H': '1',
  '1D': '1',
  '1W': '7',
  '1M': '30',
  '1Y': '365',
  All: 'max',
};

export const RANGE_SUFFIX: Record<ChartRange, string> = {
  '1H': '1H',
  '1D': 'Today',
  '1W': '1W',
  '1M': '1M',
  '1Y': '1Y',
  All: 'All',
};

const CHART_TTL_MS = 55_000;
const MAX_POINTS = 72;

export function pricedChartSymbol(raw: string | undefined | null): PricedSymbol | null {
  if (!raw) return null;
  const key = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (key === 'ETH') return 'ETH';
  if (key === 'BTC') return 'BTC';
  if (key === 'SOL') return 'SOL';
  if (key === 'USDT') return 'USDT';
  if (key === 'USDC') return 'USDC';
  return null;
}

export function downsample(points: ChartPoint[], max = MAX_POINTS): ChartPoint[] {
  if (points.length <= max) return points;
  const last = points.length - 1;
  const step = last / (max - 1);
  const out: ChartPoint[] = [];
  for (let i = 0; i < max; i += 1) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

export function changeFromPoints(points: ChartPoint[]): number | null {
  if (points.length < 2) return null;
  const start = points[0].p;
  const end = points[points.length - 1].p;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === 0) return null;
  return ((end - start) / start) * 100;
}

const requests = new Map<string, Promise<ChartPoint[]>>();

async function history(id: string, days: string) {
  const key = `arxon.chart.v2.${id}.${days}`;
  const hit = cacheGet<ChartPoint[]>(key, { maxAgeMs: CHART_TTL_MS });
  if (hit?.data?.length && hit.data.length >= 2) return hit.data;
  const pending = requests.get(key);
  if (pending) return pending;
  const request = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      const url = `https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=${days}`;
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('Price history unavailable');
      const json = await res.json() as { prices?: [number,number][] };
      const data = (json.prices ?? []).map(([t,p]) => ({ t:Number(t), p:Number(p) }))
        .filter(pt => Number.isFinite(pt.t) && Number.isFinite(pt.p) && pt.p > 0)
        .sort((a,b) => a.t-b.t);
      if (data.length < 2) throw new Error('Insufficient price history');
      cacheSet(key,data);
      return data;
    } finally { clearTimeout(timeout); }
  })();
  requests.set(key,request);
  try { return await request; } finally { requests.delete(key); }
}

const pendingSeries=new Map<string,Promise<ChartPoint[]>>();
function windowPoints(raw: ChartPoint[],range:ChartRange){
  const now=Date.now();
  const span=range==='1H'?3600000:range==='All'?Infinity:Number(RANGE_DAYS[range])*86400000;
  const byTime=new Map<number,number>();
  for(const pt of raw)if(Number.isFinite(pt.t)&&pt.t>0&&pt.t>=now-span&&pt.t<=now+60000&&Number.isFinite(pt.p)&&pt.p>0)byTime.set(pt.t,pt.p);
  const points=Array.from(byTime,([t,p])=>({t,p})).sort((a,b)=>a.t-b.t);
  if(points.length<2 || (range!=='All' && points[points.length-1].t-points[0].t<span*.75))throw Error('Incomplete chart interval');
  return downsample(points);
}
export function loadMarketChart(symbol:PricedSymbol,range:ChartRange):Promise<ChartPoint[]>{
  const key=symbol+':'+range;
  const existing=pendingSeries.get(key);
  if(existing)return existing;
  const cg=()=>history(CG_IDS[symbol],RANGE_DAYS[range]);
  const candles=()=>exchangeHistory(symbol,range);
  const [primary,secondary]=range==='1D'?[cg,candles]:[candles,cg];
  const request=primary().then(raw=>windowPoints(raw,range))
    .catch(()=>secondary().then(raw=>windowPoints(raw,range)))
    .finally(()=>pendingSeries.delete(key));
  pendingSeries.set(key,request);
  return request;
}

// Fall back to USD candle closes. Each interval fits the exchange's history window.
async function exchangeHistory(symbol: PricedSymbol, range: ChartRange): Promise<ChartPoint[]> {
  const interval = { '1H':1, '1D':5, '1W':30, '1M':240, '1Y':1440, All:21600 }[range];
  const pair = (symbol === 'BTC' ? 'XBT' : symbol) + 'USD';
  const key = `arxon.ohlc.${pair}.${interval}`;
  const hit = cacheGet<ChartPoint[]>(key, {maxAgeMs:CHART_TTL_MS});
  if (hit?.data?.length) return hit.data;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(),6500);
  try {
    const res = await fetch(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${interval}`,
      {signal:controller.signal, cache:'no-store'});
    if (!res.ok) throw new Error('Chart unavailable');
    const json = await res.json() as { result?: Record<string,unknown> };
    const rows = Object.values(json.result ?? {}).find(Array.isArray);
    if (!Array.isArray(rows)) throw new Error('No candles');
    const points = rows.map(row => ({ t:Number(row[0])*1000, p:Number(row[4]) }))
      .filter(pt => Number.isFinite(pt.t) && Number.isFinite(pt.p) && pt.p>0);
    if (points.length < 2) throw new Error('No history');
    cacheSet(key,points);
    return points;
  } finally { clearTimeout(timer); }
}
