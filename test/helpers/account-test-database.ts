import { PatientIdentityOtp1792500002000 } from '../../src/migrations/1792500002000-PatientIdentityOtp';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { DATABASE_ENTITIES } from '../../src/config/database-entities';
import { ClinicSchemaBaseline1792500000000 } from '../../src/migrations/1792500000000-ClinicSchemaBaseline';
import { SplitPatientAccounts1792500001000 } from '../../src/migrations/1792500001000-SplitPatientAccounts';

export async function accountTestDatabase(url: string, migrate = true) {
  if (!new URL(url).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a database ending in _test');
  const schema = `account_split_${randomUUID().replaceAll('-', '')}`;
  const admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public');
  await admin.query(`CREATE SCHEMA "${schema}"`);
  await admin.destroy();
  const db = await new DataSource({ type: 'postgres', url, schema, entities: DATABASE_ENTITIES, extra: { options: `-c search_path=${schema},public` }, synchronize: false }).initialize();
  const runner = db.createQueryRunner();
  await runner.startTransaction();
  try { await new ClinicSchemaBaseline1792500000000().up(runner); if (migrate) { await new SplitPatientAccounts1792500001000().up(runner); await new PatientIdentityOtp1792500002000().up(runner); } await runner.commitTransaction(); }
  catch (error) { await runner.rollbackTransaction(); await db.query(`DROP SCHEMA "${schema}" CASCADE`); await db.destroy(); throw error; }
  finally { await runner.release(); }
  return db;
}
export async function destroyAccountTestDatabase(db: DataSource) {
  const schema = (db.options as { schema?: string }).schema;
  if (typeof schema !== 'string' || !/^account_split_[a-f0-9]+$/.test(schema)) throw new Error('Refusing to drop an unrecognized schema');
  await db.query(`DROP SCHEMA "${schema}" CASCADE`);
  await db.destroy();
}
