'use client';

import type { ServerState } from '@/hooks/useServerWake';
import { Button, Spinner } from './ui/Button';

export function ServerPill({ state }: { state: ServerState }) {
  const map: Record<ServerState, { dot: string; text: string }> = {
    checking: { dot: 'bg-slate-400', text: 'Checking API…' },
    waking: { dot: 'bg-amber-400 animate-pulse', text: 'API waking up…' },
    ready: { dot: 'bg-emerald-500', text: 'API online' },
    down: { dot: 'bg-red-500', text: 'API unreachable' },
  };
  const { dot, text } = map[state];
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200" role="status">
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {text}
    </span>
  );
}

/** Full-panel state shown while the API is not ready yet. */
export function WakingPanel({ state, onRetry }: { state: ServerState; onRetry: () => void }) {
  if (state === 'down') {
    return (
      <div className="mx-auto max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold">The API is not responding</h2>
        <p className="mt-2 text-sm text-slate-600">It may still be starting, or it may be down. Give it a moment and try again.</p>
        <Button className="mt-6" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200" role="status" aria-live="polite">
      <Spinner className="mx-auto h-8 w-8 text-brand-600" />
      <h2 className="mt-4 text-lg font-semibold">{state === 'waking' ? 'Waking up the server…' : 'Connecting…'}</h2>
      {state === 'waking' && (
        <p className="mt-2 text-sm text-slate-600">The API runs on a free instance that sleeps when idle. The first request can take up to a minute.</p>
      )}
    </div>
  );
}
