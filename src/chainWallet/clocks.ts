export type TxPhase = 'Processing' | 'Proving' | 'Proved' | 'Submitted' | 'In block' | 'Synced' | 'Sync delayed' | 'Reverted' | 'Unknown';

export type TxClocks = {
  tapAt: number;
  warmWaitMs?: number;
  worker?: {backend?: "native" | "wasm";queueMs:number;setupMs:number;computeMs:number};
  proofStartAt?: number;
  provedAt?: number;
  sentAt?: number;
  inBlockAt?: number;
};

export type TxPhaseFn = (phase: TxPhase, hash?: string) => void;

export function startClocks(): TxClocks {
  return { tapAt: Date.now() };
}

export function stampProved(clocks: TxClocks) {
  clocks.provedAt = Date.now();
}

export function stampSent(clocks: TxClocks) {
  clocks.sentAt = Date.now();
}

export function stampInBlock(clocks: TxClocks) {
  clocks.inBlockAt = Date.now();
}

export function formatClockMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${Math.round(ms / 1000)}s`;
}

/** Proof phase only when a start marker exists. Not mixed with inclusion. */
export function provedText(clocks?: TxClocks | null): string | null {
  if (!clocks?.provedAt) return null;
  return `Proved ${formatClockMs(clocks.provedAt - (clocks.proofStartAt ?? clocks.tapAt))}`;
}

/** Inclusion wait from send accepted. Not mixed with prove. */
export function inBlockText(clocks?: TxClocks | null): string | null {
  if (!clocks?.inBlockAt || !clocks.sentAt) return null;
  return `In block ${formatClockMs(clocks.inBlockAt - clocks.sentAt)}`;
}

export function proveMs(clocks: TxClocks): number | null {
  if (!clocks.provedAt) return null;
  return clocks.provedAt - (clocks.proofStartAt ?? clocks.tapAt);
}

export function includeMs(clocks: TxClocks): number | null {
  if (!clocks.inBlockAt || !clocks.sentAt) return null;
  return clocks.inBlockAt - clocks.sentAt;
}

const LAST_INCLUDE_KEY = 'arxon.lastIncludeMs';
const DEFAULT_INCLUDE_MS = 12_000;

export function rememberIncludeMs(ms: number) {
  if (!Number.isFinite(ms) || ms < 500 || ms > 120_000) return;
  try {
    localStorage.setItem(LAST_INCLUDE_KEY, String(Math.round(ms)));
  } catch {
    /* private mode */
  }
}

/** Expected include wait after submit. Last measured, else two 6s slots. */
export function etaIncludeMs(): number {
  try {
    const n = Number(localStorage.getItem(LAST_INCLUDE_KEY));
    if (Number.isFinite(n) && n >= 1_000 && n <= 60_000) return n;
  } catch {
    /* private mode */
  }
  return DEFAULT_INCLUDE_MS;
}

export function etaSecondsLabel(ms = etaIncludeMs()): string {
  return `${Math.max(1, Math.round(ms / 1000))}s`;
}

export function logTxClocks(kind: string, _hash: string, clocks: TxClocks, status = "unknown") {
  const prove = proveMs(clocks);
  const include = includeMs(clocks);
  console.info('[arxon-tx] ' + JSON.stringify({
    kind,
    status,
    warm_wait_ms: clocks.warmWaitMs ?? null,
    prover: clocks.worker?.backend ?? null,
    worker_queue_ms: clocks.worker?.queueMs ?? null,
    worker_setup_ms: clocks.worker?.setupMs ?? null,
    worker_compute_ms: clocks.worker?.computeMs ?? null,
    prepare_ms: clocks.proofStartAt ? clocks.proofStartAt - clocks.tapAt : null,
    prove_ms: prove,
    submit_ms: clocks.sentAt && clocks.provedAt ? clocks.sentAt - clocks.provedAt : null,
    total_ms: clocks.inBlockAt ? clocks.inBlockAt - clocks.tapAt : null,
    include_ms: include,
    prove: prove == null ? null : formatClockMs(prove),
    include: include == null ? null : formatClockMs(include),
  }));
}

