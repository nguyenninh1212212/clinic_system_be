import {
  AppointmentStatus,
  COMMERCE_EVENTS,
} from '../../../core/enums/commom.enum';

export interface CommercePayload {
  appointmentId?: string;
  doctorId?: string;
  previousDoctorId?: string;
  appointmentStatus?: AppointmentStatus;
  previousStatus?: AppointmentStatus;
  appointmentDate?: string;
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
