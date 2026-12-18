import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import * as bcrypt from 'bcrypt';
import { ApiKeyService } from './api-key.service';

describe('ApiKeyService', () => {
  let repo: Record<string, jest.Mock>;
  let authorizationService: { hasPermission: jest.Mock; isAdmin: jest.Mock };
  let service: ApiKeyService;

  const memberPermissions = ['task:read', 'task:create', 'webhook:manage'];

  beforeEach(() => {
    repo = {
      create: jest.fn().mockImplementation((k) => k),
      save: jest.fn().mockImplementation((k) => Promise.resolve({ id: 'key-1', ...k })),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue(undefined),
    };
    authorizationService = {
      hasPermission: jest.fn().mockImplementation((_id, p) => Promise.resolve(memberPermissions.includes(p))),
      isAdmin: jest.fn().mockResolvedValue(false),
    };
    service = new ApiKeyService(repo as any, authorizationService as any);
  });

  describe('createApiKey', () => {
    it('creates a key limited to permissions the creator holds', async () => {
      const { plainKey, apiKey } = await service.createApiKey({ name: 'ci', permissions: ['task:read'] } as any, 'u1');

      expect(plainKey).toMatch(/^tmsk_live_[0-9a-f]{64}$/);
      expect(apiKey.createdBy).toBe('u1');
      expect((apiKey as any).keyLookup).toBe(createHash('sha256').update(plainKey).digest('hex'));
    });

    it('refuses admin:all and wildcards for a member', async () => {
      await expect(service.createApiKey({ name: 'x', permissions: ['*'] } as any, 'u1')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.createApiKey({ name: 'x', permissions: ['task:delete'] } as any, 'u1')).rejects.toThrow(
        'You cannot grant permissions you do not have: task:delete',
      );
    });

    it('rejects malformed permission strings', async () => {
      await expect(service.createApiKey({ name: 'x', permissions: ['admin:all!'] } as any, 'u1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('lets an admin grant the wildcard', async () => {
      authorizationService.isAdmin.mockResolvedValue(true);
      await expect(service.createApiKey({ name: 'x', permissions: ['*'] } as any, 'admin')).resolves.toBeDefined();
    });
  });

  describe('ownership', () => {
    const key = { id: 'key-1', createdBy: 'alice', permissions: ['task:read'], revoke: jest.fn() };

    it.each([
      ['getApiKey', (s: ApiKeyService) => s.getApiKey('key-1', 'bob')],
      ['updateApiKey', (s: ApiKeyService) => s.updateApiKey('key-1', { name: 'x' } as any, 'bob')],
      ['revokeApiKey', (s: ApiKeyService) => s.revokeApiKey('key-1', 'bob')],
      ['deleteApiKey', (s: ApiKeyService) => s.deleteApiKey('key-1', 'bob')],
    ])("%s reports someone else's key as not found", async (_name, call) => {
      repo.findOne.mockResolvedValue(key);
      await expect(call(service)).rejects.toThrow(NotFoundException);
    });

    it('returns the owner their key', async () => {
      repo.findOne.mockResolvedValue(key);
      await expect(service.getApiKey('key-1', 'alice')).resolves.toBe(key);
    });
  });

  describe('validateApiKey', () => {
    it('finds the key by its lookup hash and verifies the bcrypt hash', async () => {
      const plainKey = `tmsk_live_${'b'.repeat(64)}`;
      const stored = { id: 'key-1', keyHash: await bcrypt.hash(plainKey, 4), isExpired: () => false };
      repo.find.mockResolvedValueOnce([stored]);

      await expect(service.validateApiKey(plainKey)).resolves.toBe(stored);
      expect(repo.find).toHaveBeenCalledWith({
        where: { keyLookup: createHash('sha256').update(plainKey).digest('hex'), isActive: true },
      });
      expect(repo.update).toHaveBeenCalledWith('key-1', expect.objectContaining({ lastUsedAt: expect.any(Date) }));
    });

    it('rejects malformed, unknown and expired keys', async () => {
      await expect(service.validateApiKey('tmsk_live_short')).rejects.toThrow(UnauthorizedException);
      await expect(service.validateApiKey(`tmsk_live_${'c'.repeat(64)}`)).rejects.toThrow('Invalid API key');

      const plainKey = `tmsk_live_${'d'.repeat(64)}`;
      repo.find.mockResolvedValueOnce([
        { id: 'key-2', keyHash: await bcrypt.hash(plainKey, 4), isExpired: () => true },
      ]);
      await expect(service.validateApiKey(plainKey)).rejects.toThrow('API key has expired');
    });
  });
});
