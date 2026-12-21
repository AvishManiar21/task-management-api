'use client';

import { useCallback, useEffect, useState } from 'react';
import { useApi } from '@/components/Providers';
import { useSession } from '@/components/Session';
import { Alert } from '@/components/ui/Alert';
import { Button, Spinner } from '@/components/ui/Button';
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
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600" aria-live="polite">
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
          <div className="flex justify-center py-16">
            <Spinner className="h-8 w-8 text-brand-600" label="Loading notifications" />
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
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h2 className="font-semibold">No notifications</h2>
            <p className="mt-1 text-sm text-slate-600">You’ll see updates here when tasks are assigned to you or change state.</p>
          </div>
        )}
        {status === 'ready' && items.length > 0 && (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            {items.map((n) => {
              const unreadItem = isUnread(n);
              return (
                <li key={n.id} className={`flex items-start gap-3 px-5 py-4 ${unreadItem ? 'bg-brand-50/40' : ''}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${unreadItem ? 'bg-brand-600' : 'bg-transparent'}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${unreadItem ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                      {n.title}
                      {unreadItem && <span className="sr-only"> (unread)</span>}
                    </p>
                    {n.message && <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>}
                    <p className="mt-1 text-xs text-slate-500">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {unreadItem && (
                    <button type="button" onClick={() => markRead(n.id)} className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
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
