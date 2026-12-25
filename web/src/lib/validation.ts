import type { RegisterInput } from './types';

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The sign-in provider's rule, which the API also applies: 15 to 72 characters, nothing else. */
export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 72;

export function passwordProblems(password: string): string[] {
  if (password.length < PASSWORD_MIN) {
    const missing = PASSWORD_MIN - password.length;
    return [`${missing} more character${missing === 1 ? '' : 's'} (${password.length}/${PASSWORD_MIN})`];
  }
  if (password.length > PASSWORD_MAX) return [`no more than ${PASSWORD_MAX} characters`];
  return [];
}

export function validateRegistration(input: RegisterInput & { confirm: string }): FieldErrors<RegisterInput & { confirm: string }> {
  const errors: FieldErrors<RegisterInput & { confirm: string }> = {};
  const name = input.name.trim();
  if (name.length < 2) errors.name = 'Enter your name (at least 2 characters).';
  else if (name.length > 100) errors.name = 'Name must be 100 characters or fewer.';

  if (!EMAIL_RE.test(input.email.trim())) errors.email = 'Enter a valid email address.';

  const problems = passwordProblems(input.password);
  if (problems.length) errors.password = `Password needs ${problems.join(', ')}.`;

  if (input.confirm !== input.password) errors.confirm = 'Passwords do not match.';
  return errors;
}

export function validateTaskTitle(title: string): string | undefined {
  const value = title.trim();
  if (!value) return 'Give the task a title.';
  if (value.length > 255) return 'Title must be 255 characters or fewer.';
  return undefined;
}
