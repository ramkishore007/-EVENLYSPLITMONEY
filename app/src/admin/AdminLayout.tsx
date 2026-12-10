import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BarChart3, Banknote, KeyRound, LayoutDashboard, LogOut, Menu, ReceiptText, ScrollText, ShieldCheck, Users, UsersRound, X } from 'lucide-react';
import { useAdmin } from './AdminAuthContext';
import { ThemeToggle } from '../navigation/Headers';
import { cx, textMain, textMuted } from '../styles/ui';
import logo from '../assets/evenly-logo.png';

const NAV = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, perm: 'stats:read', end: true },
  { to: '/admin/users', label: 'Users', icon: Users, perm: 'users:read' },
  { to: '/admin/groups', label: 'Groups', icon: UsersRound, perm: 'groups:read' },
  { to: '/admin/transactions', label: 'Transactions', icon: ReceiptText, perm: 'transactions:read' },
  { to: '/admin/payouts', label: 'Payouts', icon: Banknote, perm: 'payouts:read' },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3, perm: 'reports:read' },
  { to: '/admin/admins', label: 'Admins', icon: ShieldCheck, perm: 'admins:manage' },
  { to: '/admin/audit', label: 'Audit log', icon: ScrollText, perm: 'audit:read' },
  { to: '/admin/account', label: 'My account', icon: KeyRound, perm: null },
];

/** Admin console frame: sidebar on desktop, slide-over menu on phones. Same EVENLY design tokens. */
export default function AdminLayout() {
  const { admin, can, signOut } = useAdmin();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => !n.perm || can(n.perm));

  const nav = (
    <nav aria-label="Admin" className="flex flex-col gap-1">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)} className={({ isActive }) => cx('min-h-[44px] flex items-center gap-3 rounded-full px-4 font-label text-label-lg', isActive ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low')}>
          <Icon size={18} aria-hidden="true" /> {label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-light-surface dark:bg-dark-surface">
      <aside className="hidden lg:flex sticky top-0 h-screen w-64 shrink-0 flex-col gap-6 px-3 py-6 border-r border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
        <div className="flex items-center gap-3 px-2">
          <img src={logo} alt="" className="w-10 h-10 rounded-md object-cover object-top bg-[#FCFAF6]" />
          <div><p className={cx('font-headline text-title-lg', textMain)}>EVENLY</p><p className={cx('font-mono text-[11px] uppercase tracking-wide', textMuted)}>Admin console</p></div>
        </div>
        {nav}
      </aside>

      {open && (
        <div className="lg:hidden fixed inset-0 z-50 bg-light-scrim/50" onClick={() => setOpen(false)}>
          <div className="w-72 h-full bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="self-end w-11 h-11 flex items-center justify-center"><X size={20} /></button>
            {nav}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-light-surface dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant px-page-margin py-3 pt-[max(0.75rem,env(safe-area-inset-top))] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="lg:hidden w-11 h-11 flex items-center justify-center"><Menu size={20} /></button>
            <span className={cx('font-label text-label-lg', textMain)}>{admin?.name}</span>
            <span className="px-2 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container font-mono text-[11px] uppercase">{admin?.role}</span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle small />
            <button type="button" onClick={async () => { await signOut(); navigate('/admin/login', { replace: true }); }} className="min-h-[44px] px-4 rounded-full inline-flex items-center gap-2 font-label text-label-md border border-light-outline-variant dark:border-dark-outline-variant">
              <LogOut size={16} aria-hidden="true" /> <span className="whitespace-nowrap max-sm:sr-only">Sign out</span>
            </button>
          </div>
        </header>
        <main className="flex-1 w-full max-w-7xl mx-auto px-page-margin py-6 flex flex-col gap-5">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
