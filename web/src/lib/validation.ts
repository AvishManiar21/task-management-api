import type { RegisterInput } from './types';

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Same rule the API applies: upper, lower, digit and one of @$!%*?&, at least 8 characters. */
export function passwordProblems(password: string): string[] {
  const problems: string[] = [];
  if (password.length < 8) problems.push('at least 8 characters');
  if (!/[A-Z]/.test(password)) problems.push('an uppercase letter');
  if (!/[a-z]/.test(password)) problems.push('a lowercase letter');
  if (!/\d/.test(password)) problems.push('a number');
  if (!/[@$!%*?&]/.test(password)) problems.push('a special character (@$!%*?&)');
  return problems;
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
