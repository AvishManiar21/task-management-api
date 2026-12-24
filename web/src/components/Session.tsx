'use client';

import { useAuth0 } from '@auth0/auth0-react';
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError } from '@/lib/api';
import type { Viewer } from '@/lib/permissions';
import type { User } from '@/lib/types';
import { useServerWake } from '@/hooks/useServerWake';
import { useApi } from './Providers';
import { Logo } from './Logo';
import { WakingPanel } from './ServerStatus';
import { Alert } from './ui/Alert';
import { Button, Spinner } from './ui/Button';

interface SessionValue {
  me: User;
  roles: string[] | null;
  viewer: Viewer;
  users: User[];
  userById: (id: string | null | undefined) => User | undefined;
  unread: number;
  refreshUnread: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside <RequireSession>');
  return value;
}

type LoadState = { status: 'loading' } | { status: 'error'; error: ApiError } | { status: 'ready'; me: User; roles: string[] | null; users: User[] };

/**
 * Gate for signed-in pages: waits for the API to wake, checks the Auth0 session,
 * then loads the API's own profile for the user.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated, loginWithRedirect, logout, error: authError } = useAuth0();
  const api = useApi();
  const server = useServerWake();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [unread, setUnread] = useState(0);
  const [attempt, setAttempt] = useState(0);

  const ready = server.state === 'ready' && isAuthenticated;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await api.me();
        const [roles, users] = await Promise.all([
          api.userRoles(me.id).then((list) => list.map((role) => role.name)).catch(() => null),
          api.searchUsers().catch(() => [] as User[]),
        ]);
        if (!cancelled) setLoad({ status: 'ready', me, roles, users });
      } catch (err) {
        if (!cancelled) setLoad({ status: 'error', error: err instanceof ApiError ? err : new ApiError(0, 'unknown', 'Something went wrong.') });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, ready, attempt]);

  const refreshUnread = useCallback(() => {
    api
      .unreadCount()
      .then((result) => setUnread(result.count))
      .catch(() => undefined);
  }, [api]);

  useEffect(() => {
    if (load.status !== 'ready') return;
    refreshUnread();
    const timer = setInterval(refreshUnread, 60_000);
    return () => clearInterval(timer);
  }, [load.status, refreshUnread]);

  const value = useMemo<SessionValue | null>(() => {
    if (load.status !== 'ready') return null;
    const byId = new Map(load.users.map((user) => [user.id, user]));
    byId.set(load.me.id, load.me);
    return {
      me: load.me,
      roles: load.roles,
      viewer: { id: load.me.id, teamId: load.me.teamId, roles: load.roles },
      users: [...byId.values()],
      userById: (id) => (id ? byId.get(id) : undefined),
      unread,
      refreshUnread,
    };
  }, [load, unread, refreshUnread]);

  const signOut = () => logout({ logoutParams: { returnTo: window.location.origin } });

  if (isLoading) return <Centered><Spinner className="h-7 w-7 text-ink" label="Loading" /></Centered>;

  if (authError) {
    return (
      <Centered>
        <Alert tone="error" title="Sign-in failed">
          {authError.message}
        </Alert>
      </Centered>
    );
  }

  if (!isAuthenticated) {
    return (
      <Centered>
        <div className="mx-auto max-w-md animate-rise rounded-lg border border-slate-300 bg-white p-8 text-center">
          <h1 className="text-lg font-semibold tracking-tight">Log in to see your board</h1>
          <p className="mt-2 text-sm text-slate-600">New here? Create an account first, then log in with the same email and password.</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button onClick={() => loginWithRedirect({ appState: { returnTo: window.location.pathname } })}>Log in</Button>
            <Link href="/signup/" className="inline-flex items-center rounded-md px-3.5 py-2 text-sm font-medium text-ink underline decoration-slate-300 underline-offset-4 hover:decoration-ink">
              Sign up
            </Link>
          </div>
        </div>
      </Centered>
    );
  }

  if (server.state !== 'ready') return <Centered><WakingPanel state={server.state} onRetry={server.retry} /></Centered>;

  if (load.status === 'error') {
    const notRegistered = load.error.status === 401 || load.error.status === 404;
    return (
      <Centered>
        <div className="mx-auto max-w-md animate-rise rounded-lg border border-slate-300 bg-white p-8">
          {notRegistered ? (
            <>
              <h1 className="text-lg font-semibold tracking-tight">Your account isn&apos;t set up in the app yet</h1>
              <p className="mt-2 text-sm text-slate-600">
                You signed in, but the API has no profile for this login. Accounts must be created through this app&apos;s sign-up form. Log out, sign
                up, then log in again with the same email.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button onClick={signOut}>Log out</Button>
                <Link href="/signup/" className="inline-flex items-center rounded-md px-3.5 py-2 text-sm font-medium text-ink underline decoration-slate-300 underline-offset-4 hover:decoration-ink">
                  Go to sign up
                </Link>
              </div>
            </>
          ) : (
            <>
              <Alert tone="error" title="Could not load your profile">
                {load.error.message}
              </Alert>
              <div className="mt-6 flex gap-3">
                <Button
                  onClick={() => {
                    setLoad({ status: 'loading' });
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try again
                </Button>
                <Button variant="ghost" onClick={signOut}>
                  Log out
                </Button>
              </div>
            </>
          )}
        </div>
      </Centered>
    );
  }

  if (!value) return <Centered><Spinner className="h-7 w-7 text-ink" label="Loading your profile" /></Centered>;

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-rule">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
          <Logo />
        </div>
      </header>
      <main id="main" className="flex min-h-[60vh] items-center justify-center px-4 py-16">
        <div className="w-full">{children}</div>
      </main>
    </>
  );
}
