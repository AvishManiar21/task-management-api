import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoBoard } from './DemoBoard';

const card = (title: string) => {
  const item = screen.getByText(title).closest('li');
  if (!item) throw new Error(`No card for ${title}`);
  return within(item);
};
const column = (name: string) => within(screen.getByRole('listitem', { name }));
const requests = () => document.querySelector('ol[aria-live]')?.textContent ?? '';

describe('DemoBoard', () => {
  beforeEach(() => {
    // Reduced motion: no walkthrough autoplay, so the board starts in its initial state.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });

  it('moves a card along the workflow and logs the request', async () => {
    const user = userEvent.setup();
    render(<DemoBoard />);

    await user.click(card('Rotate the Auth0 client secret').getByRole('button', { name: /Start/ }));

    expect(column('In progress').getByText('Rotate the Auth0 client secret')).toBeTruthy();
    expect(requests()).toContain('"toStateId":"IN_PROGRESS","version":1');
    expect(requests()).toContain('200 TODO → IN_PROGRESS, version 2');
  });

  it('rejects a cancel without a comment, then accepts one with a comment', async () => {
    const user = userEvent.setup();
    render(<DemoBoard />);

    await user.click(card('Add an index on task.assignee_id').getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Move' }));

    expect(requests()).toContain('400 This transition requires a comment');
    expect(screen.getByText(/this move needs a comment/)).toBeTruthy();
    expect(column('To do').getByText('Add an index on task.assignee_id')).toBeTruthy();

    await user.type(screen.getByLabelText(/Why\?/), 'Covered by another index');
    await user.click(screen.getByRole('button', { name: 'Move' }));

    expect(screen.queryByText('Add an index on task.assignee_id')).toBeNull();
    expect(screen.getByText('1 cancelled')).toBeTruthy();
  });

  it('answers a stale move with 409, reloads, and then lets the retry through', async () => {
    const user = userEvent.setup();
    render(<DemoBoard />);

    await user.click(screen.getByRole('button', { name: /teammate/ }));
    expect(requests()).toContain('Saved by Sam, now version 2');
    expect(card('Rotate the Auth0 client secret').getByText(/v2 on server/)).toBeTruthy();

    await user.click(card('Rotate the Auth0 client secret').getByRole('button', { name: /Start/ }));
    expect(requests()).toContain('409 Task was modified by another user');
    expect(requests()).toContain('Reloaded, now version 2');
    expect(column('To do').getByText('Rotate the Auth0 client secret')).toBeTruthy();

    await user.click(card('Rotate the Auth0 client secret').getByRole('button', { name: /Start/ }));
    expect(column('In progress').getByText('Rotate the Auth0 client secret')).toBeTruthy();
    expect(requests()).toContain('"version":2}200 TODO → IN_PROGRESS, version 3');
  });

  it('only offers moves the workflow defines', () => {
    render(<DemoBoard />);
    const done = card('Rate-limit the sign-up route');
    expect(done.getAllByRole('button').map((b) => b.textContent)).toEqual(['Reopen →']);
  });
});
