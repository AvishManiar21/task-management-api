'use client';

import { useAuth0 } from '@auth0/auth0-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { RequireSession, useSession } from './Session';

const NAV = [
  { href: '/dashboard/', label: 'Board' },
  { href: '/notifications/', label: 'Notifications' },
  { href: '/profile/', label: 'Profile' },
];

function Nav() {
  const pathname = usePathname();
  const { unread, me } = useSession();
  const { logout } = useAuth0();

  return (
    <header className="sticky top-0 z-20 border-b border-rule bg-paper/90 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-1 px-4 sm:px-6">
        <div className="py-3">
          <Logo href="/dashboard/" />
        </div>
        <nav aria-label="Main" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {NAV.map((item) => {
            const active = pathname === item.href || pathname === item.href.replace(/\/$/, '');
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`relative inline-flex items-center gap-2 whitespace-nowrap px-2 py-3.5 text-sm transition-colors after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:origin-left after:bg-ink after:transition-transform after:duration-300 after:ease-[var(--ease-out-quart)] ${
                  active ? 'font-medium text-ink after:scale-x-100' : 'text-slate-600 after:scale-x-0 hover:text-ink'
                }`}
              >
                {item.label}
                {item.href === '/notifications/' && unread > 0 && (
                  <span className="tabular animate-rise rounded-full bg-brand-600 px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-white">
                    {unread > 99 ? '99+' : unread}
                    <span className="sr-only"> unread</span>
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3 py-3">
          <span className="hidden text-sm text-slate-600 md:inline">{me.name || me.email}</span>
          <button
            type="button"
            onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-ink"
          >
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <RequireSession>
        <Nav />
        <main id="main" className="mx-auto max-w-7xl animate-fade px-4 py-8 sm:px-6 sm:py-10">
          {children}
        </main>
      </RequireSession>
    </div>
  );
}
