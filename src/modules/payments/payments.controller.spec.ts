import { PharmacyController } from '../pharmacy/pharmacy.controller';
import { PharmacyService } from '../pharmacy/pharmacy.service';
import { MedicinePricesController } from '../medicines/medicine-prices.controller';
import { MedicinePricesService } from '../medicines/medicine-prices.service';
import { PurchaseInvoicesController } from '../invoices/purchase-invoices.controller';
/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- Test doubles and legacy SQL fixtures deliberately exercise untyped boundaries. */
import {
  BadRequestException,
  ExecutionContext,
  INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  InvoicePaymentsController,
  PaymentsController,
  ZaloPayCallbackController,
} from './payments.controller';
import { PurchaseInvoicesService } from '../invoices/purchase-invoices.service';
import { PaymentsService } from './payments.service';
import { JwtGuard } from '../../core/guards/jwt.guard';

describe('Financial HTTP contract', () => {
  let app: INestApplication;
  const purchase = jest.fn();
  const callback = jest.fn();
  const cash = jest.fn();
  const history = jest.fn();
  const pendingRefunds = jest.fn();
  const move = jest.fn();
  const price = jest.fn();
  const invoiceId = '7cfd0e7f-4045-421e-a955-c31492e4290f';
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [
        PurchaseInvoicesController,
        InvoicePaymentsController,
        PaymentsController,
        ZaloPayCallbackController,
        PharmacyController,
        MedicinePricesController,
      ],
      providers: [
        { provide: PurchaseInvoicesService, useValue: { create: purchase } },
        {
          provide: PaymentsService,
          useValue: { callback, cash, list: history, pendingRefunds },
        },
        { provide: PharmacyService, useValue: { move } },
        { provide: MedicinePricesService, useValue: { update: price } },
      ],
    })
      .overrideGuard(JwtGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest<{ user: { id: string } }>().user = {
            id: invoiceId,
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => jest.resetAllMocks());
  afterAll(() => app.close());
  it('rejects client-controlled prices and status before creating an invoice', async () => {
    await request(app.getHttpServer())
      .post('/invoices')
      .send({
        prescriptionId: '7cfd0e7f-4045-421e-a955-c31492e4290f',
        purchaseChannel: 'ONLINE',
        unitPrice: 1,
        status: 'PAID',
      })
      .expect(400);
    expect(purchase).not.toHaveBeenCalled();
  });
  it('keeps invoice payment routes after separating invoice and payment controllers', async () => {
    cash.mockResolvedValue({ status: 'SUCCESS' });
    history.mockResolvedValue([]);
    await request(app.getHttpServer())
      .post(`/invoices/${invoiceId}/payments/cash`)
      .expect(201);
    await request(app.getHttpServer())
      .get(`/invoices/${invoiceId}/payments`)
      .expect(200, []);
    expect(cash).toHaveBeenCalledWith({ id: invoiceId }, invoiceId);
    expect(history).toHaveBeenCalledWith({ id: invoiceId }, invoiceId);
  });
  it('keeps pharmacy and medicine price routes in their domain controllers', async () => {
    move.mockResolvedValue({ status: 'READY' });
    price.mockResolvedValue([{ id: invoiceId, selling_price: 5000 }]);
    await request(app.getHttpServer())
      .post(`/pharmacy/dispensings/${invoiceId}/ready`)
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/medicines/${invoiceId}/selling-price`)
      .send({ sellingPrice: 5000 })
      .expect(200);
    expect(move).toHaveBeenCalledWith({ id: invoiceId }, invoiceId, 'READY');
    expect(price).toHaveBeenCalledWith({ id: invoiceId }, invoiceId, 5000);
  });
  it('rejects extra fields before updating a medicine price', async () => {
    await request(app.getHttpServer())
      .patch(`/medicines/${invoiceId}/selling-price`)
      .send({ sellingPrice: 5000, status: 'PAID' })
      .expect(400);
    expect(price).not.toHaveBeenCalled();
  });
  it('delegates pending refund queries to the payment service', async () => {
    pendingRefunds.mockResolvedValue([]);
    await request(app.getHttpServer())
      .get('/payments/refunds/pending')
      .expect(200, []);
    expect(pendingRefunds).toHaveBeenCalledWith({ id: invoiceId });
  });
  it('callback requires no bearer token and returns HTTP 200 with provider ACK', async () => {
    callback.mockResolvedValue({ return_code: 1, return_message: 'success' });
    const response = await request(app.getHttpServer())
      .post('/payments/zalopay/callback')
      .send({ data: '{}', mac: 'x' })
      .expect(200);
    expect(response.body).toEqual({
      return_code: 1,
      return_message: 'success',
    });
  });
  it('returns provider rejection for an invalid signature', async () => {
    callback.mockRejectedValue(new BadRequestException('Invalid MAC'));
    const response = await request(app.getHttpServer())
      .post('/payments/zalopay/callback')
      .send({ data: '{}', mac: 'bad' })
      .expect(200);
    expect(response.body.return_code).toBe(-1);
  });
});
