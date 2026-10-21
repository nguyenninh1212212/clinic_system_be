import { MigrationInterface, QueryRunner } from 'typeorm';

export class PatientIdentityOtp1792500002000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE patient_identity_challenges (
      id uuid PRIMARY KEY,
      patient_account_id uuid NOT NULL REFERENCES patient_accounts(id) ON DELETE RESTRICT,
      patient_id uuid REFERENCES patients(id) ON DELETE RESTRICT,
      otp_digest varchar NOT NULL, contact_digest varchar,
      attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
      expires_at timestamptz NOT NULL, used_at timestamptz, verified_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query(
      'CREATE INDEX patient_identity_challenges_account_created ON patient_identity_challenges(patient_account_id,created_at)',
    );
  }
  async down(): Promise<void> {
    throw new Error(
      'Forward-only migration: retain identity verification evidence; restore from a reviewed backup if required',
    );
  }
}
