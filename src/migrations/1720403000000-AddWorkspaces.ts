import { MigrationInterface, QueryRunner } from 'typeorm';

const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';
const ADMIN_ROLE_ID = '00000000-0000-0000-0000-000000000001';
const OBSERVER_ROLE_ID = '00000000-0000-0000-0000-000000000004';

/**
 * Workspaces: private spaces with their own members, roles and invites.
 * Every task now belongs to one.
 *
 * Before this, every user shared one space. Existing data moves into a single
 * workspace so nobody loses access to anything they could see:
 * - owner: the earliest admin, else the earliest user
 * - other admins become ADMIN, observers VIEWER, everyone else MEMBER
 * - every existing task (including soft-deleted ones) belongs to it
 */
export class AddWorkspaces1720403000000 implements MigrationInterface {
  name = 'AddWorkspaces1720403000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "workspaces" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" varchar(80) NOT NULL,
        "created_by" uuid NOT NULL REFERENCES "users"("id"),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "workspace_members" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "role" varchar(20) NOT NULL CHECK ("role" IN ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER')),
        "added_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_workspace_members_workspace_user" UNIQUE ("workspace_id", "user_id")
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_workspace_members_user" ON "workspace_members" ("user_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_workspace_members_workspace" ON "workspace_members" ("workspace_id")`);

    await queryRunner.query(`
      CREATE TABLE "workspace_invites" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
        "email" varchar(255) NOT NULL,
        "role" varchar(20) NOT NULL CHECK ("role" IN ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER')),
        "token_hash" varchar(64) NOT NULL UNIQUE,
        "invited_by" uuid NOT NULL REFERENCES "users"("id"),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "expires_at" timestamptz NOT NULL,
        "accepted_at" timestamptz,
        "accepted_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "revoked_at" timestamptz
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_workspace_invites_workspace" ON "workspace_invites" ("workspace_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_workspace_invites_email" ON "workspace_invites" (lower("email"))`);

    await queryRunner.query(`ALTER TABLE "task" ADD "workspace_id" uuid REFERENCES "workspaces"("id")`);

    const [{ count }] = await queryRunner.query(`SELECT count(*)::int AS count FROM "task"`);
    const humans: Array<{ id: string; is_admin: boolean; is_observer: boolean }> = await queryRunner.query(
      `SELECT u."id",
              EXISTS (SELECT 1 FROM "user_roles" r WHERE r."user_id" = u."id" AND r."role_id" = $2) AS is_admin,
              EXISTS (SELECT 1 FROM "user_roles" r WHERE r."user_id" = u."id" AND r."role_id" = $3) AS is_observer
         FROM "users" u
        WHERE u."id" <> $1 AND u."deleted_at" IS NULL
        ORDER BY u."created_at" ASC`,
      [SYSTEM_USER_ID, ADMIN_ROLE_ID, OBSERVER_ROLE_ID],
    );

    if (count > 0 || humans.length > 0) {
      const owner = humans.find((u) => u.is_admin) ?? humans[0];
      const ownerId = owner?.id ?? SYSTEM_USER_ID;
      const [{ id: workspaceId }] = await queryRunner.query(
        `INSERT INTO "workspaces" ("name", "created_by") VALUES ('TaskFlow', $1) RETURNING "id"`,
        [ownerId],
      );
      if (owner) {
        await queryRunner.query(
          `INSERT INTO "workspace_members" ("workspace_id", "user_id", "role", "added_by") VALUES ($1, $2, 'OWNER', $2)`,
          [workspaceId, owner.id],
        );
      }
      for (const user of humans) {
        if (user.id === owner?.id) continue;
        const role = user.is_admin ? 'ADMIN' : user.is_observer ? 'VIEWER' : 'MEMBER';
        await queryRunner.query(
          `INSERT INTO "workspace_members" ("workspace_id", "user_id", "role", "added_by") VALUES ($1, $2, $3, $4)`,
          [workspaceId, user.id, role, ownerId],
        );
      }
      await queryRunner.query(`UPDATE "task" SET "workspace_id" = $1`, [workspaceId]);
    }

    await queryRunner.query(`ALTER TABLE "task" ALTER COLUMN "workspace_id" SET NOT NULL`);
    await queryRunner.query(`CREATE INDEX "IDX_task_workspace" ON "task" ("workspace_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_task_workspace"`);
    await queryRunner.query(`ALTER TABLE "task" DROP COLUMN IF EXISTS "workspace_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "workspace_invites"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "workspace_members"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "workspaces"`);
  }
}
