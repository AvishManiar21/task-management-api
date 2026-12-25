import { BadGatewayException, BadRequestException, ConflictException } from '@nestjs/common';
import { Auth0Adapter } from './auth0.adapter';

/** How sign-up failures from Auth0 reach the user. */
describe('Auth0Adapter.createUser', () => {
  const make = (error: unknown) => {
    const adapter = new Auth0Adapter(
      { getAuth0Config: () => ({ domain: 'tenant.example.com', clientId: 'id', clientSecret: 'secret' }) } as never,
      { recordAuth0ApiCall: jest.fn() } as never,
    );
    (adapter as unknown as { managementClient: unknown }).managementClient = {
      users: { create: jest.fn().mockRejectedValue(error) },
    };
    return adapter;
  };
  const auth0Error = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });

  it('reports a password that fails the policy as a 400 with a clear reason', async () => {
    const adapter = make(auth0Error('PasswordStrengthError: Password is too weak'));
    await expect(adapter.createUser('a@x.test', 'short', 'A')).rejects.toThrow(BadRequestException);
    await expect(adapter.createUser('a@x.test', 'short', 'A')).rejects.toThrow(/at least 15 characters/);
  });

  it('explains dictionary and personal-information rejections', async () => {
    await expect(make(auth0Error('PasswordDictionaryError: Password is too common')).createUser('a@x.test', 'p', 'A')).rejects.toThrow(
      'This password is too common. Choose a different one.',
    );
    await expect(make(auth0Error('PasswordNoUserInfoError: Password contains user information')).createUser('a@x.test', 'p', 'A')).rejects.toThrow(
      'The password must not contain your name or email.',
    );
  });

  it('keeps duplicates as 409 and other failures as 502', async () => {
    await expect(make(auth0Error('The user already exists.', 409)).createUser('a@x.test', 'p', 'A')).rejects.toThrow(ConflictException);
    await expect(make(auth0Error('Bad request', 400)).createUser('a@x.test', 'p', 'A')).rejects.toThrow(BadGatewayException);
  });
});
