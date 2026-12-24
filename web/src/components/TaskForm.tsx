'use client';

import { useState, type FormEvent } from 'react';
import { dateInputToIso, isoToDateInput } from '@/lib/dates';
import { PRIORITIES, type Priority, type Task, type User } from '@/lib/types';
import { validateTaskTitle } from '@/lib/validation';
import { priorityLabel } from './ui/PriorityBadge';
import { Button } from './ui/Button';
import { Field, Input, Select, Textarea } from './ui/Field';

export interface TaskFormValues {
  title: string;
  description: string;
  priority: Priority;
  dueDate?: string;
  assigneeId: string | null;
}

interface Props {
  idPrefix: string;
  initial?: Partial<Task>;
  users: User[];
  submitLabel: string;
  disabled?: boolean;
  onSubmit: (values: TaskFormValues) => Promise<void>;
  onCancel?: () => void;
}

const userLabel = (user: User) => user.name || user.displayName || user.email;

export function TaskForm({ idPrefix, initial, users, submitLabel, disabled, onSubmit, onCancel }: Props) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? 'MEDIUM');
  const [dueDate, setDueDate] = useState(isoToDateInput(initial?.dueDate));
  const [assigneeId, setAssigneeId] = useState(initial?.assigneeId ?? '');
  const [titleError, setTitleError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const handle = async (event: FormEvent) => {
    event.preventDefault();
    const error = validateTaskTitle(title);
    setTitleError(error);
    if (error) {
      document.getElementById(`${idPrefix}-title`)?.focus();
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        priority,
        dueDate: dueDate ? dateInputToIso(dueDate) : undefined,
        assigneeId: assigneeId || null,
      });
    } finally {
      setSaving(false);
    }
  };

  const sortedUsers = [...users].sort((a, b) => userLabel(a).localeCompare(userLabel(b)));

  return (
    <form noValidate onSubmit={handle} className="space-y-4">
      <fieldset disabled={disabled || saving} className="space-y-4">
        <Field id={`${idPrefix}-title`} label="Title" error={titleError}>
          {(aria) => <Input {...aria} value={title} maxLength={255} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" />}
        </Field>
        <Field id={`${idPrefix}-description`} label="Description">
          {(aria) => <Textarea {...aria} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional details" />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${idPrefix}-priority`} label="Priority">
            {(aria) => (
              <Select {...aria} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {priorityLabel(p)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field id={`${idPrefix}-due`} label="Due date">
            {(aria) => <Input {...aria} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />}
          </Field>
        </div>
        <Field id={`${idPrefix}-assignee`} label="Assignee" hint={users.length <= 1 ? 'Only team members who can edit tasks are listed. Invite people from the Team page.' : undefined}>
          {(aria) => (
            <Select {...aria} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Unassigned</option>
              {sortedUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {userLabel(user)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </fieldset>
      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={saving} disabled={disabled}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
