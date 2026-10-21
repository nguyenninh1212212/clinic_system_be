import { PatientIdentityChallenge } from '../modules/user_patient_access/entities/patient-identity-challenge.entity';
import { PatientAccount } from '../modules/patient_accounts/entities/patient-account.entity';
import { PatientAuthProvider } from '../modules/patient_accounts/entities/patient-auth-provider.entity';
import { PatientPasswordReset } from '../modules/patient_accounts/entities/patient-password-reset.entity';
import { PatientProfileRequest } from '../modules/patients/entities/patient-profile-request.entity';
import { ProfileLinkVerification } from '../modules/user_patient_access/entities/profile-link-verification.entity';
import { ConsumedEvent } from '../modules/commerce/commerce-workflow/entities/consumed-event.entity';
import { OutboxEvent } from '../modules/commerce/commerce-workflow/entities/outbox-event.entity';
import { PaymentEvent } from '../modules/payments/entities/payment-event.entity';
import { Payment } from '../modules/payments/entities/payment.entity';
import { Position } from '../modules/positions/entities/position.entity';
import { PharmacyDispensing } from '../modules/pharmacy/entities/pharmacy-dispensing.entity';
import { Refund } from '../modules/payments/entities/refund.entity';
import { StockReservation } from '../modules/inventory/entities/stock-reservation.entity';
import { Notification } from 'src/modules/notifications/entities/notification.entity';
import { Permission } from 'src/modules/permissions/entities/permission.entity';
import { UserProvider } from 'src/modules/users/entities/user-provider.entity';
import { User } from 'src/modules/users/entities/user.entity';

// Clinic domain entities
import { Patient } from 'src/modules/patients/entities/patient.entity';
import { Specialty } from 'src/modules/specialties/entities/specialty.entity';
import { Doctor } from 'src/modules/doctors/entities/doctor.entity';
import { DoctorShift } from 'src/modules/doctors/entities/doctor-shift.entity';
import { Appointment } from 'src/modules/appointments/entities/appointment.entity';
import { TriageResult } from 'src/modules/triage_results/entities/triage_result.entity';
import { Examination } from 'src/modules/examinations/entities/examination.entity';
import { Prescription } from 'src/modules/prescriptions/entities/prescription.entity';
import { PrescriptionItem } from 'src/modules/prescription_items/entities/prescription_item.entity';
import { Medicine } from 'src/modules/medicines/entities/medicine.entity';
import { Inventory } from 'src/modules/inventory/entities/inventory.entity';
import { StockTransaction } from 'src/modules/stock_transactions/entities/stock_transaction.entity';
import { AuditLog } from 'src/modules/audit_logs/entities/audit_log.entity';
import { Invoice } from 'src/modules/invoices/entities/invoice.entity';
import { InvoiceItem } from 'src/modules/invoices/entities/invoice-item.entity';
import { UserPatientAccess } from 'src/modules/user_patient_access/entities/user-patient-access.entity';

export const DATABASE_ENTITIES = [
  PatientIdentityChallenge,
  PatientAccount,
  PatientAuthProvider,
  PatientPasswordReset,
  PatientProfileRequest,
  ProfileLinkVerification,
  Position,
  OutboxEvent,
  ConsumedEvent,
  PaymentEvent,
  Payment,
  PharmacyDispensing,
  Refund,
  StockReservation,
  User,
  UserProvider,
  Permission,
  Notification,
  Patient,
  Specialty,
  Doctor,
  DoctorShift,
  Appointment,
  TriageResult,
  Examination,
  Prescription,
  PrescriptionItem,
  Medicine,
  Inventory,
  StockTransaction,
  AuditLog,
  Invoice,
  InvoiceItem,
  UserPatientAccess,
];
