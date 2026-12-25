import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { SignupForm } from './SignupForm';

async function fill(user: ReturnType<typeof userEvent.setup>, values: { name?: string; email?: string; password?: string; confirm?: string }) {
  if (values.name) await user.type(screen.getByLabelText('Name'), values.name);
  if (values.email) await user.type(screen.getByLabelText('Email'), values.email);
  if (values.password) await user.type(screen.getByLabelText('Password'), values.password);
  if (values.confirm) await user.type(screen.getByLabelText('Confirm password'), values.confirm);
}

describe('SignupForm', () => {
  it('shows field errors and does not call the API when input is invalid', async () => {
    const register = vi.fn();
    const user = userEvent.setup();
    render(<SignupForm register={register} onRegistered={vi.fn()} />);

    await fill(user, { name: 'A', email: 'not-an-email', password: 'weak', confirm: 'other' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(register).not.toHaveBeenCalled();
    expect(screen.getByText(/at least 2 characters/i)).toBeTruthy();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(screen.getByText(/Password needs/)).toBeTruthy();
    expect(screen.getByText('Passwords do not match.')).toBeTruthy();
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
  });

  it('submits valid input and reports success', async () => {
    const register = vi.fn().mockResolvedValue({ id: 'u1', email: 'ada@example.com' });
    const onRegistered = vi.fn();
    const user = userEvent.setup();
    render(<SignupForm register={register} onRegistered={onRegistered} />);

    await fill(user, { name: 'Ada Lovelace', email: 'ada@example.com', password: 'analytical engine 1843', confirm: 'analytical engine 1843' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(register).toHaveBeenCalledWith({ name: 'Ada Lovelace', email: 'ada@example.com', password: 'analytical engine 1843' });
    expect(onRegistered).toHaveBeenCalledWith({ id: 'u1', email: 'ada@example.com' }, 'ada@example.com');
  });

  it('flags a duplicate email on the email field', async () => {
    const register = vi.fn().mockRejectedValue(new ApiError(409, 'conflict', 'Email already exists'));
    const user = userEvent.setup();
    render(<SignupForm register={register} onRegistered={vi.fn()} />);

    await fill(user, { name: 'Ada Lovelace', email: 'ada@example.com', password: 'analytical engine 1843', confirm: 'analytical engine 1843' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText(/already exists/i)).toBeTruthy();
  });

  it('asks for 15 characters, so a short password with symbols is not accepted', async () => {
    const register = vi.fn();
    const user = userEvent.setup();
    render(<SignupForm register={register} onRegistered={vi.fn()} />);

    await fill(user, { name: 'Ada Lovelace', email: 'ada@example.com', password: 'Tejas@12345', confirm: 'Tejas@12345' });
    expect(screen.getByText('Needs 4 more characters (11/15).')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(register).not.toHaveBeenCalled();
  });

  it('shows a password the server rejects under the password field', async () => {
    const register = vi.fn().mockRejectedValue(new ApiError(400, 'validation', 'This password is too common. Choose a different one.'));
    const user = userEvent.setup();
    render(<SignupForm register={register} onRegistered={vi.fn()} />);

    await fill(user, { name: 'Ada Lovelace', email: 'ada@example.com', password: 'password password', confirm: 'password password' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('This password is too common. Choose a different one.')).toBeTruthy();
    expect(screen.getByLabelText('Password').getAttribute('aria-invalid')).toBe('true');
  });
});
