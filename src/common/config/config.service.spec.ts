import { ConfigService as NestConfigService } from '@nestjs/config';
import { ConfigService } from './config.service';

function serviceWith(values: Record<string, string>): ConfigService {
  const nest = {
    get: (key: string, fallback?: unknown) => (key in values ? values[key] : fallback),
  } as unknown as NestConfigService;
  return new ConfigService(nest);
}

describe('ConfigService.getCorsConfig', () => {
  it('allows any origin when CORS_ORIGINS is *', () => {
    expect(serviceWith({ CORS_ORIGINS: '*' }).getCorsConfig().origins).toBe(true);
  });

  it('allows any origin when CORS_ORIGINS is not set', () => {
    expect(serviceWith({}).getCorsConfig().origins).toBe(true);
  });

  it('returns a trimmed allowlist for explicit origins', () => {
    const cors = serviceWith({
      CORS_ORIGINS: 'http://localhost:3000, https://app.example.com ,',
    }).getCorsConfig();
    expect(cors.origins).toEqual(['http://localhost:3000', 'https://app.example.com']);
  });

  it('treats * anywhere in the list as allow-all', () => {
    expect(serviceWith({ CORS_ORIGINS: 'https://a.example.com,*' }).getCorsConfig().origins).toBe(true);
  });
});
