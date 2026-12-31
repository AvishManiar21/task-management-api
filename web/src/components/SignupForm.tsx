'use client';

import { useState, type FormEvent } from 'react';
import { ApiError, type ApiClient } from '@/lib/api';
import type { User } from '@/lib/types';
import { PASSWORD_MIN, passwordProblems, validateRegistration, type FieldErrors } from '@/lib/validation';
import { Alert } from './ui/Alert';
import { Button } from './ui/Button';
import { Field, Input } from './ui/Field';

type Values = { name: string; email: string; password: string; confirm: string };

interface Props {
  register: ApiClient['register'];
  onRegistered: (user: User, email: string) => void;
  /** Shown on the submit button while the request is slow, e.g. because the API is waking. */
  slowMessage?: string;
}

export function SignupForm({ register, onRegistered, slowMessage = 'Waking up the server…' }: Props) {
  const [values, setValues] = useState<Values>({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<FieldErrors<Values>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slow, setSlow] = useState(false);

  const update = (key: keyof Values) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setValues((current) => ({ ...current, [key]: event.target.value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);
    const found = validateRegistration(values);
    setErrors(found);
    if (Object.keys(found).length) {
      const first = (Object.keys(found) as (keyof Values)[])[0];
      document.getElementById(`signup-${first}`)?.focus();
      return;
    }

    setSubmitting(true);
    const slowTimer = setTimeout(() => setSlow(true), 3000);
    try {
      const email = values.email.trim();
      const user = await register({ name: values.name.trim(), email, password: values.password });
      onRegistered(user, email);
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'conflict') {
        setErrors({ email: 'An account with this email already exists. Try logging in instead.' });
      } else if (err instanceof ApiError && err.status === 400 && /password/i.test(err.message)) {
        setErrors({ password: err.message });
      } else {
        setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      }
    } finally {
      clearTimeout(slowTimer);
      setSlow(false);
      setSubmitting(false);
    }
  };

  const remaining = values.password ? passwordProblems(values.password) : [];

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5" aria-describedby={submitError ? 'signup-error' : undefined}>
      {submitError && (
        <div id="signup-error">
          <Alert tone="error">{submitError}</Alert>
        </div>
      )}
      <Field id="signup-name" label="Name" error={errors.name}>
        {(aria) => <Input {...aria} name="name" autoComplete="name" value={values.name} onChange={update('name')} />}
      </Field>
      <Field id="signup-email" label="Email" error={errors.email}>
        {(aria) => <Input {...aria} name="email" type="email" autoComplete="email" value={values.email} onChange={update('email')} />}
      </Field>
      <Field
        id="signup-password"
        label="Password"
        error={errors.password}
        hint={
          remaining.length ? (
            `Needs ${remaining.join(', ')}.`
          ) : values.password ? (
            <span className="font-medium text-emerald-700">Looks good.</span>
          ) : (
            `At least ${PASSWORD_MIN} characters. A short phrase is easiest, such as a few words with spaces.`
          )
        }
      >
        {(aria) => (
          <Input {...aria} name="password" type="password" autoComplete="new-password" value={values.password} onChange={update('password')} />
        )}
      </Field>
      <Field id="signup-confirm" label="Confirm password" error={errors.confirm}>
        {(aria) => <Input {...aria} name="confirm" type="password" autoComplete="new-password" value={values.confirm} onChange={update('confirm')} />}
      </Field>
      <Button type="submit" loading={submitting} className="w-full py-2.5">
        {submitting ? (slow ? slowMessage : 'Creating account…') : 'Create account'}
      </Button>
    </form>
  );
}
