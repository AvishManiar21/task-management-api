import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Permissions for endpoints that previously had no authorization check, and an
 * indexed lookup column so API keys can be validated without bcrypt-comparing
 * every active key.
 *
 * - workflow:create, workflow:delete, notification:send: ADMIN only (via *:*)
 * - webhook:manage, api_key:manage: MEMBER and TEAM_LEAD (OBSERVER is read-only)
 */
export class AddIntegrationPermissionsAndKeyLookup1720401000000 implements MigrationInterface {
  name = 'AddIntegrationPermissionsAndKeyLookup1720401000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "permissions" ("resource", "action", "description") VALUES
        ('workflow', 'create', 'Create workflows'),
        ('workflow', 'delete', 'Delete custom workflows'),
        ('notification', 'send', 'Send notifications to other users'),
        ('webhook', 'manage', 'Create and manage own webhook subscriptions'),
        ('api_key', 'manage', 'Create and manage own API keys')
      ON CONFLICT DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("role_id", "permission_id")
      SELECT r."id", p."id"
      FROM "roles" r
      JOIN "permissions" p ON (p."resource", p."action") IN (('webhook', 'manage'), ('api_key', 'manage'))
      WHERE r."name" IN ('MEMBER', 'TEAM_LEAD')
      ON CONFLICT DO NOTHING
    `);

    await queryRunner.query(`ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "key_lookup" VARCHAR(64) NULL`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_api_keys_key_lookup" ON "api_keys" ("key_lookup") WHERE "key_lookup" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_api_keys_key_lookup"`);
    await queryRunner.query(`ALTER TABLE "api_keys" DROP COLUMN IF EXISTS "key_lookup"`);
    await queryRunner.query(`
      DELETE FROM "permissions"
      WHERE ("resource", "action") IN (
        ('workflow', 'create'), ('workflow', 'delete'), ('notification', 'send'),
        ('webhook', 'manage'), ('api_key', 'manage')
      )
    `);
  }
}
