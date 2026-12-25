'use client';

import { useAuth0 } from '@auth0/auth0-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { RequireSession, useSession } from './Session';

const NAV = [
  { href: '/dashboard/', label: 'Board' },
  { href: '/team/', label: 'Team' },
  { href: '/activity/', label: 'Activity' },
  { href: '/notifications/', label: 'Notifications' },
  { href: '/profile/', label: 'Profile' },
];

function Nav() {
  const pathname = usePathname();
  const { unread, me, workspaces, workspace, switchWorkspace, invites } = useSession();
  const { logout } = useAuth0();

  return (
    <header className="sticky top-0 z-20 border-b border-rule bg-paper/90 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-1 px-4 sm:px-6">
        <div className="flex items-center gap-3 py-3">
          <Logo href="/dashboard/" />
          {workspaces.length > 0 && workspace && (
            <>
              <span aria-hidden="true" className="text-slate-300">/</span>
              {workspaces.length === 1 ? (
                <span className="max-w-[12rem] truncate text-sm font-medium">{workspace.name}</span>
              ) : (
                <label className="relative">
                  <span className="sr-only">Team</span>
                  <select
                    value={workspace.id}
                    onChange={(e) => switchWorkspace(e.target.value)}
                    className="max-w-[12rem] cursor-pointer appearance-none truncate rounded-md bg-transparent py-1 pl-2 pr-6 text-sm font-medium hover:bg-slate-200/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                  >
                    {workspaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                  <span aria-hidden="true" className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
                    ▾
                  </span>
                </label>
              )}
            </>
          )}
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
                {item.href === '/team/' && invites.length > 0 && (
                  <span className="tabular animate-rise rounded-full bg-brand-600 px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-white">
                    {invites.length}
                    <span className="sr-only"> pending {invites.length === 1 ? 'invite' : 'invites'}</span>
                  </span>
                )}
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
