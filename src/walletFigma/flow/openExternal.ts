import { Capacitor } from '@capacitor/core';
import { NETWORKS, type WalletNetworkId } from '@/chainWallet/networks';

export const HELP_URL = 'https://arxonchain.xyz';
export const TERMS_URL = 'https://arxonchain.xyz/terms';
export const PRIVACY_URL = 'https://arxonchain.xyz/privacy';
export const SUPPORT_EMAIL = 'team@arxonchain.org';
export const WEB_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined)?.trim() || '1.0.0';

export async function appVersion() {
  try {
    if (Capacitor.isNativePlatform()) {
      const { App } = await import('@capacitor/app');
      const info = await App.getInfo();
      return info.version || WEB_VERSION;
    }
  } catch {
    /* web build */
  }
  return WEB_VERSION;
}

/** Open http(s) inside Arxon. Never send the user out to Chrome. */
export async function openExternal(url: string) {
  const { openInAppBrowse } = await import('./inAppBrowse');
  openInAppBrowse(url);
}

export function explorerTxUrl(hash: string, network: WalletNetworkId) {
  if (network === 'arxon') return `https://scan.arxonchain.org/#/tx/${encodeURIComponent(hash.trim())}`;
  return `${NETWORKS[network].explorer.replace(/\/$/, '')}/tx/${hash}`;
}

export function txExplorerUrl(hash: string, network?: string) {
  if (network === 'solana') return `https://solscan.io/tx/${hash}`;
  if (network === 'bitcoin') return `https://mempool.space/tx/${hash}`;
  if (network === 'ethereum') return explorerTxUrl(hash, 'ethereum');
  return explorerTxUrl(hash, 'arxon');
}
