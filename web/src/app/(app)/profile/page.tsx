'use client';

import Link from 'next/link';
import { useSession } from '@/components/Session';
import { Avatar } from '@/components/TaskCard';
import { Alert } from '@/components/ui/Alert';
import { formatDate, formatDateTime } from '@/lib/dates';
import { ROLE_LABEL, canWrite } from '@/lib/permissions';

const ROLE_HELP: Record<string, string> = {
  ADMIN: 'Full access to every task, user and setting.',
  TEAM_LEAD: 'Can manage tasks created by or assigned to people on your team.',
  MEMBER: 'Can create tasks and change the ones you created or are assigned.',
  OBSERVER: 'Read-only access to tasks.',
};

export default function ProfilePage() {
  const { me, roles, viewer, workspaces, switchWorkspace } = useSession();

  const rows: [string, string][] = [
    ['Email', me.email],
    ['Timezone', me.timezone || '—'],
    ['Language', me.language || '—'],
    ['Member since', formatDate(me.createdAt) || '—'],
    ['Last login', formatDateTime(me.lastLoginAt) || '—'],
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <header className="flex animate-rise items-center gap-5">
        <Avatar user={me} size="h-16 w-16 text-xl" />
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Profile</p>
          <h1 className="mt-1 truncate text-3xl font-semibold tracking-[-0.025em]">{me.name || me.displayName || me.email}</h1>
        </div>
      </header>

      <section aria-labelledby="details" className="mt-10 animate-rise [animation-delay:80ms]">
        <h2 id="details" className="border-b border-slate-300 pb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
          Account
        </h2>
        <dl className="divide-y divide-slate-200">
          {rows.map(([label, value]) => (
            <div key={label} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]">
              <dt className="text-sm text-slate-500">{label}</dt>
              <dd className="break-all text-sm text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="teams" className="mt-10 animate-rise [animation-delay:120ms]">
        <h2 id="teams" className="border-b border-slate-300 pb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
          Teams
        </h2>
        {workspaces.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">
            You&apos;re not in a team yet.{' '}
            <Link href="/team/" className="underline underline-offset-4">
              Start one
            </Link>
            .
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {workspaces.map((w) => (
              <li key={w.id} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-medium text-ink">{ROLE_LABEL[w.role].toUpperCase()}</span>
                <span className="text-sm text-slate-600">
                  <Link href="/team/" onClick={() => switchWorkspace(w.id)} className="font-medium text-ink underline decoration-slate-300 underline-offset-4 hover:decoration-ink">
                    {w.name}
                  </Link>{' '}
                  <span aria-hidden="true">·</span> {w.memberCount} {w.memberCount === 1 ? 'member' : 'members'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="roles" className="mt-10 animate-rise [animation-delay:160ms]">
        <h2 id="roles" className="border-b border-slate-300 pb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
          Account role
        </h2>
        {roles === null ? (
          <div className="mt-4">
            <Alert tone="warning">Your roles could not be loaded. The API still enforces them on every request.</Alert>
          </div>
        ) : roles.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">No roles assigned.</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {roles.map((role) => (
              <li key={role} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-medium text-ink">{role}</span>
                <span className="text-sm text-slate-600">{ROLE_HELP[role] ?? 'Custom role.'}</span>
              </li>
            ))}
          </ul>
        )}
        {!canWrite({ ...viewer, workspaceRole: undefined }) && <p className="mt-4 text-sm text-slate-500">Your account is read-only, so editing controls are hidden.</p>}
      </section>
    </div>
  );
}
