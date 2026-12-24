'use client';

import { useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api';
import { useApi } from '../Providers';
import { useSession } from '../Session';
import { Button } from '../ui/Button';
import { Field, Input } from '../ui/Field';

/** Name a new team; the creator becomes its owner and it becomes the active team. */
export function CreateTeamForm({ onCreated, autoFocus }: { onCreated?: () => void; autoFocus?: boolean }) {
  const api = useApi();
  const { refreshWorkspaces } = useSession();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give the team a name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const workspace = await api.createWorkspace(trimmed);
      await refreshWorkspaces(workspace.id);
      setName('');
      onCreated?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the team.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-3">
      <Field id="team-name" label="Team name" error={error ?? undefined} hint="You'll be its owner. You can rename it later.">
        {(aria) => (
          <Input
            {...aria}
            value={name}
            maxLength={80}
            autoFocus={autoFocus}
            placeholder="e.g. Design studio"
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <Button type="submit" loading={saving}>
        Create team
      </Button>
    </form>
  );
}

/** Shown when someone belongs to no team yet. */
export function TeamOnboarding() {
  return (
    <div className="mx-auto max-w-lg animate-rise rounded-lg border border-slate-300 bg-white p-8">
      <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-brand-700">Step 1 of 1</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em]">Start a team</h1>
      <p className="mt-2 text-sm text-slate-600">
        A team has its own board, members and roles. Nobody outside it can see its tasks. Create one, then invite people from the Team page.
      </p>
      <div className="mt-6">
        <CreateTeamForm autoFocus />
      </div>
    </div>
  );
}
