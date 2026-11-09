import { ConflictException, Injectable } from '@nestjs/common';
import { EntityManager, IsNull, MoreThanOrEqual } from 'typeorm';
import { vietnamDate } from '../../utils/commerce.utils';
import { InvoiceItem } from '../invoices/entities/invoice-item.entity';
import { StockTransaction } from '../stock_transactions/entities/stock_transaction.entity';
import { StockTransactionType } from '../../core/enums/commom.enum';
import { Inventory } from './entities/inventory.entity';
import { StockReservation } from './entities/stock-reservation.entity';

@Injectable()
export class StockReservationsService {
  /** Caller holds the invoice (or prescription for new invoices) lock. */
  async reserve(
    manager: EntityManager,
    invoiceId: string,
    expiresAt: Date,
  ): Promise<void> {
    const items = await manager.getRepository(InvoiceItem).find({
      where: { invoiceId },
      select: { medicineId: true, quantity: true },
      order: { medicineId: 'ASC' },
    });
    const quantities = new Map<string, number>();
    for (const item of items)
      quantities.set(
        item.medicineId,
        (quantities.get(item.medicineId) ?? 0) + Number(item.quantity),
      );
    const inventories = manager.getRepository(Inventory);
    for (const [medicineId, requested] of quantities) {
      const common = { medicineId, isActive: true };
      const batches = await inventories.find({
        where: [
          { ...common, expiryDate: IsNull() },
          { ...common, expiryDate: MoreThanOrEqual(new Date(vietnamDate())) },
        ],
        order: { expiryDate: { direction: 'ASC', nulls: 'LAST' }, id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      let remaining = requested;
      for (const batch of batches) {
        const quantity = Math.min(
          remaining,
          batch.quantity - batch.reservedQuantity,
        );
        if (quantity <= 0) continue;
        await inventories.increment(
          { id: batch.id },
          'reservedQuantity',
          quantity,
        );
        await manager.getRepository(StockReservation).upsert(
          {
            invoiceId,
            inventoryId: batch.id,
            quantity,
            expiresAt,
            status: 'ACTIVE',
          },
          ['invoiceId', 'inventoryId'],
        );
        remaining -= quantity;
        if (!remaining) break;
      }
      if (remaining)
        throw new ConflictException('Thuốc không đủ tồn kho khả dụng');
    }
  }

  private lockedReservations(manager: EntityManager, invoiceId: string) {
    // Both rows must be locked in the same FEFO order used by checkout.
    return manager
      .getRepository(StockReservation)
      .createQueryBuilder('reservation')
      .innerJoinAndSelect('reservation.inventory', 'inventory')
      .where('reservation.invoiceId = :invoiceId', { invoiceId })
      .andWhere('reservation.status = :status', { status: 'ACTIVE' })
      .orderBy('inventory.medicineId', 'ASC')
      .addOrderBy('inventory.expiryDate', 'ASC', 'NULLS LAST')
      .addOrderBy('inventory.id', 'ASC')
      .setLock('pessimistic_write', undefined, ['inventory', 'reservation'])
      .getMany();
  }

  async release(manager: EntityManager, invoiceId: string): Promise<void> {
    for (const reservation of await this.lockedReservations(
      manager,
      invoiceId,
    )) {
      await manager
        .getRepository(Inventory)
        .decrement(
          { id: reservation.inventoryId },
          'reservedQuantity',
          reservation.quantity,
        );
      await manager
        .getRepository(StockReservation)
        .update(reservation.id, { status: 'RELEASED' });
    }
  }

  async refresh(manager: EntityManager, invoiceId: string): Promise<boolean> {
    const reservations = await manager.getRepository(StockReservation).find({
      where: { invoiceId },
      relations: { inventory: true },
    });
    const today = vietnamDate();
    if (
      reservations.length &&
      reservations.every((reservation) => {
        const expiry = reservation.inventory.expiryDate;
        return (
          reservation.status === 'ACTIVE' &&
          (!expiry ||
            (expiry instanceof Date
              ? vietnamDate(expiry)
              : String(expiry)
            ).slice(0, 10) >= today)
        );
      })
    )
      return true;
    try {
      // A nested TypeORM transaction uses a savepoint, undoing partial allocation on failure.
      await manager.transaction(async (nested) => {
        await this.release(nested, invoiceId);
        await this.reserve(
          nested,
          invoiceId,
          new Date(Date.now() + 15 * 60_000),
        );
      });
      return true;
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      return false;
    }
  }

  async consume(manager: EntityManager, invoiceId: string): Promise<void> {
    if (!(await this.refresh(manager, invoiceId)))
      throw new ConflictException('Không đủ hàng để bàn giao');
    for (const reservation of await this.lockedReservations(
      manager,
      invoiceId,
    )) {
      const inventory = reservation.inventory;
      await manager.getRepository(Inventory).update(inventory.id, {
        quantity: inventory.quantity - reservation.quantity,
        reservedQuantity: inventory.reservedQuantity - reservation.quantity,
      });
      await manager.getRepository(StockTransaction).insert({
        inventoryId: inventory.id,
        transactionType: StockTransactionType.OUT,
        quantity: reservation.quantity,
        quantityBefore: inventory.quantity,
        quantityAfter: inventory.quantity - reservation.quantity,
        referenceId: invoiceId,
        transactedAt: new Date(),
      });
      await manager
        .getRepository(StockReservation)
        .update(reservation.id, { status: 'CONSUMED' });
    }
  }
}
