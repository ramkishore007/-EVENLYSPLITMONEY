import { Bell, Home, MessageCircle, ReceiptText, User, Users, Wallet, type LucideIcon } from 'lucide-react';

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean; tour?: string }

/** Primary destinations – one list drives the mobile bottom bar, tablet rail and desktop sidebar. */
export const PRIMARY_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true, tour: 'nav-home' },
  { to: '/groups', label: 'Groups', icon: Users, tour: 'nav-groups' },
  { to: '/activity', label: 'Activity', icon: ReceiptText, tour: 'nav-activity' },
  { to: '/balances', label: 'Balances', icon: Wallet, tour: 'nav-balances' },
  { to: '/profile', label: 'Profile', icon: User, tour: 'nav-profile' },
];

/** Extra destinations shown in the desktop sidebar (on mobile they live in the header / Profile) */
export const SECONDARY_NAV: NavItem[] = [
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/chats', label: 'Chats', icon: MessageCircle },
];

/** Root tabs: the Android back button exits the app from these instead of navigating back */
export const ROOT_PATHS = PRIMARY_NAV.map((n) => n.to);
