import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workspace, WorkspaceMember, WorkspaceRole } from '@/lib/types';

const api = {
  listWorkspaceInvites: vi.fn(),
  createInvite: vi.fn(),
  changeMemberRole: vi.fn(),
  removeMember: vi.fn(),
  revokeInvite: vi.fn(),
  renameWorkspace: vi.fn(),
  deleteWorkspace: vi.fn(),
  createWorkspace: vi.fn(),
  acceptInviteById: vi.fn(),
  declineInvite: vi.fn(),
};
let session: Record<string, unknown>;

vi.mock('@/components/Providers', () => ({ useApi: () => api }));
vi.mock('@/components/Session', () => ({ useSession: () => session }));

const { default: TeamPage } = await import('./page');

const member = (userId: string, role: WorkspaceRole, name: string): WorkspaceMember => ({
  userId,
  role,
  name,
  displayName: null,
  email: `${userId}@example.com`,
  isActive: true,
  joinedAt: '2026-12-01T00:00:00.000Z',
});

function setup(role: WorkspaceRole, members: WorkspaceMember[]) {
  const workspace: Workspace = { id: 'ws-1', name: 'Studio', role, memberCount: members.length, createdAt: '2026-12-01T00:00:00.000Z' };
  session = {
    me: { id: 'me', email: 'me@example.com', name: 'Me', teamId: null },
    workspace,
    workspaces: [workspace],
    workspaceRole: role,
    members,
    invites: [],
    refreshMembers: vi.fn().mockResolvedValue(undefined),
    refreshWorkspaces: vi.fn().mockResolvedValue(undefined),
    refreshInvites: vi.fn().mockResolvedValue(undefined),
  };
}

describe('Team page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listWorkspaceInvites.mockResolvedValue([]);
  });

  it('lets an owner invite and shows the link once', async () => {
    setup('OWNER', [member('me', 'OWNER', 'Me'), member('sam', 'MEMBER', 'Sam')]);
    api.createInvite.mockResolvedValue({
      id: 'inv-1',
      workspaceId: 'ws-1',
      workspaceName: 'Studio',
      email: 'new@example.com',
      role: 'ADMIN',
      invitedBy: { id: 'me', name: 'Me' },
      createdAt: '2026-12-24T00:00:00.000Z',
      expiresAt: '2026-12-31T00:00:00.000Z',
      token: 'tok_abcdefghijklmnopqrstuvwxyz',
    });
    const user = userEvent.setup();
    render(<TeamPage />);

    expect(within(screen.getByLabelText('Role')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Owner', 'Admin', 'Member', 'Viewer']);
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.selectOptions(screen.getByLabelText('Role'), 'ADMIN');
    await user.click(screen.getByRole('button', { name: 'Create link' }));

    expect(api.createInvite).toHaveBeenCalledWith('ws-1', 'new@example.com', 'ADMIN');
    expect(await screen.findByText(/\/invite\/#tok_abcdefghijklmnopqrstuvwxyz$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete team' })).toBeTruthy();
  });

  it('changes a role and reloads members', async () => {
    setup('OWNER', [member('me', 'OWNER', 'Me'), member('sam', 'MEMBER', 'Sam')]);
    api.changeMemberRole.mockResolvedValue({});
    const user = userEvent.setup();
    render(<TeamPage />);

    await user.selectOptions(screen.getByLabelText('Role for Sam'), 'VIEWER');
    expect(api.changeMemberRole).toHaveBeenCalledWith('ws-1', 'sam', 'VIEWER');
    expect(await screen.findByText('Sam is now a Viewer.')).toBeTruthy();
    expect(session.refreshMembers).toHaveBeenCalled();
  });

  it('does not offer the last owner a way out', () => {
    setup('OWNER', [member('me', 'OWNER', 'Me'), member('sam', 'MEMBER', 'Sam')]);
    render(<TeamPage />);
    expect(screen.queryByLabelText('Role for Me')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Leave' })).toBeNull();
    expect(screen.getByText(/only owner/)).toBeTruthy();
  });

  it('gives an admin limited controls', () => {
    setup('ADMIN', [member('owner', 'OWNER', 'Olive'), member('me', 'ADMIN', 'Me'), member('ali', 'ADMIN', 'Ali'), member('sam', 'MEMBER', 'Sam')]);
    render(<TeamPage />);

    expect(within(screen.getByLabelText('Role')).queryByText('Owner')).toBeNull();
    expect(screen.queryByLabelText('Role for Olive')).toBeNull();
    expect(screen.queryByLabelText('Role for Ali')).toBeNull();
    expect(screen.getByLabelText('Role for Sam')).toBeTruthy();
    expect(screen.getByLabelText('Role for Me')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Leave' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete team' })).toBeNull();
  });

  it('shows members and viewers no management controls', async () => {
    setup('VIEWER', [member('owner', 'OWNER', 'Olive'), member('me', 'VIEWER', 'Me')]);
    render(<TeamPage />);

    expect(screen.queryByRole('button', { name: 'Create link' })).toBeNull();
    expect(screen.queryByText('Pending invites')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeTruthy();
    await waitFor(() => expect(api.listWorkspaceInvites).not.toHaveBeenCalled());
  });

  it('removes a member after confirmation', async () => {
    setup('OWNER', [member('me', 'OWNER', 'Me'), member('sam', 'MEMBER', 'Sam')]);
    api.removeMember.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<TeamPage />);

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/become unassigned/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(api.removeMember).toHaveBeenCalledWith('ws-1', 'sam');
  });

  it('asks for a team when the user has none', () => {
    session = { workspace: null, invites: [], refreshWorkspaces: vi.fn() };
    render(<TeamPage />);
    expect(screen.getByRole('heading', { name: 'Start a team' })).toBeTruthy();
  });
});
