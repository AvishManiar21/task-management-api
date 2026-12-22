import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { Auth0Adapter } from '../../src/modules/user-domain/adapters/auth0.adapter';
import { MintOptions, TestIdp } from './idp';
import { USERS, UserKey } from './fixtures';

/** Replaces the Auth0 Management API: no network calls leave the suite. */
export function createAuth0Mock() {
  let counter = 0;
  return {
    createUser: jest.fn(async (email: string, _password: string, name: string) => ({
      user_id: `auth0|e2e-registered-${Date.now()}-${++counter}`,
      email,
      email_verified: false,
      name,
    })),
    getUserByAuth0Id: jest.fn(async (auth0Id: string) => ({ user_id: auth0Id })),
    updateUser: jest.fn(async (auth0Id: string) => ({ user_id: auth0Id })),
    deactivateUser: jest.fn(async () => undefined),
    reactivateUser: jest.fn(async () => undefined),
    deleteUser: jest.fn(async () => undefined),
  };
}

export interface E2eContext {
  app: INestApplication;
  idp: TestIdp;
  auth0: ReturnType<typeof createAuth0Mock>;
  /** supertest agent bound to the app's HTTP server */
  http: () => ReturnType<typeof request>;
  /** Bearer token for a seeded user */
  tokenFor: (user: UserKey, options?: MintOptions) => Promise<string>;
  /** Bearer tokens for every seeded user */
  tokens: Record<UserKey, string>;
  close: () => Promise<void>;
}

/**
 * Boots the real AppModule against the e2e database, with JWT keys served by
 * a local identity provider and the Auth0 management adapter mocked.
 */
export async function createE2eApp(): Promise<E2eContext> {
  const idp = new TestIdp(`https://${process.env.AUTH0_DOMAIN}/`, process.env.AUTH0_AUDIENCE!);
  process.env.AUTH0_JWKS_URI = await idp.start();

  const auth0 = createAuth0Mock();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Auth0Adapter)
    .useValue(auth0)
    .compile();

  const app = moduleRef.createNestApplication({ logger: ['error'] });
  configureApp(app);
  await app.init();

  const tokenFor = (user: UserKey, options?: MintOptions) => idp.mint(USERS[user].sub, options);
  const tokens = {} as Record<UserKey, string>;
  for (const key of Object.keys(USERS) as UserKey[]) {
    tokens[key] = await tokenFor(key);
  }

  return {
    app,
    idp,
    auth0,
    http: () => request(app.getHttpServer()),
    tokenFor,
    tokens,
    close: async () => {
      await app.close();
      await idp.stop();
    },
  };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
