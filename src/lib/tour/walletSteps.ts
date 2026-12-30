import type { TourStepConfig } from './steps';
import type { WalletTourStepId } from './walletTourStorage';

export type WalletTourStepConfig = TourStepConfig & {
  id: WalletTourStepId;
  walletScreen?: string;
};

export const WALLET_TOUR_STEPS: WalletTourStepConfig[] = [
  {
    id: 'welcome',
    title: 'Your Arxon wallet',
    message: 'Explore your wallet and try Testnet with tARX.',
    accent: 'hsl(215 55% 62%)',
  },
  {
    id: 'mode-toggle',
    title: 'Wallet or Mining',
    message: 'Switch between wallet and mining from Home.',
    walletScreen: 'home-funded',
    target: 'mode-toggle',
    accent: 'hsl(190 85% 55%)',
    card: 'bottom',
  },
  {
    id: 'wallet-balance',
    title: 'Total balance',
    message: 'Tap your address to copy it.',
    walletScreen: 'home-funded',
    target: 'wallet-balance',
    accent: 'hsl(190 85% 55%)',
    card: 'bottom',
  },
  {
    id: 'wallet-actions',
    title: 'Move funds',
    message: 'Send, deposit or swap from here.',
    walletScreen: 'home-funded',
    target: 'wallet-actions',
    accent: 'hsl(38 90% 55%)',
    card: 'bottom',
  },
  {
    id: 'wallet-tokens',
    title: 'Tokens',
    message: 'Open a token for activity or tap Manage to edit the list.',
    walletScreen: 'home-funded',
    target: 'wallet-tokens',
    accent: 'hsl(215 55% 62%)',
    card: 'top',
  },
  {
    id: 'wallet-tabs',
    title: 'Bottom tabs',
    message: 'Use these tabs to move around your wallet.',
    walletScreen: 'home-funded',
    target: 'wallet-tabs',
    accent: 'hsl(190 85% 55%)',
    card: 'top',
  },
  {
    id: 'wallet-tab-testnet',
    title: 'Open Testnet',
    message: 'Open Testnet for practice transfers with tARX.',
    walletScreen: 'testnet',
    target: 'wallet-tab-Testnet',
    accent: 'hsl(155 50% 52%)',
    card: 'top',
  },
  {
    id: 'testnet-add',
    title: 'Add Arxon Testnet',
    message: 'Add Arxon Testnet to start using tARX.',
    walletScreen: 'testnet',
    target: 'testnet-add',
    accent: 'hsl(155 50% 52%)',
    card: 'bottom',
  },
  {
    id: 'testnet-portfolio',
    title: 'tARX portfolio',
    message: 'Your total includes public and vault balances.',
    walletScreen: 'testnet',
    target: 'testnet-portfolio',
    accent: 'hsl(190 85% 55%)',
    card: 'bottom',
  },
  {
    id: 'testnet-privacy',
    title: 'Shield & private pay',
    message: 'Shield moves funds into your vault. Unshield moves them out.',
    walletScreen: 'testnet',
    target: 'testnet-privacy',
    accent: 'hsl(270 70% 68%)',
    card: 'bottom',
  },
  {
    id: 'testnet-wallets',
    title: 'Public and shielded',
    message: 'Open either balance to see its activity.',
    walletScreen: 'testnet',
    target: 'testnet-wallets',
    accent: 'hsl(215 55% 62%)',
    card: 'bottom',
  },
  {
    id: 'testnet-actions',
    title: 'Send, deposit, faucet',
    message: 'Send or receive tARX, or use the faucet to get more.',
    walletScreen: 'testnet',
    target: 'testnet-actions',
    accent: 'hsl(38 90% 55%)',
    card: 'top',
  },
  {
    id: 'testnet-history',
    title: 'Testnet history',
    message: 'Review transfers and vault activity here.',
    walletScreen: 'testnet',
    target: 'testnet-history',
    accent: 'hsl(155 50% 52%)',
    card: 'top',
  },
  {
    id: 'wallet-account',
    title: 'Account',
    message: 'Manage security, backups and networks here.',
    walletScreen: 'account',
    target: 'wallet-tab-Account',
    accent: 'hsl(215 55% 62%)',
    card: 'top',
  },
];

export function nextWalletTourStepId(
  currentId: WalletTourStepId,
  shouldSkip: (id: WalletTourStepId) => boolean,
): WalletTourStepId | null {
  const idx = WALLET_TOUR_STEPS.findIndex((s) => s.id === currentId);
  for (let i = idx + 1; i < WALLET_TOUR_STEPS.length; i++) {
    const id = WALLET_TOUR_STEPS[i].id;
    if (!shouldSkip(id)) return id;
  }
  return null;
}
