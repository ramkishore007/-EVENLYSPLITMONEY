import type { ReactNode } from 'react';
import SideNav from '../navigation/SideNav';
import BottomNav from '../navigation/BottomNav';

/**
 * Responsive application frame shared by every signed-in screen.
 *  - Phone: full-width column, header on top, bottom navigation (prototype layout)
 *  - Tablet: icon rail on the left, centred content column
 *  - Desktop: labelled sidebar, wider centred container for multi-column screens
 */
export default function AppShell({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen flex bg-light-surface dark:bg-dark-surface">
      <SideNav />
      <div className="flex-1 min-w-0 flex flex-col">
        {header}
        <div className="flex-1 w-full max-w-md md:max-w-3xl lg:max-w-5xl mx-auto flex flex-col">{children}</div>
        <BottomNav />
      </div>
    </div>
  );
}
