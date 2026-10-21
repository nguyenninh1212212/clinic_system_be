import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { RedisService } from '../src/core/cache/redis-cache.service';
import { AccountActor, AccountType } from '../src/core/identity/account-type';
import { PasswordService } from '../src/core/identity/password.service';
import { SessionService } from '../src/core/identity/session.service';
import { AuthProvider, Gender, PatientAccessLevel, PatientRelationship, UserRole } from '../src/core/enums/commom.enum';
import { PatientAccountsService } from '../src/modules/patient_accounts/patient-accounts.service';
import { PasswordResetDeliveryService } from '../src/modules/patient_accounts/password-reset-delivery.service';
import { PatientAccount } from '../src/modules/patient_accounts/entities/patient-account.entity';
import { PatientAuthProvider } from '../src/modules/patient_accounts/entities/patient-auth-provider.entity';
import { PatientPasswordReset } from '../src/modules/patient_accounts/entities/patient-password-reset.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
import { PatientsService } from '../src/modules/patients/patients.service';
import { CacheHelper } from '../src/core/cache/cache.helper';
import { User } from '../src/modules/users/entities/user.entity';
import { PatientProfileAccess } from '../src/modules/user_patient_access/entities/user-patient-access.entity';
import { UserPatientAccessService } from '../src/modules/user_patient_access/user-patient-access.service';
import { SplitPatientAccounts1792500001000 } from '../src/migrations/1792500001000-SplitPatientAccounts';
import { CommerceAccessService } from '../src/modules/commerce/commerce-access/commerce-access.service';
import { PurchaseInvoicesService } from '../src/modules/invoices/purchase-invoices.service';
import { StockReservationsService } from '../src/modules/inventory/stock-reservations.service';
import { CommerceQueryDto } from '../src/modules/commerce/shared/dto/commerce-query.dto';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { Notification } from '../src/modules/notifications/entities/notification.entity';
import { AppointmentsService } from '../src/modules/appointments/appointments.service';
import { Appointment } from '../src/modules/appointments/entities/appointment.entity';
import { DoctorShift } from '../src/modules/doctors/entities/doctor-shift.entity';
import { ExaminationsService } from '../src/modules/examinations/examinations.service';
import { Examination } from '../src/modules/examinations/entities/examination.entity';
import { AppointmentsService as AppointmentGateway } from '../src/gateway/appointments/appointments.service';
import { RabbitMQService } from '../src/core/rabbitmq/rabbitmq.service';
import { WebSocketService, accountRoom } from '../src/gateway/websocket/websocket.service';
import { AppWebSocketGateway } from '../src/gateway/websocket/websocket.gateway';
import { Socket, Server } from 'socket.io';
import { MemoryRedis } from './helpers/memory-redis';
import { accountTestDatabase, destroyAccountTestDatabase } from './helpers/account-test-database';

jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));
const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('Separate patient and staff accounts on PostgreSQL', () => {
  let db: DataSource;
  let redis: MemoryRedis;
  let sessions: SessionService;
  let accounts: PatientAccountsService;
  let access: UserPatientAccessService;
  let commerce: CommerceAccessService;
  const passwords = new PasswordService();
  const jwt = new JwtService();
  const delivery = { assertConfigured: jest.fn(), send: jest.fn().mockResolvedValue(undefined) };
  const ids = Object.fromEntries(['patientAccount','doctorAccount','admin','guest','patient','appointment','exam','prescription','invoice','payment'].map(key => [key, randomUUID()]));
  const staff = { id: ids.admin, accountType: AccountType.STAFF, role: UserRole.ADMIN } as AccountActor;
  const oldSecret = process.env.JWT_SECRET;
  let hash: string;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'account-split-integration-secret-only';
    db = await accountTestDatabase(url!, false);
    hash = await passwords.hash('Password123');
    for (const [id, role, email] of [[ids.patientAccount,'USER','patient@legacy.test'],[ids.doctorAccount,'USER','doctor@legacy.test'],[ids.admin,'ADMIN','admin@legacy.test'],[ids.guest,'GUEST','guest@legacy.test']]) {
      await db.query('INSERT INTO users(id,role,email,full_name,password) VALUES($1,$2,$3,$3,$4)', [id,role,email,hash]);
    }
    await db.query("INSERT INTO doctors(id,user_id,license_number) VALUES($1,$1,'LEGACY-DOCTOR')", [ids.doctorAccount]);
    await db.query("INSERT INTO patients(id,full_name,user_id,created_by) VALUES($1,'Legacy Patient',$2,$2)", [ids.patient,ids.patientAccount]);
    await db.query("INSERT INTO user_patient_access(user_id,patient_id,relationship) VALUES($1,$2,'SELF')", [ids.patientAccount,ids.patient]);
    await db.query("INSERT INTO user_providers(user_id,provider,provider_id,provider_email,metadata) VALUES($1,'GOOGLE','patient-google-subject','patient@legacy.test','{\"legacy\":true}'),($2,'GOOGLE','doctor-google-subject','doctor@legacy.test','{\"doctor\":true}')", [ids.patientAccount,ids.doctorAccount]);
    await db.query("INSERT INTO appointments(id,patient_id,doctor_id,booked_by_user_id,appointment_date,status) VALUES($1,$2,$3,$4,'2027-01-01T01:00:00Z','COMPLETED')", [ids.appointment,ids.patient,ids.doctorAccount,ids.patientAccount]);
    await db.query('INSERT INTO examinations(id,appointment_id,doctor_id) VALUES($1,$2,$3)', [ids.exam,ids.appointment,ids.doctorAccount]);
    await db.query("INSERT INTO prescriptions(id,examination_id,status,valid_until) VALUES($1,$2,'ISSUED','2030-01-01')", [ids.prescription,ids.exam]);
    await db.query("INSERT INTO invoices(id,invoice_number,buyer_name,patient_id,prescription_id,status,total_amount,created_by) VALUES($1,'LEGACY-PAID','Legacy',$2,$3,'PAID',10000,$4)", [ids.invoice,ids.patient,ids.prescription,ids.patientAccount]);
    await db.query("INSERT INTO payments(id,invoice_id,method,provider,status,amount,expires_at) VALUES($1,$2,'CASH','CASH','SUCCESS',10000,now()+interval '1 day')", [ids.payment,ids.invoice]);
    await db.query("INSERT INTO notifications(title,message,type,link,user_id) VALUES('Private','Clinical','SYSTEM','/patient',$1)", [ids.patientAccount]);
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try { await new SplitPatientAccounts1792500001000().up(runner); await runner.commitTransaction(); }
    catch (error) { await runner.rollbackTransaction(); throw error; }
    finally { await runner.release(); }
    redis = new MemoryRedis();
    sessions = new SessionService(jwt, redis as unknown as RedisService, db);
    accounts = new PatientAccountsService(db, passwords, sessions, redis as unknown as RedisService, delivery as unknown as PasswordResetDeliveryService);
    access = new UserPatientAccessService(db);
    commerce = new CommerceAccessService(db, access);
  });
  afterAll(async () => { if (db) await destroyAccountTestDatabase(db); if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret; });
  afterEach(() => { jest.restoreAllMocks(); delivery.send.mockClear(); });

  async function account() {
    const registered = await accounts.register({ email: `${randomUUID()}@patient.test`, fullName: 'New Patient', password: 'Password123' });
    const actor = await sessions.authenticate(registered.accessToken, [AccountType.PATIENT]);
    return { ...registered, actor };
  }
  async function profile() { return db.getRepository(Patient).save({ fullName: 'Independent Clinical Profile', gender: Gender.OTHER }); }
  async function verified(actor: AccountActor, patientId: string, relationship = PatientRelationship.SELF, accessLevel = PatientAccessLevel.FULL_ACCESS) {
    const verification = await access.issueVerification(patientId, { patientAccountId: actor.id, relationship, accessLevel, verificationReference: 'CLINIC-IN-PERSON-VERIFICATION' }, staff);
    return access.redeemVerification(verification.verificationToken, actor);
  }

  it('preserves all original accounts/providers in archives and migrates only non-staff identities', async () => {
    const users = await db.getRepository(User).find();
    expect(users.map(user => user.id).sort()).toEqual([ids.admin,ids.doctorAccount].sort());
    expect(users.find(user => user.id === ids.doctorAccount)?.role).toBe(UserRole.STAFF);
    expect((await db.query('SELECT * FROM legacy_account_split_users')).length).toBe(4);
    expect((await db.query('SELECT * FROM legacy_account_split_user_providers')).length).toBe(2);
    expect(await db.getRepository(PatientAccount).count()).toBe(2);
    const [migrated] = await db.query('SELECT password FROM patient_accounts WHERE id=$1', [ids.patientAccount]);
    expect(migrated.password).toBe(hash);
    expect(await db.getRepository(PatientAuthProvider).count()).toBe(1);
    expect((await db.getRepository(PatientAccount).findOneByOrFail({ id: ids.guest })).isActive).toBe(false);
  });
  it('preserves clinical/financial statuses, booker identity, and audit provenance without inferring ownership', async () => {
    const [invoice] = await db.query('SELECT status,total_amount,created_by,created_by_patient_account_id FROM invoices WHERE id=$1', [ids.invoice]);
    expect(invoice).toMatchObject({ status: 'PAID', total_amount: '10000.00', created_by: null, created_by_patient_account_id: ids.patientAccount });
    const appointment = await db.getRepository(Appointment).findOneByOrFail({ id: ids.appointment });
    expect(appointment.status).toBe('COMPLETED');
    expect(appointment.bookedByPatientAccountId).toBe(ids.patientAccount);
    expect(appointment.bookedByUserId).toBeNull();
    expect((await db.query('SELECT status FROM payments WHERE id=$1', [ids.payment]))[0].status).toBe('SUCCESS');
    const patient = await db.getRepository(Patient).findOneByOrFail({ id: ids.patient });
    expect(patient.patientAccountId).toBeNull();
    expect(await access.profileIds(ids.patientAccount)).toEqual([]);
    const grant = await db.getRepository(PatientProfileAccess).findOneByOrFail({ patientAccountId: ids.patientAccount, patientId: ids.patient });
    expect(grant.status).toBe('PENDING_APPROVAL');
  });
  it('rolls back the entire migration on an unrecognized user foreign key', async () => {
    const other = await accountTestDatabase(url!, false);
    const runner = other.createQueryRunner();
    try {
      await other.query('CREATE TABLE external_identity_dependency(id uuid PRIMARY KEY,user_id uuid REFERENCES users(id))');
      await runner.startTransaction();
      await expect(new SplitPatientAccounts1792500001000().up(runner)).rejects.toThrow('Unrecognized');
      await runner.rollbackTransaction();
      expect(await runner.hasTable('users')).toBe(true);
      expect(await runner.hasTable('patient_accounts')).toBe(false);
      expect(await runner.hasTable('legacy_account_split_users')).toBe(false);
    } finally { if (runner.isTransactionActive) await runner.rollbackTransaction(); await runner.release(); await destroyAccountTestDatabase(other); }
  });
  it('local patient registration hashes the password and never creates or auto-matches a clinical profile', async () => {
    const count = await db.getRepository(Patient).count();
    const session = await account();
    const [stored] = await db.query('SELECT password FROM patient_accounts WHERE id=$1', [session.user.id]);
    expect(stored.password).not.toBe('Password123');
    expect(await passwords.compare('Password123',stored.password)).toBe(true);
    expect(await db.getRepository(Patient).count()).toBe(count);
    expect(await access.profileIds(session.user.id)).toEqual([]);
    await expect(accounts.login(session.user.email, 'wrong')).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('profile requests are idempotent and do not create records or grant access before verification', async () => {
    const session = await account();
    const patients = new PatientsService(db.getRepository(Patient), {} as CacheHelper, access);
    const count = await db.getRepository(Patient).count();
    const dto = { fullName: 'Pending profile', gender: Gender.MALE };
    const [first, second] = await Promise.all([
      patients.requestProfile(dto, session.user.id),
      patients.requestProfile(dto, session.user.id),
    ]);
    expect(first.id).toBe(second.id);
    expect(first.status).toBe('PENDING_APPROVAL');
    const family = await patients.requestProfile(dto, session.user.id, PatientRelationship.OTHER);
    expect(family.id).not.toBe(first.id);
    expect(family.relationship).toBe(PatientRelationship.OTHER);
    expect(await db.getRepository(Patient).count()).toBe(count);
    expect(await access.profileIds(session.user.id)).toEqual([]);
  });
  it('never auto-links an OAuth identity by matching a verified email', async () => {
    const local = await account();
    await expect(accounts.loginWithSocialProfile({ provider: AuthProvider.GOOGLE, providerId: randomUUID(), email: local.user.email, emailVerified: true })).rejects.toThrow('phương thức đã có');
    expect(await db.getRepository(PatientAuthProvider).countBy({ patientAccountId: local.user.id })).toBe(0);
  });
  it('OAuth only creates patient accounts even if its email belongs to a staff user', async () => {
    const staffCount = await db.getRepository(User).count();
    const session = await accounts.loginWithSocialProfile({ provider: AuthProvider.GOOGLE, providerId: 'doctor-google-subject', email: 'doctor@legacy.test', emailVerified: true });
    expect(session.user.accountType).toBe(AccountType.PATIENT);
    expect(session.user.id).not.toBe(ids.doctorAccount);
    expect(await db.getRepository(User).count()).toBe(staffCount);
    await expect(sessions.authenticate(session.accessToken, [AccountType.STAFF])).rejects.toBeInstanceOf(UnauthorizedException);
    expect(await access.profileIds(session.user.id)).toEqual([]);
  });
  it('does not adopt unverified third-party email as an account email', async () => {
    const session = await accounts.loginWithSocialProfile({ provider: AuthProvider.FACEBOOK, providerId: randomUUID(), email: 'patient@legacy.test', emailVerified: false });
    expect((await db.getRepository(PatientAccount).findOneByOrFail({ id: session.user.id })).email).toBeNull();
  });
  it('keeps sessions separate even when staff and patient IDs are identical', async () => {
    await db.getRepository(PatientAccount).save({ id: ids.admin, email: 'admin-as-patient@patient.test', fullName: 'Admin Patient', isActive: true });
    const medical = await sessions.issue(AccountType.STAFF, ids.admin);
    const patient = await sessions.issue(AccountType.PATIENT, ids.admin);
    expect(redis.data.has(sessions.key(AccountType.STAFF,ids.admin))).toBe(true);
    expect(redis.data.has(sessions.key(AccountType.PATIENT,ids.admin))).toBe(true);
    await sessions.logout(patient.refreshToken, AccountType.PATIENT);
    await expect(sessions.authenticate(medical.accessToken,[AccountType.STAFF])).resolves.toMatchObject({ id: ids.admin });
    await expect(sessions.authenticate(patient.accessToken,[AccountType.PATIENT])).rejects.toThrow();
    await expect(sessions.authenticate(medical.refreshToken,[AccountType.STAFF])).rejects.toThrow();
    await expect(sessions.refresh(medical.accessToken,AccountType.STAFF)).rejects.toThrow();
  });
  it('requires a scoped, expiring, one-time verification token before granting ownership', async () => {
    const owner = await account(), stranger = await account(), record = await profile();
    const issued = await access.issueVerification(record.id,{ patientAccountId: owner.actor.id, relationship: PatientRelationship.SELF, verificationReference: 'CLINIC-VERIFIED-IDENTITY' },staff);
    await expect(access.redeemVerification(issued.verificationToken,stranger.actor)).rejects.toThrow();
    await expect(access.assertPatientAccess(owner.actor,record.id)).rejects.toThrow();
    await access.redeemVerification(issued.verificationToken,owner.actor);
    await expect(access.assertPatientAccess(owner.actor,record.id)).resolves.toBeUndefined();
    await expect(access.redeemVerification(issued.verificationToken,owner.actor)).rejects.toThrow();
    expect((await db.getRepository(Patient).findOneByOrFail({ id: record.id })).patientAccountId).toBe(owner.actor.id);
  });
  it('BOOKING_ONLY family access cannot read clinical records, prescriptions or invoices', async () => {
    const family = await account(), record = await profile();
    await verified(family.actor,record.id,PatientRelationship.PARENT,PatientAccessLevel.BOOKING_ONLY);
    await expect(access.assertPatientAccess(family.actor,record.id,PatientAccessLevel.BOOKING_ONLY)).resolves.toBeUndefined();
    await expect(access.assertPatientAccess(family.actor,record.id)).rejects.toThrow();
    await expect(commerce.patient(family.actor,record.id)).rejects.toThrow();
    expect(await commerce.profileIds(family.actor)).toEqual([]);
  });
  it('only a verified owner can delegate access, and revocation immediately removes it', async () => {
    const owner = await account(), family = await account(), record = await profile();
    await verified(owner.actor,record.id);
    const dto = { patientAccountId: family.actor.id, patientId: record.id, relationship: PatientRelationship.CHILD, accessLevel: PatientAccessLevel.FULL_ACCESS };
    await expect(access.grantAccess(dto,family.actor)).rejects.toThrow();
    const grant = await access.grantAccess(dto,owner.actor);
    await expect(access.assertPatientAccess(family.actor,record.id)).resolves.toBeUndefined();
    await access.revokeAccess(grant.id,owner.actor);
    await expect(access.assertPatientAccess(family.actor,record.id)).rejects.toThrow();
  });
  it('patient IDs cannot inherit staff permissions or masquerade as the prescribing doctor', async () => {
    const actor = { ...staff, accountType: AccountType.PATIENT, role: UserRole.SUPER_ADMIN };
    expect(await commerce.allowed(actor,'INVOICE','READ')).toBe(false);
    await expect(commerce.noDoctor(actor)).rejects.toThrow();
    await expect(commerce.prescription({ ...actor,id: ids.doctorAccount },ids.prescription,true)).rejects.toThrow('bác sĩ');
  });
  it('invoice lists cannot retrieve unverified old clinical data', async () => {
    const service = new PurchaseInvoicesService(db,commerce,new StockReservationsService());
    const actor = { id: ids.patientAccount, accountType: AccountType.PATIENT, role: UserRole.USER };
    expect((await service.findAll(actor,new CommerceQueryDto())).data).toEqual([]);
    await expect(service.findOne(actor,ids.invoice)).rejects.toThrow();
  });
  it('staff can still book for an accountless patient and patient booking uses a separate foreign key', async () => {
    const record = await profile(), patient = await account();
    await verified(patient.actor,record.id,PatientRelationship.PARENT,PatientAccessLevel.BOOKING_ONLY);
    await db.getRepository(DoctorShift).save({ doctorId: ids.doctorAccount, workDate: '2029-01-02', startTime: '08:00', endTime: '09:00' });
    const gateway = { notifyBookingConfirmed: jest.fn() }, rabbit = { emitWithDelay: jest.fn() };
    const service = new AppointmentsService(db.getRepository(Appointment),db.getRepository(DoctorShift),new ExaminationsService(db.getRepository(Examination)),gateway as unknown as AppointmentGateway,rabbit as unknown as RabbitMQService,access,sessions);
    const dto = { patientId: record.id, doctorId: ids.doctorAccount, appointmentDate: '2029-01-02T01:00:00Z' };
    const booked = await service.create(dto,patient.actor);
    expect(booked.bookedByPatientAccountId).toBe(patient.actor.id);
    expect(booked.bookedByUserId).toBeNull();
    const walkIn = await service.create({ ...dto, appointmentDate: '2029-01-02T01:30:00Z' },staff);
    expect(walkIn.bookedByUserId).toBe(ids.admin);
    expect((await db.getRepository(Patient).findOneByOrFail({ id: record.id })).patientAccountId).toBeNull();
    expect(gateway.notifyBookingConfirmed).toHaveBeenCalledWith(patient.actor.id,expect.any(Object),AccountType.PATIENT);
  });
  it('notification read cannot reassign another recipient or cross account types', async () => {
    const patient = await account();
    const service = new NotificationsService(db.getRepository(Notification));
    const notification = await service.createNotification({ recipientType: AccountType.PATIENT, recipientId: patient.actor.id, title: 'Private', message: 'Personal', type: 'SYSTEM', link: '/patient' });
    await expect(service.readNotification({ ...staff,id: patient.actor.id },notification.id)).rejects.toThrow();
    expect((await db.getRepository(Notification).findOneByOrFail({ id: notification.id })).isRead).toBe(false);
    expect((await service.readNotification(patient.actor,notification.id)).isRead).toBe(true);
  });
  it('WebSocket uses type-specific rooms and rejects refresh/revoked tokens', async () => {
    const patient = await account();
    const sockets = new WebSocketService(sessions);
    const gateway = new AppWebSocketGateway(sockets,sessions);
    const client = { handshake: { auth: { token: patient.accessToken }, headers: {} }, data: {}, join: jest.fn().mockResolvedValue(undefined), emit: jest.fn(), disconnect: jest.fn() };
    await gateway.handleConnection(client as unknown as Socket);
    expect(client.join).toHaveBeenCalledWith(accountRoom(AccountType.PATIENT,patient.actor.id));
    expect(client.join).not.toHaveBeenCalledWith('accounts:STAFF');
    const refreshClient = { ...client, handshake: { auth: { token: patient.refreshToken }, headers: {} }, disconnect: jest.fn() };
    await gateway.handleConnection(refreshClient as unknown as Socket);
    expect(refreshClient.disconnect).toHaveBeenCalledWith(true);
    await sessions.logout(patient.refreshToken,AccountType.PATIENT);
    client.emit.mockClear();
    sockets.setServer({ in: jest.fn().mockReturnValue({ fetchSockets: jest.fn().mockResolvedValue([client]) }) } as unknown as Server);
    await sockets.emitToAccount(AccountType.PATIENT,patient.actor.id,'private',{});
    expect(client.emit).not.toHaveBeenCalled();
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });
  it('password reset stores only a digest, revokes sessions and cannot be replayed', async () => {
    const patient = await account();
    const response = await accounts.forgotPassword(patient.user.email);
    expect(response).not.toHaveProperty('token');
    const token = delivery.send.mock.calls[0][1] as string;
    const reset = await db.getRepository(PatientPasswordReset).findOneByOrFail({ patientAccountId: patient.actor.id });
    expect(reset.tokenDigest).not.toBe(token);
    await accounts.resetPassword(token,'NewPassword123');
    await expect(sessions.authenticate(patient.accessToken,[AccountType.PATIENT])).rejects.toThrow();
    await expect(accounts.resetPassword(token,'OtherPassword123')).rejects.toThrow();
    await expect(accounts.login(patient.user.email,'NewPassword123')).resolves.toMatchObject({ user: { id: patient.actor.id } });
    const missing = await accounts.forgotPassword('does-not-exist@patient.test');
    expect(missing).toEqual(response);
  });
});
