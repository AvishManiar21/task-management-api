'use client';

import type { ServerState } from '@/hooks/useServerWake';
import { Button, Spinner } from './ui/Button';

export function ServerPill({ state }: { state: ServerState }) {
  const map: Record<ServerState, { dot: string; text: string }> = {
    checking: { dot: 'bg-slate-400', text: 'Checking API' },
    waking: { dot: 'bg-amber-500 animate-pulse', text: 'API waking up' },
    ready: { dot: 'bg-emerald-600', text: 'API online' },
    down: { dot: 'bg-red-600', text: 'API unreachable' },
  };
  const { dot, text } = map[state];
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-wide text-slate-700" role="status">
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {text}
    </span>
  );
}

/** Full-panel state shown while the API is not ready yet. */
export function WakingPanel({ state, onRetry }: { state: ServerState; onRetry: () => void }) {
  if (state === 'down') {
    return (
      <div className="mx-auto max-w-md animate-rise rounded-lg border border-slate-300 bg-white p-8 text-center">
        <h2 className="text-lg font-semibold">The API is not responding</h2>
        <p className="mt-2 text-sm text-slate-600">It may still be starting, or it may be down. Give it a moment and try again.</p>
        <Button className="mt-6" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md animate-rise rounded-lg border border-slate-300 bg-white p-8 text-center" role="status" aria-live="polite">
      <Spinner className="mx-auto h-7 w-7 text-ink" />
      <h2 className="mt-4 text-lg font-semibold">{state === 'waking' ? 'Waking up the server…' : 'Connecting…'}</h2>
      {state === 'waking' && (
        <p className="mt-2 text-sm text-slate-600">The API runs on a free instance that sleeps when idle. The first request can take up to a minute.</p>
      )}
    </div>
  );
}
