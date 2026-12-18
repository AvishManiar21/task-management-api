import { BadRequestException } from '@nestjs/common';
import { promises as dns } from 'dns';
import { assertSafeWebhookUrl, isPublicAddress } from './webhook-url.validator';

describe('webhook URL validation', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  describe('isPublicAddress', () => {
    it.each([
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ])('rejects %s', (address) => {
      expect(isPublicAddress(address)).toBe(false);
    });

    it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('accepts %s', (address) => {
      expect(isPublicAddress(address)).toBe(true);
    });
  });

  describe('assertSafeWebhookUrl', () => {
    it('requires HTTPS', async () => {
      await expect(assertSafeWebhookUrl('http://example.com/hook')).rejects.toThrow('must be HTTPS');
    });

    it('rejects malformed URLs and embedded credentials', async () => {
      await expect(assertSafeWebhookUrl('not a url')).rejects.toThrow(BadRequestException);
      await expect(assertSafeWebhookUrl('https://user:pw@example.com/')).rejects.toThrow('credentials');
    });

    it.each([
      'https://localhost/hook',
      'https://169.254.169.254/latest/meta-data/',
      'https://127.0.0.1:8443/',
      'https://[::1]/hook',
      'https://10.0.0.5/hook',
    ])('rejects internal target %s', async (url) => {
      await expect(assertSafeWebhookUrl(url)).rejects.toThrow('public');
    });

    it('rejects a hostname that resolves to a private address', async () => {
      jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '192.168.0.10', family: 4 }] as any);
      await expect(assertSafeWebhookUrl('https://rebind.example.com/hook')).rejects.toThrow('public address');
    });

    it('accepts a hostname that resolves only to public addresses', async () => {
      jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
      await expect(assertSafeWebhookUrl('https://hooks.example.com/hook')).resolves.toBeUndefined();
    });

    it('allows private targets only when opted in outside production', async () => {
      process.env.WEBHOOK_ALLOW_PRIVATE_URLS = 'true';
      process.env.NODE_ENV = 'development';
      await expect(assertSafeWebhookUrl('https://localhost/hook')).resolves.toBeUndefined();

      process.env.NODE_ENV = 'production';
      await expect(assertSafeWebhookUrl('https://localhost/hook')).rejects.toThrow('public');
    });
  });
});
