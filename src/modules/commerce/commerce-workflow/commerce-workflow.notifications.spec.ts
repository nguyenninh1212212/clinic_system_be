/// <reference types="jest" />
jest.mock('../../payments/payments.service', () => ({
  PaymentsService: class {},
}));
jest.mock('../../inventory/stock-reservations.service', () => ({
  StockReservationsService: class {},
}));
jest.mock('../../../gateway/websocket/websocket.service', () => ({
  WebSocketService: class {},
}));
import type { DataSource, EntityManager } from 'typeorm';
import { AccountType } from '../../../core/identity/account-type';
import { CommerceWorkflowService } from './commerce-workflow.service';
import type { PaymentsService } from '../../payments/payments.service';
import type { StockReservationsService } from '../../inventory/stock-reservations.service';
import type { WebSocketService } from '../../../gateway/websocket/websocket.service';

describe('Workflow inbox persistence and redelivery', () => {
  const event = JSON.stringify({
    id: 'event-1',
    type: 'APPOINTMENT.CREATED',
    payload: { patientId: 'profile-1', appointmentId: 'visit-1' },
  });
  let consumed: Set<string>;
  let committed: boolean;
  let create: jest.Mock;
  let emit: jest.Mock;
  let worker: CommerceWorkflowService;
  beforeEach(() => {
    consumed = new Set();
    committed = false;
    const builder = {
      insert: () => builder,
      values: () => builder,
      orIgnore: () => builder,
      returning: () => builder,
      execute: () => {
        if (consumed.has('event-1')) return Promise.resolve({ raw: [] });
        consumed.add('event-1');
        return Promise.resolve({ raw: [{ eventId: 'event-1' }] });
      },
    };
    const manager = {
      getRepository: () => ({ createQueryBuilder: () => builder }),
    } as unknown as EntityManager;
    const db = {
      transaction: async (run: (em: EntityManager) => Promise<unknown>) => {
        const snapshot = new Set(consumed);
        committed = false;
        try {
          await run(manager);
          committed = true;
        } catch (error) {
          consumed = snapshot;
          throw error;
        }
      },
    } as unknown as DataSource;
    create = jest.fn().mockResolvedValue([
      {
        id: 1,
        userId: 'doctor-login',
        patientAccountId: null,
        title: 'Lịch khám mới',
      },
    ]);
    emit = jest.fn().mockImplementation(() => {
      expect(committed).toBe(true);
      return Promise.resolve();
    });
    worker = new CommerceWorkflowService(
      db,
      {} as PaymentsService,
      {} as StockReservationsService,
      { emitToAccount: emit } as unknown as WebSocketService,
      { create },
    );
  });

  it('creates the inbox entry once and sends to the account room only after commit', async () => {
    await worker.consume(event);
    await worker.consume(event);
    expect(create).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(
      AccountType.STAFF,
      'doctor-login',
      'notification',
      expect.objectContaining({ id: 1 }),
    );
  });

  it('allows retry after a notification persistence failure and emits nothing before success', async () => {
    create.mockRejectedValueOnce(new Error('DB failure'));
    await expect(worker.consume(event)).rejects.toThrow('DB failure');
    expect(emit).not.toHaveBeenCalled();
    expect(consumed.size).toBe(0);
    await worker.consume(event);
    expect(create).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenCalledTimes(1);
  });
});
