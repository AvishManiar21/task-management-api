'use client';

import { useSession } from '@/components/Session';
import { Avatar } from '@/components/TaskCard';
import { Alert } from '@/components/ui/Alert';
import { formatDate, formatDateTime } from '@/lib/dates';
import { canWrite } from '@/lib/permissions';

const ROLE_HELP: Record<string, string> = {
  ADMIN: 'Full access to every task, user and setting.',
  TEAM_LEAD: 'Can manage tasks created by or assigned to people on your team.',
  MEMBER: 'Can create tasks and change the ones you created or are assigned.',
  OBSERVER: 'Read-only access to tasks.',
};

export default function ProfilePage() {
  const { me, roles, viewer } = useSession();

  const rows: [string, string][] = [
    ['Email', me.email],
    ['Timezone', me.timezone || '—'],
    ['Language', me.language || '—'],
    ['Team', me.teamId ? me.teamId : 'No team'],
    ['Member since', formatDate(me.createdAt) || '—'],
    ['Last login', formatDateTime(me.lastLoginAt) || '—'],
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Profile</h1>

      <section aria-labelledby="who" className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-4">
          <Avatar user={me} size="h-14 w-14 text-lg" />
          <div className="min-w-0">
            <h2 id="who" className="truncate text-lg font-semibold">
              {me.name || me.displayName || me.email}
            </h2>
            <p className="truncate text-sm text-slate-600">{me.email}</p>
          </div>
        </div>
        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="mt-1 break-all text-sm text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="roles" className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 id="roles" className="text-base font-semibold">
          Roles
        </h2>
        {roles === null ? (
          <div className="mt-3">
            <Alert tone="warning">Your roles could not be loaded. The API still enforces them on every request.</Alert>
          </div>
        ) : roles.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">No roles assigned.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {roles.map((role) => (
              <li key={role} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span className="w-fit rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100">{role}</span>
                <span className="text-sm text-slate-600">{ROLE_HELP[role] ?? 'Custom role.'}</span>
              </li>
            ))}
          </ul>
        )}
        {!canWrite(viewer) && <p className="mt-4 text-sm text-slate-500">Your account is read-only, so editing controls are hidden.</p>}
      </section>
    </div>
  );
}
