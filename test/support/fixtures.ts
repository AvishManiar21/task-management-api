/** Users, teams and roles seeded by global setup. */
export const ROLE = {
  ADMIN: '00000000-0000-0000-0000-000000000001',
  TEAM_LEAD: '00000000-0000-0000-0000-000000000002',
  MEMBER: '00000000-0000-0000-0000-000000000003',
  OBSERVER: '00000000-0000-0000-0000-000000000004',
} as const;

export const TEAM = {
  alpha: 'aaaa0000-0000-4000-8000-00000000000a',
  beta: 'bbbb0000-0000-4000-8000-00000000000b',
} as const;

/** The workspace every seeded user belongs to (admin owns it). */
export const WORKSPACE_ID = 'cccc0000-0000-4000-8000-00000000000c';

export const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';

/** An id that matches no row */
export const MISSING_ID = '9e9e9e9e-0000-4000-8000-000000000999';

export interface SeedUser {
  id: string;
  sub: string;
  email: string;
  name: string;
  role: keyof typeof ROLE | null;
  team: keyof typeof TEAM | null;
  active?: boolean;
}

export const USERS = {
  // Full access
  admin: { id: 'a0000000-0000-4000-8000-000000000001', sub: 'auth0|e2e-admin', email: 'admin@e2e.test', name: 'Ada Admin', role: 'ADMIN', team: null },
  // Members of team alpha
  alice: { id: 'a0000000-0000-4000-8000-000000000002', sub: 'auth0|e2e-alice', email: 'alice@e2e.test', name: 'Alice Member', role: 'MEMBER', team: 'alpha' },
  carol: { id: 'a0000000-0000-4000-8000-000000000003', sub: 'auth0|e2e-carol', email: 'carol@e2e.test', name: 'Carol Member', role: 'MEMBER', team: 'alpha' },
  leadAlpha: { id: 'a0000000-0000-4000-8000-000000000004', sub: 'auth0|e2e-lead-alpha', email: 'lead.alpha@e2e.test', name: 'Lena Lead', role: 'TEAM_LEAD', team: 'alpha' },
  // Team beta
  bob: { id: 'a0000000-0000-4000-8000-000000000005', sub: 'auth0|e2e-bob', email: 'bob@e2e.test', name: 'Bob Member', role: 'MEMBER', team: 'beta' },
  leadBeta: { id: 'a0000000-0000-4000-8000-000000000006', sub: 'auth0|e2e-lead-beta', email: 'lead.beta@e2e.test', name: 'Leo Lead', role: 'TEAM_LEAD', team: 'beta' },
  // Read-only
  olly: { id: 'a0000000-0000-4000-8000-000000000007', sub: 'auth0|e2e-olly', email: 'olly@e2e.test', name: 'Olly Observer', role: 'OBSERVER', team: null },
  // Deactivated account
  gone: { id: 'a0000000-0000-4000-8000-000000000008', sub: 'auth0|e2e-gone', email: 'gone@e2e.test', name: 'Gone User', role: 'MEMBER', team: null, active: false },
  // Targets for role assignment, so other suites never see their roles change
  rita: { id: 'a0000000-0000-4000-8000-000000000009', sub: 'auth0|e2e-rita', email: 'rita@e2e.test', name: 'Rita Roles', role: null, team: null },
  mona: { id: 'a0000000-0000-4000-8000-00000000000a', sub: 'auth0|e2e-mona', email: 'mona@e2e.test', name: 'Mona Machine', role: null, team: null },
} satisfies Record<string, SeedUser>;

export type UserKey = keyof typeof USERS;
