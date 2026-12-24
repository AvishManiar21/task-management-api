'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useApi } from '@/components/Providers';
import { useSession } from '@/components/Session';
import { CreateTeamForm, TeamOnboarding } from '@/components/team/CreateTeamForm';
import { InviteInbox } from '@/components/team/InviteInbox';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import {
  assignableRoles,
  canManageTeam,
  canRemoveMember,
  invitableRoles,
  ROLE_LABEL,
  ROLE_SUMMARY,
  withArticle,
} from '@/lib/permissions';
import { WORKSPACE_ROLES, type CreatedInvite, type WorkspaceInvite, type WorkspaceMember, type WorkspaceRole } from '@/lib/types';

const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export default function TeamPage() {
  const { workspace } = useSession();
  if (!workspace) {
    return (
      <div className="space-y-6">
        <InviteInbox />
        <TeamOnboarding />
      </div>
    );
  }
  return <TeamDetails key={workspace.id} />;
}

function TeamDetails() {
  const api = useApi();
  const { me, workspace, workspaceRole: role, members, refreshMembers, refreshWorkspaces, workspaces } = useSession();
  const ws = workspace!;
  const manages = canManageTeam(role);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invites, setInvites] = useState<WorkspaceInvite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: 'remove'; member: WorkspaceMember } | { kind: 'delete' }>(null);
  const [creating, setCreating] = useState(false);

  const ownerCount = members.filter((m) => m.role === 'OWNER').length;

  const loadInvites = useCallback(async () => {
    if (!manages) return;
    setInvites(await api.listWorkspaceInvites(ws.id).catch(() => []));
  }, [api, manages, ws.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load pending invites for this team
    void loadInvites();
  }, [loadInvites]);

  const run = async (key: string, action: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await action();
      if (done) setNotice(done);
    } catch (err) {
      setError(message(err, 'That did not work. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const changeRole = (member: WorkspaceMember, next: WorkspaceRole) =>
    run(
      `role-${member.userId}`,
      async () => {
        await api.changeMemberRole(ws.id, member.userId, next);
        await Promise.all([refreshMembers(), refreshWorkspaces()]);
      },
      `${nameOf(member)} is now ${withArticle(next)}.`,
    );

  const remove = (member: WorkspaceMember) => {
    const self = member.userId === me.id;
    return run(
      `remove-${member.userId}`,
      async () => {
        await api.removeMember(ws.id, member.userId);
        setConfirm(null);
        if (self) {
          await refreshWorkspaces();
        } else {
          await refreshMembers();
        }
      },
      self ? `You left ${ws.name}.` : `${nameOf(member)} was removed. Their open tasks here are now unassigned.`,
    );
  };

  return (
    <div className="space-y-10">
      <InviteInbox />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            Team <span aria-hidden="true">·</span> you&apos;re {withArticle(ws.role)}
          </p>
          <TeamName key={ws.name} canRename={manages} />
          <p className="tabular mt-1 font-mono text-xs text-slate-500">
            {members.length} {members.length === 1 ? 'member' : 'members'} <span aria-hidden="true">·</span> created {formatDate(ws.createdAt)}
          </p>
        </div>
        <Button variant="secondary" onClick={() => setCreating(true)}>
          <span aria-hidden="true">+</span> New team
        </Button>
      </header>

      {notice && (
        <Alert
          tone="success"
          action={
            <button type="button" className="text-sm font-medium underline" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          }
        >
          {notice}
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      {manages && <InviteForm onInvited={loadInvites} />}

      <section aria-labelledby="members-heading">
        <h2 id="members-heading" className="border-b border-rule pb-2 text-sm font-semibold">
          Members
        </h2>
        <ul className="divide-y divide-rule">
          {members.map((member) => {
            const self = member.userId === me.id;
            const options = assignableRoles(role, member.role, { self, ownerCount });
            const removable = canRemoveMember(role, member.role, { self, ownerCount });
            const lastOwner = member.role === 'OWNER' && ownerCount <= 1;
            return (
              <li key={member.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {nameOf(member)}
                    {self && <span className="ml-2 font-mono text-[11px] font-normal text-slate-500">you</span>}
                    {!member.isActive && <span className="ml-2 font-mono text-[11px] font-normal text-slate-500">deactivated</span>}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {member.email} <span aria-hidden="true">·</span> joined {formatDate(member.joinedAt)}
                  </p>
                </div>
                {options.length > 1 ? (
                  <label className="flex items-center gap-2 text-sm">
                    <span className="sr-only">Role for {nameOf(member)}</span>
                    <Select
                      className="w-32"
                      value={member.role}
                      disabled={busy === `role-${member.userId}`}
                      onChange={(e) => changeRole(member, e.target.value as WorkspaceRole)}
                    >
                      {options.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </Select>
                  </label>
                ) : (
                  <span
                    className="w-32 text-sm text-slate-700"
                    title={lastOwner ? 'A team needs at least one owner. Make someone else an owner first.' : undefined}
                  >
                    {ROLE_LABEL[member.role]}
                  </span>
                )}
                <div className="w-20 text-right">
                  {removable && (
                    <Button variant="ghost" className="px-2" onClick={() => setConfirm({ kind: 'remove', member })}>
                      {self ? 'Leave' : 'Remove'}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {role === 'OWNER' && ownerCount <= 1 && members.length > 1 && (
          <p className="mt-2 text-xs text-slate-500">You&apos;re the only owner. To leave, make someone else an owner first.</p>
        )}
      </section>

      {manages && (
        <section aria-labelledby="invites-heading">
          <h2 id="invites-heading" className="border-b border-rule pb-2 text-sm font-semibold">
            Pending invites
          </h2>
          {invites.length === 0 ? (
            <p className="py-4 text-sm text-slate-500">No pending invites.</p>
          ) : (
            <ul className="divide-y divide-rule">
              {invites.map((invite) => (
                <li key={invite.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{invite.email}</p>
                    <p className="text-xs text-slate-500">
                      {ROLE_LABEL[invite.role]} <span aria-hidden="true">·</span> invited by {invite.invitedBy.name ?? 'someone'}{' '}
                      <span aria-hidden="true">·</span> expires {formatDate(invite.expiresAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="px-2"
                    loading={busy === `revoke-${invite.id}`}
                    onClick={() =>
                      run(
                        `revoke-${invite.id}`,
                        async () => {
                          await api.revokeInvite(ws.id, invite.id);
                          await loadInvites();
                        },
                        `The invite for ${invite.email} no longer works.`,
                      )
                    }
                  >
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="roles-heading">
        <h2 id="roles-heading" className="border-b border-rule pb-2 text-sm font-semibold">
          What each role can do
        </h2>
        <dl className="divide-y divide-rule">
          {WORKSPACE_ROLES.map((r) => (
            <div key={r} className="grid gap-1 py-3 sm:grid-cols-[8rem_1fr]">
              <dt className="text-sm font-medium">
                {ROLE_LABEL[r]}
                {r === ws.role && <span className="ml-2 font-mono text-[11px] font-normal text-brand-700">you</span>}
              </dt>
              <dd className="text-sm text-slate-600">{ROLE_SUMMARY[r]}</dd>
            </div>
          ))}
        </dl>
      </section>

      {role === 'OWNER' && (
        <section aria-labelledby="danger-heading" className="rounded-lg border border-red-200 bg-white p-5">
          <h2 id="danger-heading" className="text-sm font-semibold text-red-800">
            Delete this team
          </h2>
          <p className="mt-1 text-sm text-slate-600">Deletes the team, its tasks and its pending invites for everyone. This can&apos;t be undone from the app.</p>
          <Button variant="danger" className="mt-4" onClick={() => setConfirm({ kind: 'delete' })}>
            Delete team
          </Button>
        </section>
      )}

      <Modal open={confirm?.kind === 'remove'} onClose={() => setConfirm(null)} title={confirm?.kind === 'remove' && confirm.member.userId === me.id ? 'Leave this team?' : 'Remove member?'}>
        {confirm?.kind === 'remove' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              {confirm.member.userId === me.id
                ? `You'll lose access to ${ws.name} and its tasks. Someone will need to invite you again to come back.`
                : `${nameOf(confirm.member)} will lose access to ${ws.name}. Tasks assigned to them here become unassigned.`}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button variant="danger" loading={busy === `remove-${confirm.member.userId}`} onClick={() => remove(confirm.member)}>
                {confirm.member.userId === me.id ? 'Leave team' : 'Remove'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={confirm?.kind === 'delete'} onClose={() => setConfirm(null)} title="Delete this team?">
        <DeleteTeam
          name={ws.name}
          busy={busy === 'delete'}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            run('delete', async () => {
              await api.deleteWorkspace(ws.id);
              setConfirm(null);
              await refreshWorkspaces(workspaces.find((w) => w.id !== ws.id)?.id);
            })
          }
        />
      </Modal>

      <Modal open={creating} onClose={() => setCreating(false)} title="New team">
        <CreateTeamForm autoFocus onCreated={() => setCreating(false)} />
      </Modal>
    </div>
  );
}

function TeamName({ canRename }: { canRename: boolean }) {
  const api = useApi();
  const { workspace, refreshWorkspaces } = useSession();
  const ws = workspace!;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(ws.name);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!editing) {
    return (
      <div className="flex items-baseline gap-3">
        <h1 className="text-3xl font-semibold tracking-[-0.025em]">{ws.name}</h1>
        {canRename && (
          <button type="button" className="text-sm text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-ink" onClick={() => setEditing(true)}>
            Rename
          </button>
        )}
      </div>
    );
  }

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Give the team a name.');
      return;
    }
    setSaving(true);
    try {
      await api.renameWorkspace(ws.id, name.trim());
      await refreshWorkspaces();
      setEditing(false);
    } catch (err) {
      setError(message(err, 'Could not rename the team.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form noValidate onSubmit={save} className="mt-1 flex flex-wrap items-start gap-2">
      <div className="w-72">
        <Field id="rename-team" label="Team name" error={error ?? undefined}>
          {(aria) => <Input {...aria} value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />}
        </Field>
      </div>
      <div className="flex gap-2 pt-7">
        <Button type="submit" loading={saving}>
          Save
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setEditing(false);
            setName(ws.name);
            setError(null);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function InviteForm({ onInvited }: { onInvited: () => Promise<void> }) {
  const api = useApi();
  const { workspace, workspaceRole } = useSession();
  const ws = workspace!;
  const roles = invitableRoles(workspaceRole);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('MEMBER');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const [copied, setCopied] = useState(false);

  const link = created ? `${window.location.origin}/invite/#${created.token}` : '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter an email address.');
      return;
    }
    setSaving(true);
    setError(null);
    setCopied(false);
    try {
      setCreated(await api.createInvite(ws.id, email.trim(), role));
      setEmail('');
      await onInvited();
    } catch (err) {
      setError(message(err, 'Could not create the invite.'));
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section aria-labelledby="invite-heading" className="rounded-lg border border-slate-300 bg-white p-5">
      <h2 id="invite-heading" className="text-sm font-semibold">
        Invite someone
      </h2>
      <p className="mt-1 text-sm text-slate-600">You&apos;ll get a link to send them. It only works for that email address and expires in 7 days.</p>
      <form noValidate onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-start">
        <Field id="invite-email" label="Email" error={error ?? undefined}>
          {(aria) => (
            <Input {...aria} type="email" autoComplete="off" placeholder="sam@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
        </Field>
        <Field id="invite-role" label="Role">
          {(aria) => (
            <Select {...aria} value={role} onChange={(e) => setRole(e.target.value as WorkspaceRole)}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" loading={saving} className="sm:mt-7">
          Create link
        </Button>
      </form>
      <p className="mt-2 text-xs text-slate-500">{ROLE_SUMMARY[role]}</p>

      {created && (
        <div className="mt-4 animate-rise rounded-md border border-rule bg-paper p-3">
          <p className="text-sm">
            Invite for <span className="font-medium">{created.email}</span> as {withArticle(created.role)}. Send them this link:
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1.5 font-mono text-xs ring-1 ring-inset ring-slate-300" title={link}>
              {link}
            </code>
            <Button variant="secondary" onClick={copy}>
              {copied ? 'Copied' : 'Copy link'}
            </Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">This is the only time the link is shown. If it gets lost, create a new invite; the old link stops working.</p>
        </div>
      )}
    </section>
  );
}

function DeleteTeam({ name, busy, onCancel, onConfirm }: { name: string; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const [typed, setTyped] = useState('');
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">
        Everyone loses access to <span className="font-medium">{name}</span> and all of its tasks. Type the team name to confirm.
      </p>
      <Field id="confirm-team-name" label="Team name">
        {(aria) => <Input {...aria} value={typed} autoFocus onChange={(e) => setTyped(e.target.value)} />}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" disabled={typed.trim() !== name} loading={busy} onClick={onConfirm}>
          Delete team
        </Button>
      </div>
    </div>
  );
}

const nameOf = (m: WorkspaceMember) => m.displayName || m.name || m.email;
