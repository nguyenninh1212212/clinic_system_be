import { MigrationInterface, QueryRunner, TableForeignKey } from 'typeorm';

const quote = (value: string) =>
  value
    .split('.')
    .map((part) => `"${part.replaceAll('"', '""')}"`)
    .join('.');

/** Forward-only data-preserving split. Original account/provider/grant tables remain archived. */
export class SplitPatientAccounts1792500001000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    const required = [
      'users',
      'user_providers',
      'user_permissions',
      'user_patient_access',
      'patients',
      'appointments',
      'notifications',
      'audit_logs',
      'doctors',
    ];
    for (const name of required)
      if (!(await runner.hasTable(name)))
        throw new Error(`Required legacy table missing: ${name}`);
    if (await runner.hasTable('patient_accounts'))
      throw new Error(
        'patient_accounts already exists; review migration history rather than overwriting data',
      );
    // Stop concurrent writes while identities and their foreign keys are moved.
    // The migration runner holds this lock until the transaction commits or rolls back.
    const tablesToLock: { tablename: string }[] = await runner.query(
      `SELECT tablename FROM pg_tables WHERE schemaname=current_schema() ORDER BY tablename`,
    );
    await runner.query(`LOCK TABLE ${tablesToLock.map(({ tablename }) => quote(tablename)).join(', ')} IN ACCESS EXCLUSIVE MODE`);
    const ambiguous: unknown[] = await runner.query(
      `SELECT u.id FROM users u WHERE u.role::text IN ('USER','GUEST') AND u.position_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM doctors d WHERE d.user_id=u.id)`,
    );
    if (ambiguous.length)
      throw new Error(
        'USER/GUEST accounts with staff positions require administrator classification before migration',
      );
    const unknown: unknown[] = await runner.query(
      `SELECT id FROM users WHERE role::text NOT IN ('ADMIN','SUPER_ADMIN','MANAGER','STAFF','USER','GUEST')`,
    );
    if (unknown.length)
      throw new Error(
        'Unknown user roles require classification before migration',
      );
    const collisions: unknown[] = await runner.query(
      `SELECT lower(trim(email)) FROM users GROUP BY lower(trim(email)) HAVING count(*)>1`,
    );
    if (collisions.length)
      throw new Error(
        'Case-insensitive email collisions must be resolved before migration; no records have been changed',
      );

    // Original rows, password hashes, provider metadata and grant history are retained verbatim.
    for (const name of [
      'users',
      'user_providers',
      'user_permissions',
      'user_patient_access',
    ]) {
      await runner.query(
        `ALTER TABLE ${quote(name)} RENAME TO ${quote(`legacy_account_split_${name}`)}`,
      );
    }
    await runner.query(
      `CREATE TABLE users (LIKE legacy_account_split_users INCLUDING ALL)`,
    );
    await runner.query(
      `ALTER TABLE users ADD COLUMN username varchar, ADD COLUMN auth_version integer NOT NULL DEFAULT 0`,
    );
    await runner.query(
      `ALTER TABLE users ALTER COLUMN role SET DEFAULT 'STAFF'`,
    );
    await runner.query(
      `ALTER TABLE users ADD CONSTRAINT users_staff_role_only CHECK(role::text IN ('ADMIN','SUPER_ADMIN','MANAGER','STAFF'))`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX users_username_unique ON users(username)`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX users_normalized_email_unique ON users(lower(email))`,
    );
    await runner.query(
      `INSERT INTO users SELECT (jsonb_populate_record(NULL::users, to_jsonb(u) || jsonb_build_object('email',lower(trim(u.email)),'username',NULL,'auth_version',0,'role',CASE WHEN u.role::text IN ('USER','GUEST') THEN 'STAFF' ELSE u.role::text END))).* FROM legacy_account_split_users u WHERE u.role::text IN ('ADMIN','SUPER_ADMIN','MANAGER','STAFF') OR EXISTS(SELECT 1 FROM doctors d WHERE d.user_id=u.id)`,
    );
    await runner.query(`CREATE TABLE patient_accounts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email varchar UNIQUE, phone varchar UNIQUE, password varchar,
      full_name varchar NOT NULL, avatar varchar, is_active boolean NOT NULL DEFAULT true, auth_version integer NOT NULL DEFAULT 0,
      email_verified_at timestamptz, phone_verified_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT patient_accounts_normalized_email CHECK(email IS NULL OR email=lower(trim(email)))
    )`);
    await runner.query(`INSERT INTO patient_accounts(id,email,phone,password,full_name,avatar,is_active,created_at,updated_at)
      SELECT u.id,lower(trim(u.email)),u.phone,u.password,u.full_name,u.avatar,(u.is_active AND u.role::text='USER'),u.created_at,u.updated_at
      FROM legacy_account_split_users u WHERE NOT EXISTS(SELECT 1 FROM users s WHERE s.id=u.id)`);
    await runner.query(
      `CREATE TABLE user_providers (LIKE legacy_account_split_user_providers INCLUDING ALL)`,
    );
    await runner.query(
      `INSERT INTO user_providers SELECT p.* FROM legacy_account_split_user_providers p JOIN users u ON u.id=p.user_id WHERE p.provider::text='LOCAL'`,
    );
    await runner.query(
      `ALTER TABLE user_providers ADD CONSTRAINT user_providers_local_only CHECK(provider::text='LOCAL')`,
    );
    await runner.query(
      `CREATE TABLE user_permissions (LIKE legacy_account_split_user_permissions INCLUDING ALL)`,
    );
    await runner.query(
      `INSERT INTO user_permissions SELECT p.* FROM legacy_account_split_user_permissions p JOIN users u ON u.id=p.user_id`,
    );
    await runner.query(`CREATE TABLE patient_auth_providers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), patient_account_id uuid NOT NULL REFERENCES patient_accounts(id) ON DELETE RESTRICT,
      provider varchar NOT NULL CHECK(provider IN ('GOOGLE','FACEBOOK')), provider_user_id varchar NOT NULL, provider_email varchar,
      created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(provider,provider_user_id), UNIQUE(patient_account_id,provider)
    )`);
    // Multiple subjects for one provider require review rather than choosing a credential silently.
    const providerCollisions: unknown[] = await runner.query(
      `SELECT p.user_id,p.provider FROM legacy_account_split_user_providers p JOIN patient_accounts a ON a.id=p.user_id WHERE p.provider::text<>'LOCAL' GROUP BY p.user_id,p.provider HAVING count(*)>1`,
    );
    if (providerCollisions.length)
      throw new Error(
        'Patient accounts with multiple subjects for one OAuth provider require review',
      );
    await runner.query(
      `INSERT INTO patient_auth_providers(id,patient_account_id,provider,provider_user_id,provider_email,created_at) SELECT p.id,p.user_id,p.provider::text,p.provider_id,p.provider_email,p.created_at FROM legacy_account_split_user_providers p JOIN patient_accounts a ON a.id=p.user_id WHERE p.provider::text IN ('GOOGLE','FACEBOOK')`,
    );
    await runner.query(`CREATE TABLE patient_password_resets (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), patient_account_id uuid NOT NULL REFERENCES patient_accounts(id) ON DELETE RESTRICT,
      token_digest varchar NOT NULL UNIQUE, expires_at timestamptz NOT NULL, used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query(
      `CREATE INDEX patient_password_resets_account_idx ON patient_password_resets(patient_account_id)`,
    );
    await runner.query(
      `ALTER TABLE patients RENAME COLUMN user_id TO legacy_user_id`,
    );
    await runner.query(`ALTER TABLE patients ADD COLUMN patient_account_id uuid UNIQUE REFERENCES patient_accounts(id) ON DELETE RESTRICT, ADD COLUMN ownership_verified_at timestamptz,
      ADD CONSTRAINT patients_verified_ownership CHECK((patient_account_id IS NULL)=(ownership_verified_at IS NULL))`);
    await runner.query(`CREATE TABLE patient_profile_access (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), patient_account_id uuid NOT NULL REFERENCES patient_accounts(id) ON DELETE RESTRICT,
      patient_id uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
      relationship varchar NOT NULL, access_level varchar NOT NULL DEFAULT 'BOOKING_ONLY' CHECK(access_level IN ('FULL_ACCESS','BOOKING_ONLY','ADMINISTRATIVE')),
      status varchar NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK(status IN ('ACTIVE','PENDING_APPROVAL','REVOKED')),
      verified_at timestamptz, verified_by_staff_id uuid REFERENCES users(id) ON DELETE RESTRICT, is_legal_guardian boolean NOT NULL DEFAULT false, note text,
      is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      created_by uuid REFERENCES users(id), updated_by uuid REFERENCES users(id),
      UNIQUE(patient_account_id,patient_id), CHECK(status<>'ACTIVE' OR verified_at IS NOT NULL)
    )`);
    await runner.query(
      `CREATE INDEX patient_profile_access_patient_status_idx ON patient_profile_access(patient_id,status,is_active)`,
    );
    await runner.query(`INSERT INTO patient_profile_access(id,patient_account_id,patient_id,relationship,access_level,status,is_legal_guardian,note,is_active,created_at,updated_at)
      SELECT g.id,g.user_id,g.patient_id,g.relationship::text,CASE WHEN g.relationship::text='SELF' THEN 'FULL_ACCESS' ELSE 'BOOKING_ONLY' END,'PENDING_APPROVAL',g.is_legal_guardian,g.note,g.is_active,g.created_at,g.updated_at
      FROM legacy_account_split_user_patient_access g JOIN patient_accounts a ON a.id=g.user_id`);
    // Preserve old direct links as pending grants even where no access row existed.
    await runner.query(`INSERT INTO patient_profile_access(patient_account_id,patient_id,relationship,access_level,status)
      SELECT p.legacy_user_id,p.id,'SELF','FULL_ACCESS','PENDING_APPROVAL' FROM patients p JOIN patient_accounts a ON a.id=p.legacy_user_id
      ON CONFLICT(patient_account_id,patient_id) DO NOTHING`);
    await runner.query(`CREATE TABLE patient_profile_link_verifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), patient_account_id uuid NOT NULL REFERENCES patient_accounts(id) ON DELETE RESTRICT,
      patient_id uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT, token_digest varchar NOT NULL UNIQUE,
      relationship varchar NOT NULL, access_level varchar NOT NULL CHECK(access_level IN ('FULL_ACCESS','BOOKING_ONLY','ADMINISTRATIVE')),
      verified_by_staff_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, verification_reference varchar NOT NULL,
      expires_at timestamptz NOT NULL, used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query(
      `CREATE INDEX patient_profile_link_verifications_account_idx ON patient_profile_link_verifications(patient_account_id)`,
    );
    await runner.query(`CREATE TABLE patient_profile_requests (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), patient_account_id uuid NOT NULL REFERENCES patient_accounts(id) ON DELETE RESTRICT,
      request_key varchar NOT NULL, relationship varchar NOT NULL DEFAULT 'SELF', profile_data jsonb NOT NULL, status varchar NOT NULL DEFAULT 'PENDING_APPROVAL', reviewed_by_staff_id uuid REFERENCES users(id) ON DELETE RESTRICT,
      patient_id uuid REFERENCES patients(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query(
      `CREATE UNIQUE INDEX patient_profile_requests_pending_unique ON patient_profile_requests(patient_account_id,request_key) WHERE status='PENDING_APPROVAL'`,
    );
    await runner.query(
      `ALTER TABLE appointments ADD COLUMN legacy_booked_by_user_id uuid, ADD COLUMN booked_by_patient_account_id uuid REFERENCES patient_accounts(id) ON DELETE RESTRICT`,
    );
    await runner.query(
      `UPDATE appointments SET legacy_booked_by_user_id=booked_by_user_id`,
    );
    await runner.query(
      `UPDATE appointments SET booked_by_patient_account_id=booked_by_user_id, booked_by_user_id=NULL WHERE booked_by_user_id IN (SELECT id FROM patient_accounts)`,
    );
    await runner.query(
      `ALTER TABLE appointments ADD CONSTRAINT appointments_booker_type CHECK(NOT(booked_by_user_id IS NOT NULL AND booked_by_patient_account_id IS NOT NULL))`,
    );
    await runner.query(
      `CREATE INDEX appointments_patient_booker_date_idx ON appointments(booked_by_patient_account_id,appointment_date)`,
    );
    for (const name of ['notifications', 'audit_logs']) {
      await runner.query(
        `ALTER TABLE ${quote(name)} ADD COLUMN legacy_user_id uuid, ADD COLUMN patient_account_id uuid REFERENCES patient_accounts(id) ON DELETE RESTRICT`,
      );
      await runner.query(
        `ALTER TABLE ${quote(name)} ALTER COLUMN user_id DROP NOT NULL`,
      );
      await runner.query(
        `UPDATE ${quote(name)} SET legacy_user_id=user_id::uuid`,
      );
      await runner.query(
        `UPDATE ${quote(name)} SET patient_account_id=user_id::uuid, user_id=NULL WHERE user_id::text IN (SELECT id::text FROM patient_accounts)`,
      );
    }
    await runner.query(
      `ALTER TABLE notifications ADD CONSTRAINT notifications_recipient_type CHECK((user_id IS NOT NULL)::int+(patient_account_id IS NOT NULL)::int=1)`,
    );
    await runner.query(
      `CREATE INDEX notifications_patient_unread_idx ON notifications(patient_account_id,is_read)`,
    );
    const audit = await runner.getTable('audit_logs');
    for (const unique of audit?.uniques ?? [])
      if (
        unique.columnNames.length === 1 &&
        unique.columnNames[0] === 'user_id'
      )
        await runner.dropUniqueConstraint('audit_logs', unique);

    const tableRows: Array<{ table_name: string }> = await runner.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE'",
    );
    const tables = await runner.getTables(
      tableRows.map((row) => row.table_name),
    );
    for (const table of tables.filter(
      (table) =>
        !table.name.split('.').pop()!.startsWith('legacy_account_split_'),
    )) {
      const name = table.name;
      for (const column of ['created_by', 'updated_by']) {
        if (!table.findColumnByName(column)) continue;
        const patientColumn = `${column}_patient_account_id`;
        await runner.query(
          `ALTER TABLE ${quote(name)} ADD COLUMN ${quote(patientColumn)} uuid REFERENCES patient_accounts(id) ON DELETE RESTRICT`,
        );
        await runner.query(
          `UPDATE ${quote(name)} SET ${quote(patientColumn)}=${quote(column)}::uuid,${quote(column)}=NULL WHERE ${quote(column)}::text IN (SELECT id::text FROM patient_accounts)`,
        );
      }
      // Rebind known live references to the new staff-only table. Historical FK remains on patients.legacy_user_id.
      for (const foreignKey of table.foreignKeys) {
        if (
          foreignKey.referencedTableName.split('.').pop() !==
          'legacy_account_split_users'
        )
          continue;
        if (
          foreignKey.columnNames.length === 1 &&
          name.endsWith('patients') &&
          foreignKey.columnNames[0] === 'legacy_user_id'
        )
          continue;
        const columns = foreignKey.columnNames;
        const known =
          columns.length === 1 &&
          (['created_by', 'updated_by'].includes(columns[0]) ||
            (columns[0] === 'user_id' &&
              ['doctors', 'notifications', 'audit_logs'].includes(
                name.split('.').pop()!,
              )) ||
            (columns[0] === 'booked_by_user_id' &&
              name.endsWith('appointments')));
        if (!known)
          throw new Error(
            `Unrecognized legacy account FK ${name}.${columns.join(',')}; migration aborted without data loss`,
          );
        await runner.dropForeignKey(table, foreignKey);
        await runner.createForeignKey(
          name,
          new TableForeignKey({
            columnNames: columns,
            referencedTableName: 'users',
            referencedColumnNames: ['id'],
            onDelete: 'RESTRICT',
          }),
        );
      }
    }
    await this.staffForeignKey(runner, 'users', 'position_id', 'positions');
    for (const table of ['users', 'user_providers'])
      for (const column of ['created_by', 'updated_by'])
        await this.staffForeignKey(runner, table, column, 'users');
    await this.staffForeignKey(runner, 'user_providers', 'user_id', 'users');
    await this.staffForeignKey(runner, 'user_permissions', 'user_id', 'users');
    await this.staffForeignKey(
      runner,
      'user_permissions',
      'permission_id',
      'permissions',
    );
  }
  private async staffForeignKey(
    runner: QueryRunner,
    tableName: string,
    column: string,
    target: string,
  ) {
    const table = await runner.getTable(tableName);
    if (
      table?.findColumnByName(column) &&
      !table.foreignKeys.some((key) => key.columnNames.includes(column))
    ) {
      await runner.createForeignKey(
        tableName,
        new TableForeignKey({
          columnNames: [column],
          referencedTableName: target,
          referencedColumnNames: ['id'],
          onDelete: 'RESTRICT',
        }),
      );
    }
  }
  async down(): Promise<void> {
    throw new Error(
      'Automatic rollback would lose post-migration accounts. Use the retained legacy tables and a reviewed backup/forward migration.',
    );
  }
}
