'use client';

import { useCallback, useEffect, useState } from 'react';
import { pingHealth } from '@/lib/api';

export type ServerState = 'checking' | 'waking' | 'ready' | 'down';

/**
 * The API runs on a free instance that sleeps when idle. Ping /health and
 * report "waking" if the first answer is slow, instead of treating it as an error.
 */
export function useServerWake(slowAfterMs = 2500) {
  const [state, setState] = useState<ServerState>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const slowTimer = setTimeout(() => {
      if (!cancelled) setState((current) => (current === 'checking' ? 'waking' : current));
    }, slowAfterMs);

    pingHealth().then((ok) => {
      if (cancelled) return;
      clearTimeout(slowTimer);
      setState(ok ? 'ready' : 'down');
    });

    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
    };
  }, [attempt, slowAfterMs]);

  const retry = useCallback(() => {
    setState('checking');
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry };
}
