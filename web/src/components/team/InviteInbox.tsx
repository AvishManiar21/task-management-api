'use client';

import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { withArticle } from '@/lib/permissions';
import { useApi } from '../Providers';
import { useSession } from '../Session';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

/** Invites addressed to the signed-in user, with accept and decline. Renders nothing when there are none. */
export function InviteInbox() {
  const api = useApi();
  const { invites, refreshInvites, refreshWorkspaces } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (invites.length === 0) return null;

  const act = async (id: string, accept: boolean) => {
    setBusy(id);
    setError(null);
    try {
      if (accept) {
        const workspace = await api.acceptInviteById(id);
        await refreshWorkspaces(workspace.id);
      } else {
        await api.declineInvite(id);
      }
      await refreshInvites();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the invite.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Invites for you" className="animate-rise rounded-lg border border-brand-600/30 bg-white">
      <h2 className="border-b border-rule px-4 py-2.5 font-mono text-[11px] font-medium uppercase tracking-wider text-brand-700">
        {invites.length === 1 ? 'An invite for you' : `${invites.length} invites for you`}
      </h2>
      {error && (
        <div className="px-4 pt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <ul className="divide-y divide-rule">
        {invites.map((invite) => (
          <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm">
              <span className="font-medium">{invite.invitedBy.name ?? 'Someone'}</span> invited you to{' '}
              <span className="font-medium">{invite.workspaceName ?? 'a team'}</span> as <span className="font-medium">{withArticle(invite.role)}</span>.
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" disabled={!!busy} onClick={() => act(invite.id, false)}>
                Decline
              </Button>
              <Button loading={busy === invite.id} disabled={!!busy} onClick={() => act(invite.id, true)}>
                Join team
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
