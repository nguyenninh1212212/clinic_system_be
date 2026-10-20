import { MigrationInterface, QueryRunner } from 'typeorm';

/** Additive migration for an existing clinic database. Never infers historical payments. */
export class PrescriptionPayments1792454400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE prescriptions ADD COLUMN status varchar NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT','ISSUED','CANCELLED'));
      ALTER TABLE medicines ADD COLUMN selling_price numeric(14,2)
        CHECK (selling_price IS NULL OR (selling_price > 0 AND selling_price = trunc(selling_price)));
      ALTER TABLE inventories ADD COLUMN reserved_quantity integer NOT NULL DEFAULT 0;
      ALTER TABLE inventories ADD CONSTRAINT inventory_reservation_bounds
        CHECK (quantity >= 0 AND reserved_quantity >= 0 AND reserved_quantity <= quantity);
      CREATE FUNCTION protect_reserved_batch() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD.reserved_quantity > 0 AND (NEW.medicine_id IS DISTINCT FROM OLD.medicine_id
          OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date OR NEW.is_active IS DISTINCT FROM OLD.is_active
          OR NEW.batch_number IS DISTINCT FROM OLD.batch_number) THEN
          RAISE EXCEPTION 'Reserved inventory batch cannot be reassigned or disabled';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER protect_reserved_batch BEFORE UPDATE ON inventories
        FOR EACH ROW EXECUTE FUNCTION protect_reserved_batch();
      ALTER TABLE invoices ADD COLUMN prescription_id uuid REFERENCES prescriptions(id) ON DELETE RESTRICT,
        ADD COLUMN purchase_channel varchar CHECK (purchase_channel IN ('COUNTER','ONLINE')),
        ADD COLUMN status varchar CHECK (status IN ('PENDING_PAYMENT','PAID','CANCELLED','REFUND_PENDING','REFUNDED')),
        ADD COLUMN subtotal numeric(14,2), ADD COLUMN paid_at timestamptz, ADD COLUMN cancelled_at timestamptz;
      ALTER TABLE invoice_items ADD COLUMN prescription_item_id uuid REFERENCES prescription_items(id) ON DELETE RESTRICT;
      CREATE UNIQUE INDEX invoice_one_purchase ON invoices(prescription_id)
        WHERE prescription_id IS NOT NULL AND status IN ('PENDING_PAYMENT','PAID');
      CREATE TABLE payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
        method varchar NOT NULL CHECK (method IN ('CASH','ZALOPAY')), provider varchar NOT NULL,
        status varchar NOT NULL CHECK (status IN ('PENDING','PROCESSING','SUCCESS','FAILED','EXPIRED','CANCELLED')),
        amount numeric(14,2) NOT NULL CHECK (amount > 0 AND amount = trunc(amount)),
        app_trans_id varchar(40) UNIQUE, zp_trans_id varchar(40) UNIQUE, checkout_url text,
        expires_at timestamptz NOT NULL, confirmed_by uuid REFERENCES users(id), paid_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX payment_one_active ON payments(invoice_id) WHERE status IN ('PENDING','PROCESSING');
      CREATE INDEX payment_reconciliation ON payments(status,expires_at);
      CREATE TABLE payment_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid NOT NULL REFERENCES payments(id),
        event_type varchar NOT NULL, dedupe_key varchar NOT NULL UNIQUE, details jsonb NOT NULL DEFAULT '{}',
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE pharmacy_dispensings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id uuid NOT NULL UNIQUE REFERENCES invoices(id),
        prescription_id uuid NOT NULL REFERENCES prescriptions(id),
        status varchar NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PREPARING','READY','DISPENSED','CANCELLED')),
        prepared_by uuid REFERENCES users(id), dispensed_by uuid REFERENCES users(id),
        prepared_at timestamptz, dispensed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE stock_reservations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id uuid NOT NULL REFERENCES invoices(id),
        inventory_id uuid NOT NULL REFERENCES inventories(id), quantity integer NOT NULL CHECK (quantity > 0),
        status varchar NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RELEASED','CONSUMED')),
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (invoice_id,inventory_id)
      );
      CREATE INDEX reservation_expiry ON stock_reservations(expires_at) WHERE status = 'ACTIVE';
      CREATE TABLE outbox_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_type varchar NOT NULL, aggregate_id uuid NOT NULL,
        dedupe_key varchar NOT NULL UNIQUE, payload jsonb NOT NULL, published_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX outbox_pending ON outbox_events(created_at) WHERE published_at IS NULL;
      CREATE TABLE consumed_events (consumer_name varchar NOT NULL, event_id uuid NOT NULL,
        processed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (consumer_name,event_id));
      CREATE TABLE refunds (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid NOT NULL UNIQUE REFERENCES payments(id),
        amount numeric(14,2) NOT NULL CHECK (amount > 0), reason text NOT NULL,
        status varchar NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSING','SUCCESS')),
        merchant_refund_id varchar(45) NOT NULL UNIQUE, provider_refund_id varchar,
        confirmed_by uuid REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    // PostgreSQL enum additions must commit before new values can be used in permission seeds.
    for (const resource of [
      'INVOICE',
      'CASH_PAYMENT',
      'PHARMACY',
      'MEDICINE_PRICE',
      'REFUND',
      'PRESCRIPTION',
    ]) {
      await q.query(
        `ALTER TYPE permissions_resource_enum ADD VALUE IF NOT EXISTS '${resource}'`,
      );
    }
  }

  down(): Promise<void> {
    return Promise.reject(
      new Error(
        'Financial migration is intentionally forward-only; restore a verified backup for rollback.',
      ),
    );
  }
}
