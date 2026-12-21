export enum PositionCode {
  WH_MANAGER = 'WH_MANAGER',
  QC_MANAGER = 'QC_MANAGER',
  PD_MANAGER = 'PD_MANAGER',
  LOG_MANAGER = 'LOG_MANAGER',
  ACC_MANAGER = 'ACC_MANAGER',
  FAE_MANAGER = 'FAE_MANAGER',
  PUR_MANAGER = 'PUR_MANAGER',
  SALE_DIRECTOR = 'SALE_DIRECTOR',
  SALE_MANAGER = 'SALE_MANAGER',
  SALE_ADMIN_MANAGER = 'SALE_ADMIN_MANAGER',
  HR_MANAGER = 'HR_MANAGER',
  MKT_DIRECTOR = 'MKT_DIRECTOR',
  MKT_MANAGER = 'MKT_MANAGER',
  RND_MANAGER = 'RND_MANAGER',
  CEO = 'CEO',
  PD_LEAD = 'PD_LEAD',
  LOG_LEADER = 'LOG_LEADER',
  ACC_LEADER = 'ACC_LEADER',
  PUR_LEADER = 'PUR_LEADER',
  SALE_LEADER = 'SALE_LEADER',
  SALE_ADMIN_LEADER = 'SALE_ADMIN_LEADER',
  HR_LEADER = 'HR_LEADER',
  RND_LEAD = 'RND_LEAD',
  MANAGER = 'MANAGER',
  PA = 'PA',
}

export enum UserRole {
  ADMIN = 'ADMIN',
  USER = 'USER',
  MANAGER = 'MANAGER',
  SUPER_ADMIN = 'SUPER_ADMIN',
  STAFF = 'STAFF',
  GUEST = 'GUEST',
}

export enum StaffCategory {
  DOCTOR = 'DOCTOR',
  MEDICAL_STAFF = 'MEDICAL_STAFF',
}

export enum AuthProvider {
  LOCAL = 'LOCAL',
  GOOGLE = 'GOOGLE',
  FACEBOOK = 'FACEBOOK',
}
export enum Gender {
  MALE = 'MALE',
  FEMALE = 'FEMALE',
  OTHER = 'OTHER',
}

export enum AppointmentStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  WAITING_TRIAGE = 'WAITING_TRIAGE',
  TRIAGED = 'TRIAGED',
  IN_EXAMINATION = 'IN_EXAMINATION',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
}

export enum DoctorDegree {
  MD = 'MD',
  MASTER = 'MASTER',
  PHD = 'PHD',
  PROFESSOR = 'PROFESSOR',
  ASSOCIATE_PROFESSOR = 'ASSOCIATE_PROFESSOR',
}

export enum MedicineCategory {
  ANTIBIOTIC = 'ANTIBIOTIC',
  ANALGESIC = 'ANALGESIC',
  ANTIPYRETIC = 'ANTIPYRETIC',
  ANTIVIRAL = 'ANTIVIRAL',
  ANTIFUNGAL = 'ANTIFUNGAL',
  SUPPLEMENT = 'SUPPLEMENT',
  CARDIOVASCULAR = 'CARDIOVASCULAR',
  DERMATOLOGY = 'DERMATOLOGY',
  GASTROINTESTINAL = 'GASTROINTESTINAL',
  RESPIRATORY = 'RESPIRATORY',
  OTHER = 'OTHER',
}

export enum StockTransactionType {
  IN = 'IN', // Nhập kho
  OUT = 'OUT', // Xuất kho (cấp phát theo đơn thuốc)
  ADJUSTMENT = 'ADJUSTMENT', // Điều chỉnh tồn kho
  EXPIRED = 'EXPIRED', // Hủy hàng hết hạn
  RETURN = 'RETURN', // Trả hàng
}

export enum TriageLevel {
  LEVEL_1 = 'LEVEL_1', // Nguy kịch — cấp cứu ngay
  LEVEL_2 = 'LEVEL_2', // Nặng
  LEVEL_3 = 'LEVEL_3', // Trung bình
  LEVEL_4 = 'LEVEL_4', // Nhẹ
  LEVEL_5 = 'LEVEL_5', // Không cấp bách
}

export enum PermissionAction {
  CREATE = 'CREATE',
  READ = 'READ',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
  IMPORT = 'IMPORT',
  EXPORT = 'EXPORT',
}

export enum ResourceType {
  INVOICE = 'INVOICE',
  CASH_PAYMENT = 'CASH_PAYMENT',
  PHARMACY = 'PHARMACY',
  MEDICINE_PRICE = 'MEDICINE_PRICE',
  REFUND = 'REFUND',
  PRESCRIPTION = 'PRESCRIPTION',
  TIMESHEET = 'TIMESHEET',
  PRODUCTION = 'PRODUCTION',
  DOCUMENT = 'DOCUMENT',
}

export enum InvoiceItemType {
  MEDICINE = 'MEDICINE',
  COST = 'COST',
}

export enum PharmacyPrescriptionStatus {
  NEW = 'NEW',
  PROCESSING = 'PROCESSING',
  READY = 'READY',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum PatientRelationship {
  SELF = 'SELF', // Chính bản thân
  PARENT = 'PARENT', // Cha/Mẹ
  CHILD = 'CHILD', // Con cái
  SPOUSE = 'SPOUSE', // Vợ/Chồng
  GUARDIAN = 'GUARDIAN', // Người giám hộ hợp pháp
  SIBLING = 'SIBLING', // Anh/Chị/Em
  OTHER = 'OTHER', // Quan hệ khác
}

/** Mức quyền truy cập thông tin y tế */
export enum PatientAccessLevel {
  /** Xem toàn bộ: bệnh án, toa thuốc, lịch hẹn, chẩn đoán */
  FULL_ACCESS = 'FULL_ACCESS',
  /** Chỉ đặt/hủy lịch và xem trạng thái lịch do mình đặt hộ */
  BOOKING_ONLY = 'BOOKING_ONLY',
  /** Xem lịch hẹn + thông tin cá nhân, KHÔNG xem bệnh án/chẩn đoán nhạy cảm */
  ADMINISTRATIVE = 'ADMINISTRATIVE',
}

/** Trạng thái quan hệ ủy quyền */
export enum AccessStatus {
  ACTIVE = 'ACTIVE',
  PENDING_APPROVAL = 'PENDING_APPROVAL', // Chờ bệnh nhân chính chủ duyệt
  REVOKED = 'REVOKED', // Đã bị thu hồi
}

/** Loại booking: ai tạo lịch, tạo như thế nào */
export enum BookingType {
  SELF = 'SELF', // Tự đặt cho bản thân
  PROXY_FAMILY = 'PROXY_FAMILY', // Người thân đặt hộ qua app
  RECEPTION_WALK_IN = 'RECEPTION_WALK_IN', // Lễ tân/bác sĩ tạo tại quầy
}

export enum PrescriptionStatus {
  DRAFT = 'DRAFT',
  ISSUED = 'ISSUED',
  CANCELLED = 'CANCELLED',
}
export enum InvoiceStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
  REFUND_PENDING = 'REFUND_PENDING',
  REFUNDED = 'REFUNDED',
}
export enum PaymentStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}
export enum PaymentMethod {
  CASH = 'CASH',
  ZALOPAY = 'ZALOPAY',
}
export enum PurchaseChannel {
  COUNTER = 'COUNTER',
  ONLINE = 'ONLINE',
}
export enum DispensingStatus {
  PENDING = 'PENDING',
  PREPARING = 'PREPARING',
  READY = 'READY',
  DISPENSED = 'DISPENSED',
  CANCELLED = 'CANCELLED',
}

export const COMMERCE_EVENTS = [
  'APPOINTMENT.CREATED',
  'APPOINTMENT.UPDATED',
  'PRESCRIPTION.ISSUED',
  'INVOICE.CREATED',
  'INVOICE.PAID',
  'INVOICE.CANCELLED',
  'PHARMACY.DISPENSING_REQUESTED',
  'PHARMACY.DISPENSING_READY',
  'PHARMACY.DISPENSING_COMPLETED',
] as const;

export const TRANSITIONS: Record<string, Record<string, readonly string[]>> = {
  prescription: {
    DRAFT: ['ISSUED', 'CANCELLED'],
    ISSUED: ['CANCELLED'],
    CANCELLED: [],
  },
  invoice: {
    PENDING_PAYMENT: ['PAID', 'CANCELLED', 'REFUND_PENDING'],
    PAID: ['REFUND_PENDING'],
    CANCELLED: ['REFUND_PENDING'],
    REFUND_PENDING: ['REFUNDED'],
    REFUNDED: [],
  },
  payment: {
    PENDING: ['PROCESSING', 'SUCCESS', 'FAILED', 'EXPIRED', 'CANCELLED'],
    PROCESSING: ['SUCCESS', 'FAILED', 'EXPIRED', 'CANCELLED'],
    FAILED: ['SUCCESS'],
    EXPIRED: ['SUCCESS'],
    CANCELLED: ['SUCCESS'],
    SUCCESS: [],
  },
  dispensing: {
    PENDING: ['PREPARING', 'CANCELLED'],
    PREPARING: ['READY', 'CANCELLED'],
    READY: ['DISPENSED', 'CANCELLED'],
    DISPENSED: [],
    CANCELLED: [],
  },
};
