'use client';

import { useAuth0 } from '@auth0/auth0-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApi } from '@/components/Providers';
import { pendingInvite, useSession } from '@/components/Session';
import { Alert } from '@/components/ui/Alert';
import { Button, Spinner } from '@/components/ui/Button';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { ROLE_SUMMARY, withArticle } from '@/lib/permissions';
import type { InvitePreview } from '@/lib/types';

type State = { status: 'loading' } | { status: 'missing' } | { status: 'error'; message: string } | { status: 'ready'; invite: InvitePreview };

/**
 * Where an invite link lands: /invite/#<token>. The token sits in the URL
 * fragment, so it is never sent to the web host. Session keeps a copy across
 * sign-up and log-in.
 */
export default function InvitePage() {
  const api = useApi();
  const { me, refreshWorkspaces, refreshInvites } = useSession();
  const { logout } = useAuth0();
  const [token] = useState(() => window.location.hash.replace(/^#/, '') || pendingInvite.get() || '');
  const [state, setState] = useState<State>(token ? { status: 'loading' } : { status: 'missing' });
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .previewInvite(token)
      .then((invite) => !cancelled && setState({ status: 'ready', invite }))
      .catch((err) => {
        if (cancelled) return;
        pendingInvite.set(null);
        setState({ status: 'error', message: err instanceof ApiError && err.status === 404 ? 'This invite link is not valid. Ask for a new one.' : err instanceof ApiError ? err.message : 'Could not load the invite.' });
      });
    return () => {
      cancelled = true;
    };
  }, [api, token]);

  const finish = () => {
    pendingInvite.set(null);
    window.history.replaceState(null, '', '/invite/');
  };

  const join = async () => {
    setJoining(true);
    setJoinError(null);
    try {
      const workspace = await api.acceptInvite(token);
      finish();
      await Promise.all([refreshWorkspaces(workspace.id), refreshInvites()]);
      window.location.replace('/dashboard/');
    } catch (err) {
      setJoinError(err instanceof ApiError ? err.message : 'Could not join the team.');
      setJoining(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg">
      {state.status === 'loading' && (
        <div className="flex justify-center py-16">
          <Spinner className="h-7 w-7 text-ink" label="Loading the invite" />
        </div>
      )}

      {state.status === 'missing' && (
        <Alert tone="warning" title="No invite here">
          Open the full link you were sent. It ends with a long code after a # sign.
        </Alert>
      )}

      {state.status === 'error' && (
        <Alert tone="error" title="Can't use this invite">
          {state.message}
        </Alert>
      )}

      {state.status === 'ready' && (
        <div className="animate-rise rounded-lg border border-slate-300 bg-white p-8">
          <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-brand-700">Team invite</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em]">
            Join {state.invite.workspaceName ?? 'this team'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {state.invite.invitedBy.name ?? 'Someone'} invited <span className="font-medium text-ink">{state.invite.email}</span> as{' '}
            <span className="font-medium text-ink">{withArticle(state.invite.role)}</span>. {ROLE_SUMMARY[state.invite.role]}
          </p>

          {state.invite.status !== 'pending' ? (
            <div className="mt-6">
              <Alert tone="warning" title={`This invite is ${state.invite.status}`}>
                {state.invite.status === 'accepted' ? 'It has already been used. ' : ''}Ask {state.invite.invitedBy.name ?? 'the person who invited you'} for a new link.
              </Alert>
              <Link href="/dashboard/" onClick={finish} className="mt-4 inline-block text-sm underline underline-offset-4">
                Go to your board
              </Link>
            </div>
          ) : !state.invite.forYou ? (
            <div className="mt-6 space-y-4">
              <Alert tone="warning" title="Different email address">
                You&apos;re signed in as {me.email}, but this invite is for {state.invite.email}. Log out, then sign up or log in with that address. The invite will be waiting.
              </Alert>
              <Button variant="secondary" onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}>
                Log out
              </Button>
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              {joinError && <Alert tone="error">{joinError}</Alert>}
              <div className="flex flex-wrap items-center gap-3">
                <Button loading={joining} onClick={join}>
                  Join team
                </Button>
                <Link href="/dashboard/" onClick={finish} className="text-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-ink">
                  Not now
                </Link>
              </div>
              <p className="text-xs text-slate-500">Expires {formatDate(state.invite.expiresAt)}.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
