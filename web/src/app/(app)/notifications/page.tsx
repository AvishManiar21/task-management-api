'use client';

import { useCallback, useEffect, useState } from 'react';
import { useApi } from '@/components/Providers';
import { useSession } from '@/components/Session';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import type { Notification } from '@/lib/types';

const isUnread = (n: Notification) => !n.readAt && n.status !== 'READ';

export default function NotificationsPage() {
  const api = useApi();
  const { refreshUnread } = useSession();
  const [items, setItems] = useState<Notification[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await api.listNotifications();
      setItems(result.notifications);
      setStatus('ready');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load notifications.');
      setStatus('error');
    }
  }, [api]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  const unread = items.filter(isUnread).length;

  const markRead = async (id: string) => {
    try {
      await api.markRead(id);
      setItems((current) => current.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString(), status: 'READ' } : n)));
      refreshUnread();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the notification.');
    }
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await api.markAllRead();
      const now = new Date().toISOString();
      setItems((current) => current.map((n) => ({ ...n, readAt: n.readAt ?? now, status: 'READ' })));
      refreshUnread();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not mark notifications as read.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.025em]">Notifications</h1>
          <p className="tabular mt-1 font-mono text-xs text-slate-500" aria-live="polite">
            {status === 'ready' ? (unread ? `${unread} unread` : 'You’re all caught up') : '\u00a0'}
          </p>
        </div>
        {unread > 0 && (
          <Button variant="secondary" onClick={markAll} loading={busy}>
            Mark all as read
          </Button>
        )}
      </div>

      {error && status === 'ready' && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <div className="mt-6">
        {status === 'loading' && (
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-300 bg-white" role="status">
            <span className="sr-only">Loading notifications</span>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex gap-3 px-5 py-4" aria-hidden="true">
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3.5 w-1/2 rounded" style={{ animationDelay: `${i * 120}ms` }} />
                  <div className="skeleton h-3 w-3/4 rounded" style={{ animationDelay: `${i * 120 + 60}ms` }} />
                </div>
              </div>
            ))}
          </div>
        )}
        {status === 'error' && (
          <Alert
            tone="error"
            title="Could not load notifications"
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setStatus('loading');
                  void load();
                }}
              >
                Retry
              </Button>
            }
          >
            {error}
          </Alert>
        )}
        {status === 'ready' && items.length === 0 && (
          <div className="animate-rise rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h2 className="font-semibold tracking-tight">No notifications</h2>
            <p className="mt-1 text-sm text-slate-600">You’ll see updates here when tasks are assigned to you or change state.</p>
          </div>
        )}
        {status === 'ready' && items.length > 0 && (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-300 bg-white">
            {items.map((n, index) => {
              const unreadItem = isUnread(n);
              return (
                <li
                  key={n.id}
                  className={`flex animate-rise items-start gap-3 px-5 py-4 transition-colors duration-500 ${unreadItem ? 'bg-brand-50/50' : ''}`}
                  style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
                >
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full transition-[background-color,transform] duration-300 ${unreadItem ? 'bg-brand-600' : 'scale-50 bg-slate-300'}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${unreadItem ? 'font-semibold text-ink' : 'text-slate-700'}`}>
                      {n.title}
                      {unreadItem && <span className="sr-only"> (unread)</span>}
                    </p>
                    {n.message && <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>}
                    <p className="tabular mt-1 font-mono text-[11px] text-slate-500">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {unreadItem && (
                    <button type="button" onClick={() => markRead(n.id)} className="shrink-0 rounded px-2 py-1 text-xs font-medium text-ink underline decoration-slate-300 underline-offset-4 hover:decoration-ink">
                      Mark read
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
