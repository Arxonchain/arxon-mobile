import type { TxPhase } from './clocks';

export const vaultLabels: Record<TxPhase, string> = {
  Processing: 'Preparing wallet',
  Proving: 'Generating proof',
  Proved: 'Submitting transaction',
  Submitted: 'Awaiting confirmation',
  'In block': 'Updating wallet',
  Synced: 'Confirmed',
  'Sync delayed': 'Confirmed',
  Reverted: 'Transaction failed',
  Unknown: 'Confirmation pending',
};

export function vaultProgress(stage: TxPhase, hash?: string) {
  const phase = stage === 'Reverted' ? 'error' :
    stage === 'Synced' || stage === 'Sync delayed' ? 'done' : 'processing';
  const detail = stage === 'Unknown' ? 'Check History before sending again. Do not resend while confirmation is pending.' :
    stage === 'Sync delayed' ? 'Confirmed on-chain. Reopen the wallet to refresh your balance. Do not resend.' :
    stage === 'Reverted' ? 'The network rejected this transaction.' : undefined;
  return { phase, stage, hash, detail } as const;
}
