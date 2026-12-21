import { ConfigService as NestConfigService } from '@nestjs/config';
import { ConfigService } from './config.service';

describe('ConfigService.getAuth0Config', () => {
  const build = (env: Record<string, string>) => {
    const nest = {
      get: jest.fn((key: string, def?: unknown) => (key in env ? env[key] : def)),
    } as unknown as NestConfigService;
    return new ConfigService(nest);
  };

  const base = {
    AUTH0_DOMAIN: 'tenant.auth0.com',
    AUTH0_CLIENT_ID: 'id',
    AUTH0_CLIENT_SECRET: 'secret',
    AUTH0_AUDIENCE: 'https://api.example.com',
  };

  it('derives issuer and JWKS URL from the domain', () => {
    const config = build({ ...base, NODE_ENV: 'development' }).getAuth0Config();
    expect(config.issuer).toBe('https://tenant.auth0.com/');
    expect(config.jwksUri).toBe('https://tenant.auth0.com/.well-known/jwks.json');
  });

  it('uses AUTH0_JWKS_URI outside production', () => {
    const config = build({
      ...base,
      NODE_ENV: 'test',
      AUTH0_JWKS_URI: 'http://127.0.0.1:4000/.well-known/jwks.json',
    }).getAuth0Config();
    expect(config.jwksUri).toBe('http://127.0.0.1:4000/.well-known/jwks.json');
    expect(config.issuer).toBe('https://tenant.auth0.com/');
  });

  it('ignores AUTH0_JWKS_URI in production', () => {
    const config = build({
      ...base,
      NODE_ENV: 'production',
      AUTH0_JWKS_URI: 'http://127.0.0.1:4000/.well-known/jwks.json',
    }).getAuth0Config();
    expect(config.jwksUri).toBe('https://tenant.auth0.com/.well-known/jwks.json');
  });

  it('throws when required settings are missing', () => {
    expect(() => build({ NODE_ENV: 'test' }).getAuth0Config()).toThrow(/Missing required Auth0/);
  });
});
