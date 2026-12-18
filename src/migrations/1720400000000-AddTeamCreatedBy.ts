import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Team entity records who created a team, but the original user-domain
 * schema never added the column, so team creation failed at insert time.
 * Nullable so that teams created before this migration remain valid.
 */
export class AddTeamCreatedBy1720400000000 implements MigrationInterface {
  name = 'AddTeamCreatedBy1720400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "created_by" UUID NULL`);
    await queryRunner.query(
      `ALTER TABLE "teams" ADD CONSTRAINT "FK_teams_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "teams" DROP CONSTRAINT IF EXISTS "FK_teams_created_by"`);
    await queryRunner.query(`ALTER TABLE "teams" DROP COLUMN IF EXISTS "created_by"`);
  }
}
