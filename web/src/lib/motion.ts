'use client';

import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

const QUERY = '(prefers-reduced-motion: reduce)';

const subscribe = (onChange: () => void) => {
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

/** True when the visitor asked the OS for less motion. False during static rendering. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

type ViewTransitionDocument = Document & { startViewTransition?: (update: () => void) => unknown };

/**
 * Applies a state update inside a view transition so elements with a
 * view-transition-name glide to their new position. Falls back to a plain
 * update where the API is missing or the visitor prefers reduced motion.
 */
export function withViewTransition(update: () => void) {
  const doc = typeof document === 'undefined' ? undefined : (document as ViewTransitionDocument);
  const reduced = typeof window !== 'undefined' && window.matchMedia(QUERY).matches;
  if (!doc?.startViewTransition || reduced) {
    update();
    return;
  }
  doc.startViewTransition(() => flushSync(update));
}

/** A CSS-safe view-transition-name for an id such as a UUID. */
export const transitionName = (prefix: string, id: string) => `${prefix}-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
