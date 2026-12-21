import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Machine-to-machine tokens act as a synthetic system user with the nil UUID
 * (see AuthGuard). Columns such as user_roles.assigned_by reference users(id),
 * so actions taken with an M2M token failed with a foreign key error.
 *
 * This adds that user as an inactive row. It has no Auth0 account and cannot
 * sign in: AuthGuard rejects inactive users, and no Auth0 subject uses the
 * "system|" prefix.
 */
export class AddSystemUser1720402000000 implements MigrationInterface {
  name = 'AddSystemUser1720402000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "users" ("id", "auth0_id", "email", "email_verified", "name", "is_active")
      VALUES (
        '00000000-0000-0000-0000-000000000000',
        'system|m2m',
        'system@task-management.invalid',
        TRUE,
        'System',
        FALSE
      )
      ON CONFLICT ("id") DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "users" WHERE "id" = '00000000-0000-0000-0000-000000000000' AND "auth0_id" = 'system|m2m'`,
    );
  }
}
