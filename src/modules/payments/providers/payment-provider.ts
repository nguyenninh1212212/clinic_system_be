export interface ProviderResult {
  return_code: number;
  sub_return_code?: number;
  order_url?: string;
  zp_trans_id?: string;
  refund_id?: string;
  amount?: number;
  is_processing?: boolean;
}
export interface Settlement {
  app_id: number;
  app_trans_id: string;
  zp_trans_id: string;
  amount: number;
}
export interface PaymentProvider {
  create(
    appTransId: string,
    invoiceId: string,
    amount: number,
    expiresAt: Date,
  ): Promise<ProviderResult>;
  query(appTransId: string): Promise<ProviderResult>;
  verifyCallback(data: string, mac: string): Settlement;
}
