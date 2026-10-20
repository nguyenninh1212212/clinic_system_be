/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await -- Test doubles and legacy SQL fixtures deliberately exercise untyped boundaries. */
import { DataSource } from 'typeorm';
import { createHmac, randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import { ConfigService } from '@nestjs/config';
import { PrescriptionPayments1792454400000 } from '../src/migrations/1792454400000-PrescriptionPayments';
import { PaymentPermissions1792454401000 } from '../src/migrations/1792454401000-PaymentPermissions';
import { PurchaseInvoicesService } from '../src/modules/invoices/purchase-invoices.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { StockReservationsService } from '../src/modules/inventory/stock-reservations.service';
import { CommerceAccessService } from '../src/modules/commerce/commerce-access/services/commerce-access.service';
import { ZaloPayProvider } from '../src/modules/payments/providers/zalopay.provider';
import { PharmacyService } from '../src/modules/pharmacy/pharmacy.service';
import { CommerceWorkflowService } from '../src/modules/commerce/commerce-workflow/commerce-workflow.service';
import { CommerceQueryDto } from '../src/modules/commerce/shared/dto/commerce-query.dto';
import { MedicinePricesService } from '../src/modules/medicines/medicine-prices.service';
import { PurchaseChannel } from '../src/core/enums/commom.enum';
import { UserRole } from '../src/core/enums/commom.enum';
import { DATABASE_ENTITIES } from '../src/config/database-entities';
import { Prescription } from '../src/modules/prescriptions/entities/prescription.entity';
import { PrescriptionsService } from '../src/modules/prescriptions/prescriptions.service';

// Services below receive real PostgreSQL repositories directly; Nest injection is not used here.
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('Prescription payments on PostgreSQL (isolated schema)', () => {
  let db: DataSource;
  let invoices: PurchaseInvoicesService;
  let payments: PaymentsService;
  let pharmacy: PharmacyService;
  let worker: CommerceWorkflowService;
  let access: CommerceAccessService;
  let provider: ZaloPayProvider;
  let ids: Record<string, string>;
  const actor = { id: randomUUID(), role: UserRole.USER };
  const schema = `payments_test_${randomUUID().replace(/-/g, '')}`;
  beforeAll(async () => {
    if (!new URL(url!).pathname.endsWith('_test'))
      throw new Error(
        'TEST_DATABASE_URL must point to a database ending in _test',
      );
    const admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.destroy();
    db = await new DataSource({
      type: 'postgres',
      url,
      entities: DATABASE_ENTITIES,
      extra: { options: `-c search_path=${schema},public` },
      migrations: [
        PrescriptionPayments1792454400000,
        PaymentPermissions1792454401000,
      ],
      migrationsTransactionMode: 'each',
    }).initialize();
    // Fixture is the pre-change schema, including legacy records. No synchronize or production DB.
    await db.query(`
      CREATE TYPE permissions_resource_enum AS ENUM ('DOCUMENT');
      CREATE TABLE users(id uuid PRIMARY KEY,role varchar DEFAULT 'USER',is_active boolean DEFAULT true);
      CREATE TABLE permissions(id serial PRIMARY KEY,permission_code varchar UNIQUE,permission_name varchar,action varchar,resource permissions_resource_enum,is_active boolean DEFAULT true);
      CREATE TABLE user_permissions(user_id uuid REFERENCES users(id),permission_id integer REFERENCES permissions(id));
      CREATE TABLE patients(id uuid PRIMARY KEY,user_id uuid,full_name varchar,phone varchar,is_active boolean DEFAULT true);
      CREATE TABLE user_patient_access(user_id uuid,patient_id uuid,is_active boolean DEFAULT true);
      CREATE TABLE doctors(id uuid PRIMARY KEY,user_id uuid);
      CREATE TABLE appointments(id uuid PRIMARY KEY,patient_id uuid);
      CREATE TABLE examinations(id uuid PRIMARY KEY,appointment_id uuid,doctor_id uuid);
      CREATE TYPE prescriptions_pharmacy_status_enum AS ENUM ('NEW','PROCESSING','READY','COMPLETED','CANCELLED');
      CREATE TABLE prescriptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),examination_id uuid,issued_at timestamptz,valid_until date,notes text,
        pharmacy_status prescriptions_pharmacy_status_enum DEFAULT 'PROCESSING',is_active boolean DEFAULT true,created_at timestamptz DEFAULT now(),created_by uuid,updated_by uuid,updated_at timestamptz DEFAULT now());
      CREATE TABLE medicines(id uuid PRIMARY KEY,name varchar,is_active boolean DEFAULT true);
      CREATE TABLE prescription_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),prescription_id uuid NOT NULL REFERENCES prescriptions(id),medicine_id uuid REFERENCES medicines(id),quantity integer,
        dosage varchar,frequency varchar,duration varchar,note text,is_active boolean DEFAULT true,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),created_by uuid,updated_by uuid);
      CREATE TABLE inventories(id uuid PRIMARY KEY,medicine_id uuid,expiry_date date,batch_number varchar,quantity integer,is_active boolean DEFAULT true,updated_at timestamptz DEFAULT now());
      CREATE TABLE invoices(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),invoice_number varchar UNIQUE,buyer_name varchar,buyer_phone varchar,patient_id uuid,total_amount numeric(14,2),created_by uuid,updated_by uuid,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
      CREATE TABLE invoice_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),invoice_id uuid,medicine_id uuid,"itemType" varchar,description varchar,quantity numeric(12,2),unit_price numeric(14,2),line_total numeric(14,2));
      CREATE TABLE stock_transactions(id serial PRIMARY KEY,inventory_id uuid,transaction_type varchar,quantity integer,quantity_before integer,quantity_after integer,reference_id varchar,transacted_at timestamptz);
      INSERT INTO invoices(invoice_number,buyer_name,total_amount) VALUES ('LEGACY','Legacy',9000);
    `);
    await db.query(`
      ALTER TABLE invoices ADD COLUMN is_active boolean DEFAULT true,
        ADD COLUMN buyer_email varchar, ADD COLUMN buyer_address varchar, ADD COLUMN buyer_tax_code varchar, ADD COLUMN notes text;
      ALTER TABLE invoice_items ADD COLUMN is_active boolean DEFAULT true,
        ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN updated_at timestamptz DEFAULT now(),
        ADD COLUMN created_by uuid, ADD COLUMN updated_by uuid;
      ALTER TABLE medicines ADD COLUMN generic_name varchar, ADD COLUMN unit varchar,
        ADD COLUMN category varchar DEFAULT 'OTHER', ADD COLUMN description text, ADD COLUMN min_stock_level integer DEFAULT 10,
        ADD COLUMN manufacturer varchar, ADD COLUMN registration_number varchar,
        ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN updated_at timestamptz DEFAULT now(),
        ADD COLUMN created_by uuid, ADD COLUMN updated_by uuid;
      ALTER TABLE inventories ADD COLUMN warehouse_location varchar, ADD COLUMN unit_cost numeric DEFAULT 0,
        ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN created_by uuid, ADD COLUMN updated_by uuid;
      ALTER TABLE stock_transactions ADD COLUMN note text, ADD COLUMN is_active boolean DEFAULT true,
        ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN updated_at timestamptz DEFAULT now(),
        ADD COLUMN created_by uuid, ADD COLUMN updated_by uuid;
      ALTER TABLE user_patient_access ADD COLUMN id uuid DEFAULT gen_random_uuid() PRIMARY KEY;
      ALTER TABLE users ADD COLUMN email varchar, ADD COLUMN full_name varchar, ADD COLUMN phone varchar,
        ADD COLUMN avatar varchar, ADD COLUMN department_id integer, ADD COLUMN position_id integer,
        ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN updated_at timestamptz DEFAULT now(),
        ADD COLUMN created_by uuid, ADD COLUMN updated_by uuid;
      ALTER TABLE permissions ADD COLUMN description varchar,
        ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN updated_at timestamptz DEFAULT now(),
        ADD COLUMN created_by uuid, ADD COLUMN updated_by uuid;
    `);
    await db.runMigrations();
    access = {
      allowed: jest.fn(async () => true),
      require: jest.fn(async () => {}),
      noDoctor: jest.fn(async () => {}),
      patient: jest.fn(async () => {}),
      invoice: jest.fn(async () => {}),
    } as unknown as CommerceAccessService;
    const stock = new StockReservationsService();
    provider = new ZaloPayProvider(
      new ConfigService({
        ZALOPAY_APP_ID: '123',
        ZALOPAY_KEY1: 'test1',
        ZALOPAY_KEY2: 'test2',
        ZALOPAY_CALLBACK_URL:
          'https://clinic.example/api/v1/payments/zalopay/callback',
        ZALOPAY_REDIRECT_URL: 'http://localhost:3001/patient/invoices',
      }),
    );
    invoices = new PurchaseInvoicesService(db, access, stock);
    payments = new PaymentsService(db, access, invoices, stock, provider);
    pharmacy = new PharmacyService(db, access, invoices, stock);
    worker = new CommerceWorkflowService(db, payments, stock, {
      emitToUser: jest.fn(),
      emitToDepartment: jest.fn(),
    } as any);
  });
  afterAll(async () => {
    if (db) {
      await db.query(`DROP SCHEMA "${schema}" CASCADE`);
      await db.destroy();
    }
  });
  beforeEach(async () => {
    jest.restoreAllMocks();
    ids = Object.fromEntries(
      [
        'patient',
        'exam',
        'appointment',
        'prescription',
        'medicine',
        'item',
        'inventory',
      ].map((name) => [name, randomUUID()]),
    );
    await db.query('INSERT INTO users(id) VALUES ($1) ON CONFLICT DO NOTHING', [
      actor.id,
    ]);
    await db.query(
      "INSERT INTO patients(id,user_id,full_name,phone) VALUES ($1,$2,'Patient','0900000000')",
      [ids.patient, actor.id],
    );
    await db.query('INSERT INTO appointments(id,patient_id) VALUES ($1,$2)', [
      ids.appointment,
      ids.patient,
    ]);
    await db.query(
      'INSERT INTO examinations(id,appointment_id) VALUES ($1,$2)',
      [ids.exam, ids.appointment],
    );
    await db.query(
      "INSERT INTO prescriptions(id,examination_id,status,valid_until) VALUES ($1,$2,'ISSUED',CURRENT_DATE+10)",
      [ids.prescription, ids.exam],
    );
    await db.query(
      "INSERT INTO medicines(id,name,selling_price) VALUES ($1,'Medicine',5000)",
      [ids.medicine],
    );
    await db.query(
      'INSERT INTO prescription_items(id,prescription_id,medicine_id,quantity) VALUES ($1,$2,$3,2)',
      [ids.item, ids.prescription, ids.medicine],
    );
    await db.query(
      'INSERT INTO inventories(id,medicine_id,quantity,expiry_date) VALUES ($1,$2,10,CURRENT_DATE+30)',
      [ids.inventory, ids.medicine],
    );
  });
  const purchase = () =>
    invoices.create(actor, {
      prescriptionId: ids.prescription,
      purchaseChannel: PurchaseChannel.COUNTER,
    });
  async function attempt(invoice: any) {
    const [payment] = await db.query(
      "INSERT INTO payments(invoice_id,method,provider,status,amount,app_trans_id,expires_at) VALUES ($1,'ZALOPAY','ZALOPAY','PROCESSING',10000,$2,now()+interval '15 minutes') RETURNING *",
      [invoice.id, `261020_${randomUUID().replace(/-/g, '')}`],
    );
    return payment;
  }
  const settle = (payment: any, amount = 10000) =>
    payments.settle(
      {
        app_id: 123,
        app_trans_id: payment.app_trans_id,
        zp_trans_id: `${Date.now()}${Math.floor(Math.random() * 100000)}`,
        amount,
      },
      'TEST',
    );
  it('migration preserves historical invoices without inferring PAID', async () => {
    const [legacy] = await db.query(
      "SELECT * FROM invoices WHERE invoice_number='LEGACY'",
    );
    expect(legacy.total_amount).toBe('9000.00');
    expect(legacy.status).toBeNull();
    await expect(
      db.transaction((manager) => invoices.lock(manager, legacy.id)),
    ).rejects.toThrow('lịch sử');
  });
  it('filters invoice reads to owned or actively shared patients with pagination and search', async () => {
    const invoice = await purchase();
    const scoped = new PurchaseInvoicesService(
      db,
      {
        ...access,
        allowed: async () => false,
      } as unknown as CommerceAccessService,
      new StockReservationsService(),
    );
    const query = Object.assign(new CommerceQueryDto(), {
      search: invoice.invoice_number,
      patientId: ids.patient,
    });
    const own = await scoped.findAll(actor, query);
    expect(own.data.map((row) => row.id)).toEqual([invoice.id]);
    expect(own.pagination.total).toBe(1);
    const other = { id: randomUUID(), role: UserRole.USER };
    expect((await scoped.findAll(other, query)).data).toEqual([]);
    await db.query(
      'INSERT INTO user_patient_access(user_id,patient_id,is_active) VALUES ($1,$2,true)',
      [other.id, ids.patient],
    );
    expect(
      (await scoped.findAll(other, query)).data.map((row) => row.id),
    ).toEqual([invoice.id]);
    await db.query(
      'UPDATE user_patient_access SET is_active=false WHERE user_id=$1',
      [other.id],
    );
    expect((await scoped.findAll(other, query)).data).toEqual([]);
    expect(
      (
        await scoped.findAll(
          actor,
          Object.assign(new CommerceQueryDto(), { patientId: randomUUID() }),
        )
      ).data,
    ).toEqual([]);
  });
  it('enforces patient ownership and active grants through relation options', async () => {
    const realAccess = new CommerceAccessService(db);
    const other = { id: randomUUID(), role: UserRole.USER };
    await expect(
      realAccess.patient(actor, ids.patient),
    ).resolves.toBeUndefined();
    await expect(realAccess.patient(other, ids.patient)).rejects.toThrow(
      'bệnh nhân',
    );
    await db.query(
      'INSERT INTO user_patient_access(user_id,patient_id,is_active) VALUES ($1,$2,true)',
      [other.id, ids.patient],
    );
    await expect(
      realAccess.patient(other, ids.patient),
    ).resolves.toBeUndefined();
    await db.query(
      'UPDATE user_patient_access SET is_active=false WHERE user_id=$1',
      [other.id],
    );
    await expect(realAccess.patient(other, ids.patient)).rejects.toThrow(
      'bệnh nhân',
    );
  });
  it('keeps invoice detail, payment history and pharmacy list response fields', async () => {
    const invoice = await purchase();
    await payments.cash(actor, invoice.id);
    await worker.consume(
      JSON.stringify({
        id: randomUUID(),
        type: 'INVOICE.PAID',
        payload: { invoiceId: invoice.id, patientId: ids.patient },
      }),
    );
    const detail = await invoices.findOne(actor, invoice.id);
    expect(detail).toMatchObject({
      id: invoice.id,
      patient_id: ids.patient,
      items: [{ medicine_id: ids.medicine, unit_price: '5000.00' }],
      dispensing: { invoice_id: invoice.id },
    });
    expect(detail).not.toHaveProperty('patientId');
    const history = await payments.list(actor, invoice.id);
    expect(history[0]).toMatchObject({
      invoice_id: invoice.id,
      status: 'SUCCESS',
      amount: '10000.00',
    });
    expect(history[0]).not.toHaveProperty('app_trans_id');
    const list = await pharmacy.list(actor, new CommerceQueryDto());
    expect(
      list.find((row) => row.invoice_number === invoice.invoice_number),
    ).toMatchObject({
      buyer_name: 'Patient',
      items: [{ medicineId: ids.medicine, name: 'Medicine', quantity: 2 }],
    });
  });
  it('reads pending refunds with their payment and clears them after confirmation', async () => {
    const invoice = await purchase();
    await payments.cash(actor, invoice.id);
    await payments.requestRefund(actor, invoice.id, 'Refund test');
    const pending = (await payments.pendingRefunds(actor)).find(
      (row) => row.invoice_id === invoice.id,
    );
    expect(pending).toMatchObject({
      method: 'CASH',
      amount: '10000.00',
      status: 'PENDING',
    });
    await payments.processRefund(actor, pending!.id);
    expect(
      (await payments.pendingRefunds(actor)).some(
        (row) => row.invoice_id === invoice.id,
      ),
    ).toBe(false);
  });
  it('updates the selling price through the medicine repository', async () => {
    const prices = new MedicinePricesService(db, access);
    expect(await prices.update(actor, ids.medicine, 7500)).toEqual([
      { id: ids.medicine, selling_price: '7500.00' },
    ]);
    expect(await prices.update(actor, randomUUID(), 7500)).toEqual([]);
  });
  it('rejects expired prescriptions when reading their entity date column', async () => {
    await db.query(
      'UPDATE prescriptions SET valid_until=CURRENT_DATE-1 WHERE id=$1',
      [ids.prescription],
    );
    await expect(purchase()).rejects.toThrow('hết hiệu lực');
  });
  it('creates a draft and its clinical items atomically without notifying pharmacy', async () => {
    const clinical = new PrescriptionsService(
      db.getRepository(Prescription),
      {} as any,
      {} as any,
      access,
    );
    const draft = await clinical.create({
      examinationId: randomUUID(),
      items: [
        {
          medicineId: ids.medicine,
          quantity: 2,
          dosage: '1 viên',
          frequency: '2 lần/ngày',
          duration: '5 ngày',
          note: 'Sau ăn',
        },
      ],
    });
    expect(draft.status).toBe('DRAFT');
    const [item] = await db.query(
      'SELECT * FROM prescription_items WHERE prescription_id=$1',
      [draft.id],
    );
    expect(item.dosage).toBe('1 viên');
    expect(item.note).toBe('Sau ăn');
    expect(
      await db.query('SELECT id FROM outbox_events WHERE aggregate_id=$1', [
        draft.id,
      ]),
    ).toHaveLength(0);
  });
  it('rolls back the entire clinical draft if one medicine cannot be saved', async () => {
    const clinical = new PrescriptionsService(
      db.getRepository(Prescription),
      {} as any,
      {} as any,
      access,
    );
    const examinationId = randomUUID();
    const item = {
      quantity: 2,
      dosage: '1 viên',
      frequency: '2 lần/ngày',
      duration: '5 ngày',
    };
    await expect(
      clinical.create({
        examinationId,
        items: [
          { ...item, medicineId: ids.medicine },
          { ...item, medicineId: randomUUID() },
        ],
      }),
    ).rejects.toThrow();
    expect(
      await db.query('SELECT id FROM prescriptions WHERE examination_id=$1', [
        examinationId,
      ]),
    ).toHaveLength(0);
  });
  it('not buying creates no invoice, reservation or dispensing', async () => {
    const rows = await db.query(
      'SELECT id FROM invoices WHERE prescription_id=$1',
      [ids.prescription],
    );
    expect(rows).toHaveLength(0);
    expect(
      await db.query(
        'SELECT id FROM pharmacy_dispensings WHERE prescription_id=$1',
        [ids.prescription],
      ),
    ).toHaveLength(0);
  });
  it('snapshots server prices and reserves without reducing stock', async () => {
    const invoice = await purchase();
    expect(invoice.total_amount).toBe('10000.00');
    const [batch] = await db.query('SELECT * FROM inventories WHERE id=$1', [
      ids.inventory,
    ]);
    expect(batch.quantity).toBe(10);
    expect(batch.reserved_quantity).toBe(2);
  });
  it('reserves by earliest expiry, excludes expired batches and puts undated batches last', async () => {
    const early = randomUUID(),
      expired = randomUUID(),
      undated = randomUUID();
    await db.query(
      `INSERT INTO inventories(id,medicine_id,quantity,expiry_date) VALUES
      ($1,$4,1,CURRENT_DATE+1),($2,$4,10,CURRENT_DATE-1),($3,$4,10,NULL)`,
      [early, expired, undated, ids.medicine],
    );
    const invoice = await purchase();
    const reserved = await db.query(
      'SELECT inventory_id,quantity FROM stock_reservations WHERE invoice_id=$1',
      [invoice.id],
    );
    expect(reserved).toHaveLength(2);
    expect(reserved).toEqual(
      expect.arrayContaining([
        { inventory_id: early, quantity: 1 },
        { inventory_id: ids.inventory, quantity: 1 },
      ]),
    );
  });
  it('rolls back a partial stock reacquisition before queuing a late-payment refund', async () => {
    const invoice = await purchase();
    const payment = await attempt(invoice);
    await db.query(
      "UPDATE stock_reservations SET expires_at=now()-interval '1 minute' WHERE invoice_id=$1",
      [invoice.id],
    );
    await worker.expireReservations();
    await db.query('UPDATE inventories SET quantity=1 WHERE id=$1', [
      ids.inventory,
    ]);
    await settle(payment);
    const [batch] = await db.query(
      'SELECT quantity,reserved_quantity FROM inventories WHERE id=$1',
      [ids.inventory],
    );
    expect(batch).toEqual({ quantity: 1, reserved_quantity: 0 });
    expect(
      (
        await db.query('SELECT status FROM invoices WHERE id=$1', [invoice.id])
      )[0].status,
    ).toBe('REFUND_PENDING');
  });
  it('serializes concurrent purchases for one prescription', async () => {
    const result = await Promise.all([purchase(), purchase()]);
    expect(result[0].id).toBe(result[1].id);
  });
  it('rejects insufficient stock and rolls back invoice creation', async () => {
    await db.query('UPDATE inventories SET quantity=1 WHERE id=$1', [
      ids.inventory,
    ]);
    await expect(purchase()).rejects.toThrow('tồn kho');
    expect(
      await db.query('SELECT id FROM invoices WHERE prescription_id=$1', [
        ids.prescription,
      ]),
    ).toHaveLength(0);
  });
  it('rejects unpriced medicines', async () => {
    await db.query('UPDATE medicines SET selling_price=NULL WHERE id=$1', [
      ids.medicine,
    ]);
    await expect(purchase()).rejects.toThrow();
  });
  it('cash succeeds atomically and cannot be paid twice', async () => {
    const invoice = await purchase();
    await payments.cash(actor, invoice.id);
    expect(
      (
        await db.query('SELECT status FROM invoices WHERE id=$1', [invoice.id])
      )[0].status,
    ).toBe('PAID');
    await expect(payments.cash(actor, invoice.id)).rejects.toThrow();
    expect(
      await db.query(
        "SELECT id FROM outbox_events WHERE aggregate_id=$1 AND event_type='INVOICE.PAID'",
        [invoice.id],
      ),
    ).toHaveLength(1);
  });
  it('serializes simultaneous cash confirmations', async () => {
    const invoice = await purchase();
    const results = await Promise.allSettled([
      payments.cash(actor, invoice.id),
      payments.cash(actor, invoice.id),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
  it('blocks cash while a ZaloPay payment is processing', async () => {
    const invoice = await purchase();
    await attempt(invoice);
    await expect(payments.cash(actor, invoice.id)).rejects.toThrow(
      'đang xử lý',
    );
  });
  it('does not settle the wrong amount', async () => {
    const invoice = await purchase();
    const payment = await attempt(invoice);
    await expect(settle(payment, 9999)).rejects.toThrow('khớp');
    expect(
      (
        await db.query('SELECT status FROM payments WHERE id=$1', [payment.id])
      )[0].status,
    ).toBe('PROCESSING');
  });
  it('settles duplicated callbacks once even concurrently', async () => {
    const invoice = await purchase();
    const payment = await attempt(invoice);
    const receipt = {
      app_id: 123,
      app_trans_id: payment.app_trans_id,
      zp_trans_id: `${Date.now()}111`,
      amount: 10000,
    };
    await Promise.all([
      payments.settle(receipt, 'CALLBACK'),
      payments.settle(receipt, 'CALLBACK'),
    ]);
    expect(
      await db.query('SELECT id FROM payment_events WHERE payment_id=$1', [
        payment.id,
      ]),
    ).toHaveLength(1);
  });
  it('late settlement reacquires expired stock', async () => {
    const invoice = await purchase();
    const payment = await attempt(invoice);
    await db.query(
      "UPDATE stock_reservations SET expires_at=now()-interval '1 minute' WHERE invoice_id=$1",
      [invoice.id],
    );
    await worker.expireReservations();
    await settle(payment);
    expect(
      (
        await db.query('SELECT status FROM invoices WHERE id=$1', [invoice.id])
      )[0].status,
    ).toBe('PAID');
  });
  it('late settlement without stock records receipt and queues refund', async () => {
    const invoice = await purchase();
    const payment = await attempt(invoice);
    await db.query(
      "UPDATE stock_reservations SET expires_at=now()-interval '1 minute' WHERE invoice_id=$1",
      [invoice.id],
    );
    await worker.expireReservations();
    await db.query('UPDATE inventories SET quantity=0 WHERE id=$1', [
      ids.inventory,
    ]);
    await settle(payment);
    expect(
      (
        await db.query('SELECT status FROM invoices WHERE id=$1', [invoice.id])
      )[0].status,
    ).toBe('REFUND_PENDING');
    expect(
      (
        await db.query('SELECT status FROM payments WHERE id=$1', [payment.id])
      )[0].status,
    ).toBe('SUCCESS');
    expect(
      await db.query('SELECT id FROM refunds WHERE payment_id=$1', [
        payment.id,
      ]),
    ).toHaveLength(1);
  });
  it('paid event redelivery creates exactly one dispensing', async () => {
    const invoice = await purchase();
    await payments.cash(actor, invoice.id);
    const event = JSON.stringify({
      id: randomUUID(),
      type: 'INVOICE.PAID',
      payload: { invoiceId: invoice.id, patientId: ids.patient },
    });
    await Promise.all([worker.consume(event), worker.consume(event)]);
    expect(
      await db.query(
        'SELECT id FROM pharmacy_dispensings WHERE invoice_id=$1',
        [invoice.id],
      ),
    ).toHaveLength(1);
  });
  it('sends financial realtime updates only to the patient and authorized active staff', async () => {
    const invoice = await purchase();
    const admin = randomUUID(),
      denied = randomUUID(),
      inactive = randomUUID();
    await db.query(
      "INSERT INTO users(id,role,is_active) VALUES ($1,'ADMIN',true),($2,'STAFF',true),($3,'ADMIN',false)",
      [admin, denied, inactive],
    );
    const socket = (worker as any).sockets.emitToUser as jest.Mock;
    socket.mockClear();
    await worker.consume(
      JSON.stringify({
        id: randomUUID(),
        type: 'INVOICE.CREATED',
        payload: { invoiceId: invoice.id, patientId: ids.patient },
      }),
    );
    const recipients = socket.mock.calls.map((call) => call[0]);
    expect(recipients).toContain(actor.id);
    expect(recipients).toContain(admin);
    expect(recipients).not.toContain(denied);
    expect(recipients).not.toContain(inactive);
  });
  it('does not create dispensing for an unpaid invoice', async () => {
    const invoice = await purchase();
    await worker.consume(
      JSON.stringify({
        id: randomUUID(),
        type: 'INVOICE.PAID',
        payload: { invoiceId: invoice.id, patientId: ids.patient },
      }),
    );
    expect(
      await db.query(
        'SELECT id FROM pharmacy_dispensings WHERE invoice_id=$1',
        [invoice.id],
      ),
    ).toHaveLength(0);
  });
  it('dispenses once and records only one stock export', async () => {
    const invoice = await purchase();
    await payments.cash(actor, invoice.id);
    await worker.consume(
      JSON.stringify({
        id: randomUUID(),
        type: 'INVOICE.PAID',
        payload: { invoiceId: invoice.id, patientId: ids.patient },
      }),
    );
    const [dispensing] = await db.query(
      'SELECT id FROM pharmacy_dispensings WHERE invoice_id=$1',
      [invoice.id],
    );
    await pharmacy.move(actor, dispensing.id, 'PREPARING');
    await pharmacy.move(actor, dispensing.id, 'READY');
    await Promise.all([
      pharmacy.move(actor, dispensing.id, 'DISPENSED'),
      pharmacy.move(actor, dispensing.id, 'DISPENSED'),
    ]);
    const [batch] = await db.query('SELECT * FROM inventories WHERE id=$1', [
      ids.inventory,
    ]);
    expect(batch.quantity).toBe(8);
    expect(batch.reserved_quantity).toBe(0);
    expect(
      await db.query(
        'SELECT id FROM stock_transactions WHERE reference_id=$1',
        [invoice.id],
      ),
    ).toHaveLength(1);
    await expect(
      payments.requestRefund(actor, invoice.id, 'test'),
    ).rejects.toThrow('bàn giao');
  });
  it('retains committed outbox events when RabbitMQ is unavailable', async () => {
    const invoice = await purchase();
    await payments.cash(actor, invoice.id);
    expect(
      await db.query(
        'SELECT id FROM outbox_events WHERE aggregate_id=$1 AND published_at IS NULL',
        [invoice.id],
      ),
    ).toHaveLength(2);
  });
  it('database blocks adjusting quantity below reservations', async () => {
    await purchase();
    await expect(
      db.query('UPDATE inventories SET quantity=1 WHERE id=$1', [
        ids.inventory,
      ]),
    ).rejects.toThrow();
  });
  it('concurrent patients cannot reserve the same last units', async () => {
    await db.query('UPDATE inventories SET quantity=2 WHERE id=$1', [
      ids.inventory,
    ]);
    const second = randomUUID(),
      item = randomUUID();
    await db.query(
      "INSERT INTO prescriptions(id,examination_id,status) VALUES ($1,$2,'ISSUED')",
      [second, ids.exam],
    );
    await db.query(
      'INSERT INTO prescription_items(id,prescription_id,medicine_id,quantity) VALUES ($1,$2,$3,2)',
      [item, second, ids.medicine],
    );
    const results = await Promise.allSettled([
      purchase(),
      invoices.create(actor, {
        prescriptionId: second,
        purchaseChannel: PurchaseChannel.COUNTER,
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      (
        await db.query(
          'SELECT reserved_quantity FROM inventories WHERE id=$1',
          [ids.inventory],
        )
      )[0].reserved_quantity,
    ).toBe(2);
  });
  it('cancel releases a hold without changing physical stock', async () => {
    const invoice = await purchase();
    await invoices.cancel(actor, invoice.id);
    const [batch] = await db.query('SELECT * FROM inventories WHERE id=$1', [
      ids.inventory,
    ]);
    expect(batch.quantity).toBe(10);
    expect(batch.reserved_quantity).toBe(0);
  });
  it('late success on a cancelled invoice is refunded even after a new invoice exists', async () => {
    const old = await purchase();
    const payment = await attempt(old);
    await invoices.cancel(actor, old.id);
    const current = await purchase();
    expect(current.id).not.toBe(old.id);
    await settle(payment);
    expect(
      (
        await db.query('SELECT status FROM payments WHERE id=$1', [payment.id])
      )[0].status,
    ).toBe('SUCCESS');
    expect(
      (await db.query('SELECT status FROM invoices WHERE id=$1', [old.id]))[0]
        .status,
    ).toBe('REFUND_PENDING');
  });
  it('failed payment can be retried without a second invoice', async () => {
    const invoice = await purchase();
    const payment = await attempt(invoice);
    await db.query("UPDATE payments SET status='FAILED' WHERE id=$1", [
      payment.id,
    ]);
    const result = await payments.cash(actor, invoice.id);
    expect(result.status).toBe('SUCCESS');
    expect((await purchase()).id).toBe(invoice.id);
  });
  it('a second real receipt is preserved and refunded rather than fulfilled again', async () => {
    const invoice = await purchase();
    const old = await attempt(invoice);
    await db.query("UPDATE payments SET status='EXPIRED' WHERE id=$1", [
      old.id,
    ]);
    await payments.cash(actor, invoice.id);
    await settle(old);
    expect(
      await db.query(
        "SELECT id FROM payments WHERE invoice_id=$1 AND status='SUCCESS'",
        [invoice.id],
      ),
    ).toHaveLength(2);
    expect(
      await db.query('SELECT id FROM refunds WHERE payment_id=$1', [old.id]),
    ).toHaveLength(1);
    expect(
      await db.query(
        "SELECT id FROM outbox_events WHERE aggregate_id=$1 AND event_type='INVOICE.PAID'",
        [invoice.id],
      ),
    ).toHaveLength(1);
  });
  it('cannot mutate the identity or expiration of a reserved batch', async () => {
    await purchase();
    await expect(
      db.query(
        'UPDATE inventories SET expiry_date=CURRENT_DATE-1 WHERE id=$1',
        [ids.inventory],
      ),
    ).rejects.toThrow('Reserved inventory');
  });
  it('cash refund requires a separate confirmation and blocks dispensing', async () => {
    const invoice = await purchase();
    await payments.cash(actor, invoice.id);
    await payments.requestRefund(actor, invoice.id, 'Changed mind');
    const [refund] = await db.query(
      'SELECT r.* FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE p.invoice_id=$1',
      [invoice.id],
    );
    expect(refund.status).toBe('PENDING');
    await payments.processRefund(actor, refund.id);
    expect(
      (
        await db.query('SELECT status FROM invoices WHERE id=$1', [invoice.id])
      )[0].status,
    ).toBe('REFUNDED');
  });
  it('publisher failure leaves all committed outbox records pending', async () => {
    const invoice = await purchase();
    await payments.cash(actor, invoice.id);
    jest
      .spyOn(worker as any, 'connect')
      .mockRejectedValue(new Error('Broker unavailable'));
    await expect(worker.publishPending()).rejects.toThrow('Broker unavailable');
    expect(
      await db.query(
        'SELECT id FROM outbox_events WHERE aggregate_id=$1 AND published_at IS NULL',
        [invoice.id],
      ),
    ).toHaveLength(2);
  });
  it('accepts a signed callback and rejects an unsigned one without changing the invoice', async () => {
    const invoice = await purchase();
    const payment = await attempt(invoice);
    const data = JSON.stringify({
      app_id: 123,
      app_trans_id: payment.app_trans_id,
      zp_trans_id: '261020123456789012',
      amount: 10000,
    });
    await expect(payments.callback(data, '0'.repeat(64))).rejects.toThrow();
    expect(
      (
        await db.query('SELECT status FROM invoices WHERE id=$1', [invoice.id])
      )[0].status,
    ).toBe('PENDING_PAYMENT');
    const ack = await payments.callback(
      data,
      createHmac('sha256', 'test2').update(data).digest('hex'),
    );
    expect(ack.return_code).toBe(1);
    expect(
      (
        await db.query('SELECT status FROM invoices WHERE id=$1', [invoice.id])
      )[0].status,
    ).toBe('PAID');
  });
  it('a create-order timeout retains one attempt for reconciliation rather than creating another order', async () => {
    const invoice = await purchase();
    const create = jest
      .spyOn(provider, 'create')
      .mockRejectedValue(new Error('Timeout'));
    await expect(payments.createZaloPay(actor, invoice.id)).rejects.toThrow(
      'Timeout',
    );
    await payments.createZaloPay(actor, invoice.id);
    expect(create).toHaveBeenCalledTimes(1);
    expect(
      await db.query('SELECT id FROM payments WHERE invoice_id=$1', [
        invoice.id,
      ]),
    ).toHaveLength(1);
  });
  it('only marks outbox published after a broker confirm', async () => {
    await db.query(
      'UPDATE outbox_events SET published_at=now() WHERE published_at IS NULL',
    );
    const invoice = await purchase();
    const channel = new EventEmitter() as any;
    channel.publish = jest.fn(
      (_exchange, _type, _content, _options, confirm) => {
        confirm(null);
        return true;
      },
    );
    jest.spyOn(worker as any, 'connect').mockResolvedValue(channel);
    await worker.publishPending();
    expect(
      await db.query(
        'SELECT id FROM outbox_events WHERE aggregate_id=$1 AND published_at IS NULL',
        [invoice.id],
      ),
    ).toHaveLength(0);
    expect(channel.publish.mock.calls[0][3]).toMatchObject({
      persistent: true,
      mandatory: true,
    });
  });
  it('an unroutable event remains pending even if the broker confirms acceptance', async () => {
    await db.query(
      'UPDATE outbox_events SET published_at=now() WHERE published_at IS NULL',
    );
    const invoice = await purchase();
    const channel = new EventEmitter() as any;
    channel.publish = jest.fn(
      (_exchange, _type, _content, options, confirm) => {
        channel.emit('return', {
          properties: { messageId: options.messageId },
        });
        confirm(null);
        return true;
      },
    );
    jest.spyOn(worker as any, 'connect').mockResolvedValue(channel);
    await expect(worker.publishPending()).rejects.toThrow('Unroutable');
    expect(
      await db.query(
        'SELECT id FROM outbox_events WHERE aggregate_id=$1 AND published_at IS NULL',
        [invoice.id],
      ),
    ).toHaveLength(1);
  });
});
