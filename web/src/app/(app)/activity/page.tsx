'use client';

import { useCallback, useEffect, useState } from 'react';
import { ActivityList } from '@/components/ActivityList';
import { useApi } from '@/components/Providers';
import { useSession } from '@/components/Session';
import { TeamOnboarding } from '@/components/team/CreateTeamForm';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { groupByDay } from '@/lib/activity';
import { ApiError } from '@/lib/api';
import type { ActivityEntry } from '@/lib/types';

const PAGE_SIZE = 50;

export default function ActivityPage() {
  const { workspace } = useSession();
  if (!workspace) return <TeamOnboarding />;
  return <TeamActivity key={workspace.id} workspaceId={workspace.id} teamName={workspace.name} />;
}

function TeamActivity({ workspaceId, teamName }: { workspaceId: string; teamName: string }) {
  const api = useApi();
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'more' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (before?: string) => {
      try {
        const page = await api.workspaceActivity(workspaceId, { before, limit: PAGE_SIZE });
        setEntries((current) => (before ? [...current, ...page.entries] : page.entries));
        setNextBefore(page.nextBefore);
        setStatus('ready');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not load the activity.');
        setStatus('error');
      }
    },
    [api, workspaceId],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the feed when the team changes
    void load();
  }, [load]);

  return (
    <div className="space-y-8">
      <header>
        <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">{teamName}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-ink">Activity</h1>
        <p className="mt-1 max-w-prose text-sm text-slate-600">
          Every change in this team, who made it and why. Reasons given when moving a task are quoted.
        </p>
      </header>

      {status === 'error' && error && <Alert tone="error">{error}</Alert>}

      {status === 'loading' ? (
        <div className="space-y-3" aria-label="Loading activity">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded bg-slate-100" />
          ))}
        </div>
      ) : entries.length === 0 && status !== 'error' ? (
        <p className="text-sm text-slate-600">Nothing has happened in this team yet. Create a task on the board and it will show up here.</p>
      ) : (
        <div className="space-y-8">
          {groupByDay(entries).map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h2 className="mb-3 text-sm font-semibold text-ink">{group.label}</h2>
              <ActivityList entries={group.entries} showTask />
            </section>
          ))}
          {nextBefore && (
            <Button
              variant="secondary"
              loading={status === 'more'}
              onClick={() => {
                setStatus('more');
                void load(nextBefore);
              }}
            >
              Show older activity
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
