import { MigrationInterface, QueryRunner } from 'typeorm';

export class UnifyStaffRole1765000000000 implements MigrationInterface {
  name = 'UnifyStaffRole1765000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "staff_category" varchar(30) NOT NULL DEFAULT 'MEDICAL_STAFF'`);
    await queryRunner.query(`UPDATE "users" SET "role" = 'STAFF', "staff_category" = 'DOCTOR' WHERE "role"::text = 'DOCTOR'`);
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "CHK_users_role"`);
    await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "CHK_users_role" CHECK ("role"::text IN ('ADMIN', 'SUPER_ADMIN', 'MANAGER', 'STAFF'))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "CHK_users_role"`);
    await queryRunner.query(`UPDATE "users" SET "role" = 'DOCTOR' WHERE "staff_category" = 'DOCTOR'`);
    await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "CHK_users_role" CHECK ("role"::text IN ('ADMIN', 'SUPER_ADMIN', 'MANAGER', 'STAFF', 'DOCTOR'))`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "staff_category"`);
  }
}
