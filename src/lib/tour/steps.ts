import type { TourStepId } from './tourStorage';

export type TourStepConfig = {
  id: string;
  title: string;
  message: string;
  route?: string;
  target?: string;
  accent: string;
  card?: 'top' | 'bottom' | 'auto';
};

/** Mining home → tasks → wallet → tabs (Arena, Ranks, Refer, Nexus, Profile) → verify. */
export const TOUR_STEPS: (TourStepConfig & {id: TourStepId})[] = [
  {
    id: 'welcome',
    title: 'Welcome to Arxon',
    message: 'Explore mining, tasks and your account.',
    accent: 'hsl(215 55% 62%)',
  },
  {
    id: 'home-balance',
    title: 'Your ARX-P',
    message: 'See the ARX-P you’ve earned across Arxon.',
    route: '/mine',
    target: 'home-balance',
    accent: 'hsl(190 85% 55%)',
    card: 'bottom',
  },
  {
    id: 'mining',
    title: 'Start mining',
    message: 'Tap the ring to start. Claim points when the session ends.',
    route: '/mine',
    target: 'mining-start',
    accent: 'hsl(190 85% 55%)',
    card: 'bottom',
  },
  {
    id: 'home-actions',
    title: 'Home shortcuts',
    message: 'Open tasks, rankings, referrals or Nexus here.',
    route: '/mine',
    target: 'home-actions',
    accent: 'hsl(38 90% 55%)',
    card: 'bottom',
  },
  {
    id: 'nav-bar',
    title: 'Bottom tabs',
    message: 'Switch between Home, Arena, Ranks and Profile.',
    route: '/mine',
    target: 'nav-bar',
    accent: 'hsl(190 85% 55%)',
    card: 'top',
  },
  {
    id: 'tasks',
    title: 'Daily check-in',
    message: 'Check in daily to keep your streak and boost your rate.',
    route: '/tasks',
    target: 'tasks-claim',
    accent: 'hsl(38 90% 55%)',
    card: 'bottom',
  },
  {
    id: 'tasks-list',
    title: 'Missions',
    message: 'Filter missions by status and claim completed tasks.',
    route: '/tasks',
    target: 'tasks-list',
    accent: 'hsl(38 90% 55%)',
    card: 'top',
  },
  {
    id: 'mine-testnet',
    title: 'Testnet tab',
    message: 'Tap Testnet to link your wallet and track tasks.',
    route: '/mine',
    target: 'mine-testnet',
    accent: 'hsl(215 55% 62%)',
    card: 'bottom',
  },
  {
    id: 'wallet',
    title: 'Connect wallet',
    message: 'Only transactions from your linked wallet count.',
    route: '/mine',
    target: 'wallet-connect',
    accent: 'hsl(215 55% 62%)',
    card: 'bottom',
  },
  {
    id: 'arena',
    title: 'Arena',
    message: 'Browse battles, standings and your stakes.',
    route: '/arena',
    target: 'arena-hub',
    accent: 'hsl(270 70% 68%)',
    card: 'bottom',
  },
  {
    id: 'ranks',
    title: 'Ranks',
    message: 'See your points and global rank.',
    route: '/leaderboard',
    target: 'ranks-you',
    accent: 'hsl(38 90% 55%)',
    card: 'bottom',
  },
  {
    id: 'refer',
    title: 'Refer friends',
    message: 'Share your code or copy your referral link.',
    route: '/referrals',
    target: 'refer-code',
    accent: 'hsl(155 50% 52%)',
    card: 'bottom',
  },
  {
    id: 'nexus',
    title: 'Nexus',
    message: 'Enter a recipient and amount to review a transfer.',
    route: '/nexus',
    target: 'nexus-send',
    accent: 'hsl(190 85% 55%)',
    card: 'top',
  },
  {
    id: 'profile',
    title: 'Profile',
    message: 'Manage your account and open Settings to verify.',
    route: '/profile',
    target: 'profile-account',
    accent: 'hsl(215 55% 62%)',
    card: 'top',
  },
  {
    id: 'verify',
    title: 'Verification',
    message: 'See how many checks you’ve completed.',
    route: '/settings?tab=verification',
    target: 'verify-panel',
    accent: 'hsl(155 50% 52%)',
    card: 'bottom',
  },
  {
    id: 'verify-steps',
    title: 'Finish all four',
    message: 'Verify email, country and age, then link your wallet.',
    route: '/settings?tab=verification',
    target: 'verify-steps',
    accent: 'hsl(155 50% 52%)',
    card: 'top',
  },
];

export function tourTargetSelector(target?: string) {
  return target ? `[data-tour="${target}"]` : null;
}

export function nextTourStepId(
  currentId: TourStepId,
  shouldSkip: (id: TourStepId) => boolean,
): TourStepId | null {
  const idx = TOUR_STEPS.findIndex((s) => s.id === currentId);
  for (let i = idx + 1; i < TOUR_STEPS.length; i++) {
    const id = TOUR_STEPS[i].id;
    if (!shouldSkip(id)) return id;
  }
  return null;
}
