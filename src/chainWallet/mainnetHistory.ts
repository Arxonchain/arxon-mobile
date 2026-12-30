import type { ActivityItem } from './activity';
import { SOL_USDC, SOL_USDT, solanaRpc } from './solanaSend';
import { USDC_ETH, USDT_ETH } from './networks';

type SolSig = { signature: string; err?: unknown; blockTime?: number | null };
type SolTx = {
  blockTime?: number | null;
  meta?: {
    err?: unknown;
    fee?: number;
    preBalances?: number[];
    postBalances?: number[];
    preTokenBalances?: SolTokBal[];
    postTokenBalances?: SolTokBal[];
    loadedAddresses?: { writable?: string[]; readonly?: string[] };
  };
  transaction?: { message?: { accountKeys?: (string | { pubkey?: string })[] } };
};
type SolTokBal = { accountIndex: number; mint: string; owner?: string; uiTokenAmount?: { uiAmount?: number | null; amount?: string } };

type BtcIo = { scriptpubkey_address?: string; value?: number };
type BtcTx = {
  txid: string;
  status?: { block_time?: number };
  vin?: { prevout?: BtcIo }[];
  vout?: BtcIo[];
};

type EthTx = {
  hash?: string;
  timestamp?: string;
  value?: string;
  from?: { hash?: string } | string;
  to?: { hash?: string } | string;
};
type EthTok = {
  tx_hash?: string;
  timestamp?: string;
  from?: { hash?: string } | string;
  to?: { hash?: string } | string;
  token?: { address?: string; symbol?: string };
  total?: { value?: string; decimals?: string };
};

function abortAfter(ms: number) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return { signal: ctrl.signal, cancel: () => clearTimeout(t) };
}

async function getJson<T>(url: string, timeout = 12000): Promise<T | null> {
  const wait = abortAfter(timeout);
  try {
    const res = await fetch(url, { headers: { accept: 'application/json' }, signal: wait.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    wait.cancel();
  }
}

function addrOf(row?: { hash?: string } | string | null) {
  if (!row) return '';
  return (typeof row === 'string' ? row : row.hash || '').toLowerCase();
}

function keyOf(row: string | { pubkey?: string }) {
  return typeof row === 'string' ? row : row.pubkey || '';
}

export function solDelta(owner: string, tx: SolTx): { signed: number; party: string; token: string; amount: string } | null {
  const keys = [
    ...(tx.transaction?.message?.accountKeys ?? []).map(keyOf),
    ...(tx.meta?.loadedAddresses?.writable ?? []),
    ...(tx.meta?.loadedAddresses?.readonly ?? []),
  ];
  const idx = keys.findIndex((key) => key === owner);
  const party = keys.find((key) => key && key !== owner) || owner;
  const preTok = (tx.meta?.preTokenBalances ?? []).filter((row) => row.owner === owner);
  const postTok = (tx.meta?.postTokenBalances ?? []).filter((row) => row.owner === owner);
  const mints = new Set([...preTok, ...postTok].map((row) => row.mint));
  for (const mint of mints) {
    const token = mint === SOL_USDT ? 'USDT' : mint === SOL_USDC ? 'USDC' : '';
    if (!token) continue;
    const before = Number(preTok.find((row) => row.mint === mint)?.uiTokenAmount?.uiAmount ?? 0);
    const after = Number(postTok.find((row) => row.mint === mint)?.uiTokenAmount?.uiAmount ?? 0);
    const delta = after - before;
    if (!delta) continue;
    return { signed: delta, party, token, amount: String(Math.abs(delta)) };
  }
  if (idx < 0) return null;
  const lamports = (tx.meta?.postBalances?.[idx] ?? 0) - (tx.meta?.preBalances?.[idx] ?? 0);
  if (!lamports) return null;
  return { signed: lamports, party, token: 'SOL', amount: (Math.abs(lamports) / 1e9).toString() };
}

export function btcDelta(owner: string, tx: BtcTx): { sats: number; party: string } | null {
  const mine = owner.toLowerCase();
  const incoming = (tx.vout ?? []).filter((row) => (row.scriptpubkey_address || '').toLowerCase() === mine).reduce((s, row) => s + (row.value || 0), 0);
  const outgoing = (tx.vin ?? []).filter((row) => (row.prevout?.scriptpubkey_address || '').toLowerCase() === mine).reduce((s, row) => s + (row.prevout?.value || 0), 0);
  const sats = incoming - outgoing;
  if (!sats) return null;
  const party =
    (sats > 0
      ? tx.vin?.find((row) => (row.prevout?.scriptpubkey_address || '').toLowerCase() !== mine)?.prevout?.scriptpubkey_address
      : tx.vout?.find((row) => (row.scriptpubkey_address || '').toLowerCase() !== mine)?.scriptpubkey_address) || owner;
  return { sats, party };
}

async function fetchSol(owner: string): Promise<ActivityItem[]> {
  if (!owner) return [];
  const sigs = (await solanaRpc<SolSig[]>('getSignaturesForAddress', [owner, { limit: 30 }]).catch((): SolSig[] => [])).filter(
    (row) => row?.signature && !row.err,
  );
  const fetched = await Promise.all(
    sigs.slice(0, 20).map(async (row) => {
      const tx = await solanaRpc<SolTx | null>('getTransaction', [
        row.signature,
        { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' },
      ]).catch(() => null);
      return { row, tx };
    }),
  );
  const out: ActivityItem[] = [];
  for (const { row, tx } of fetched) {
    if (!tx?.meta || tx.meta.err) continue;
    const delta = solDelta(owner, tx);
    if (!delta) continue;
    const inbound = delta.signed > 0;
    const at = (row.blockTime || tx.blockTime || 0) * 1000;
    if (!at) continue;
    out.push({
      hash: row.signature,
      kind: inbound ? 'receive' : 'transfer',
      from: inbound ? delta.party : owner,
      to: inbound ? owner : delta.party,
      amount: delta.amount,
      maskBits: 0,
      at,
      token: delta.token,
      network: 'solana',
    });
  }
  return out;
}

async function fetchBtc(owner: string): Promise<ActivityItem[]> {
  if (!owner) return [];
  const txs =
    (await getJson<BtcTx[]>(`https://blockstream.info/api/address/${encodeURIComponent(owner)}/txs`)) ||
    (await getJson<BtcTx[]>(`https://mempool.space/api/address/${encodeURIComponent(owner)}/txs`)) ||
    [];
  const out: ActivityItem[] = [];
  for (const tx of txs.slice(0, 30)) {
    const delta = btcDelta(owner, tx);
    if (!delta || !tx.txid) continue;
    const inbound = delta.sats > 0;
    out.push({
      hash: tx.txid,
      kind: inbound ? 'receive' : 'transfer',
      from: inbound ? delta.party : owner,
      to: inbound ? owner : delta.party,
      amount: (Math.abs(delta.sats) / 1e8).toString(),
      maskBits: 0,
      at: (tx.status?.block_time || Math.floor(Date.now() / 1000)) * 1000,
      token: 'BTC',
      network: 'bitcoin',
    });
  }
  return out;
}

async function fetchEth(owner: string): Promise<ActivityItem[]> {
  if (!owner) return [];
  const want = owner.toLowerCase();
  const native = await getJson<{ items?: EthTx[] }>(`https://eth.blockscout.com/api/v2/addresses/${owner}/transactions`);
  const tokens = await getJson<{ items?: EthTok[] }>(`https://eth.blockscout.com/api/v2/addresses/${owner}/token-transfers?type=ERC-20`);
  const out: ActivityItem[] = [];
  for (const tx of native?.items ?? []) {
    if (!tx.hash) continue;
    const from = addrOf(tx.from);
    const to = addrOf(tx.to);
    const inbound = to === want && from !== want;
    const value = Number(tx.value || '0') / 1e18;
    if (!value) continue;
    out.push({
      hash: tx.hash,
      kind: inbound ? 'receive' : 'transfer',
      from: inbound ? from : owner,
      to: inbound ? owner : to || owner,
      amount: value ? String(value) : '',
      maskBits: 0,
      at: tx.timestamp ? Date.parse(tx.timestamp) : Date.now(),
      token: 'ETH',
      network: 'ethereum',
    });
  }
  for (const tx of tokens?.items ?? []) {
    if (!tx.tx_hash) continue;
    const mint = (tx.token?.address || '').toLowerCase();
    const token = mint === USDT_ETH.toLowerCase() ? 'USDT' : mint === USDC_ETH.toLowerCase() ? 'USDC' : (tx.token?.symbol || '').toUpperCase();
    if (token !== 'USDT' && token !== 'USDC') continue;
    const from = addrOf(tx.from);
    const to = addrOf(tx.to);
    const inbound = to === want && from !== want;
    const decimals = Number(tx.total?.decimals || 6);
    const raw = BigInt(tx.total?.value || '0');
    const amount = Number(raw) / 10 ** decimals;
    out.push({
      hash: tx.tx_hash,
      kind: inbound ? 'receive' : 'transfer',
      from: inbound ? from : owner,
      to: inbound ? owner : to || owner,
      amount: amount ? String(amount) : '',
      maskBits: 0,
      at: tx.timestamp ? Date.parse(tx.timestamp) : Date.now(),
      token,
      network: 'ethereum',
    });
  }
  return out;
}

export async function fetchMainnetActivity(addrs: { eth?: string | null; sol?: string | null; btc?: string | null }): Promise<ActivityItem[]> {
  const rows = await Promise.all([
    addrs.sol ? fetchSol(addrs.sol).catch(() => []) : Promise.resolve([]),
    addrs.btc ? fetchBtc(addrs.btc).catch(() => []) : Promise.resolve([]),
    addrs.eth ? fetchEth(addrs.eth).catch(() => []) : Promise.resolve([]),
  ]);
  return rows.flat().filter((row) => row.hash && Number.isFinite(row.at) && row.at > 0);
}

export function activityMatchesToken(token: string, row: { token?: string; network?: string }) {
  const want = token.trim().toUpperCase();
  const have = (row.token || '').toUpperCase();
  if (want === 'SOL') return have === 'SOL' || (row.network === 'solana' && have !== 'USDT' && have !== 'USDC');
  if (want === 'BTC') return have === 'BTC' || row.network === 'bitcoin';
  if (want === 'ETH') return have === 'ETH' || (row.network === 'ethereum' && have !== 'USDT' && have !== 'USDC');
  if (want === 'USDT') return have === 'USDT';
  if (want === 'USDC') return have === 'USDC';
  if (want === 'TARX' || want === 'ARX' || want === 'ARXT') return have === 'TARX' || have === 'ARX' || have === 'ARXT' || !have;
  return have === want;
}
