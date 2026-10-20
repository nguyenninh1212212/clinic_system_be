import { MigrationInterface, QueryRunner } from 'typeorm';

export class PaymentPermissions1792454401000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    for (const [resource, actions] of Object.entries({
      INVOICE: ['CREATE', 'READ', 'IMPORT', 'EXPORT'],
      CASH_PAYMENT: ['CREATE'],
      PHARMACY: ['READ', 'UPDATE'],
      MEDICINE_PRICE: ['UPDATE'],
      REFUND: ['CREATE', 'UPDATE'],
      PRESCRIPTION: ['CREATE', 'READ', 'UPDATE', 'DELETE'],
    })) {
      for (const action of actions) {
        await q.query(
          `INSERT INTO permissions(permission_code,permission_name,action,resource)
          VALUES ($1,$1,$2,$3) ON CONFLICT (permission_code) DO NOTHING`,
          [`${resource}_${action}`, action, resource],
        );
      }
    }
  }
  async down(): Promise<void> {
    /* Preserve assignments and audit history. */
  }
}
