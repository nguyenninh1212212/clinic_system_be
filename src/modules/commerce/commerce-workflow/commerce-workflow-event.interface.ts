import { COMMERCE_EVENTS } from '../../../core/enums/commom.enum';

export interface CommercePayload {
  invoiceId?: string;
  patientId: string;
  prescriptionId?: string;
  dispensingId?: string;
}
export interface CommercePacket {
  id: string;
  type: (typeof COMMERCE_EVENTS)[number];
  payload: CommercePayload;
}
