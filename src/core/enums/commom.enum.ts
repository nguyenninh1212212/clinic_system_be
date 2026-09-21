export enum UserRole {
  ADMIN = 'ADMIN',
  USER = 'USER',
  MANAGER = 'MANAGER',
  SUPER_ADMIN = 'SUPER_ADMIN',
  STAFF = 'STAFF',
  GUEST = 'GUEST',
}

export enum AuthProvider {
  LOCAL = 'LOCAL',
  GOOGLE = 'GOOGLE',
  FACEBOOK = 'FACEBOOK',
}
export enum DepartmentCode {
  CEO = 'CEO',
  HR = 'HR',
  RND = 'RND',
  SALE = 'SALE',
  SALE_ADMIN = 'SALE_ADMIN',
  MKT = 'MKT',
  WH = 'WH',
  QC = 'QC',
  ACC = 'ACC',
  PD = 'PD',
  LOG = 'LOG',
  PUR = 'PUR',
  FAE = 'FAE',
}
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

export enum QCStatus {
  PENDING = 'PENDING',
  PASSED = 'PASSED',
  REJECT = 'REJECT',
  PARTIAL_REJECT = 'PARTIAL_REJECT',
  PROCESSING = 'PROCESSING_QC',
}
export enum PartNumberHistoryAction {
  IMPORT = 'IMPORT',
  EXPORT = 'EXPORT',
  EXPORT_TRANSFER = 'EXPORT_TRANSFER',
  TRANSFER_EXPORT = 'TRANSFER_EXPORT',
  QC = 'QC',
  RESTOCK = 'RESTOCK',
  RE_QC = 'RE_QC',
}
export enum PartNumberHistoryReferenceType {
  IMPORT = 'IMPORT',
  EXPORT = 'EXPORT',
  QC = 'QC',
}

export enum PriorityMark {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}
export enum TimesheetStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
}
export enum PurchaseRequestStatus {
  PENDING = 'PENDING',
  PURCHASING = 'PURCHASING',
  PURCHASED = 'PURCHASED',
  REJECT = 'REJECT',
}
export enum PurchaseTaskType {
  RD_REQUEST = 'RD_REQUEST',
  SALE_ORDER = 'SALE_ORDER',
  DIRECTOR = 'DIRECTOR',
  PRD_REQUEST = 'PRD_REQUEST',
}
export enum AwbStatus {
  CREATED = 'CREATED',
  PICKED_UP = 'PICKED_UP',
  IN_TRANSIT = 'IN_TRANSIT',
  ARRIVED_AT_HUB = 'ARRIVED_AT_HUB',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  RETURNED = 'RETURNED',
}
export enum ProjectStatus {
  NEW = 'NEW',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
  CANCELLED = 'CANCELLED',
}

export enum AttendanceStatus {
  ON_TIME = 'ON_TIME',
  LATE = 'LATE',
  EARLY = 'EARLY',
  ABSENT = 'ABSENT',
}

export enum leaveType {
  PLAN = 'PLAN',
  SUDDENTY = 'SUDDENTY',
  EARLY = 'EARLY',
}

export enum Gender {
  MALE = 'MALE',
  FEMALE = 'FEMALE',
  OTHER = 'OTHER',
}

export enum ApproveTarget {
  LEAVE = 'LEAVE',
  OVERTIME = 'OVERTIME',
}

export enum ApprovalStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}
export enum PeriodStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  UPCOMING = 'UPCOMING',
}

export enum StationeryItemStatus {
  IS_BUYED = 'IS_BUYED',
  IS_NOT_BUYED = 'IS_NOT_BUYED',
  IS_NOT_BUY_YET = 'IS_NOT_BUY_YET',
  IS_BUYING = 'IS_BUYING',
  IS_RETURNED = 'IS_RETURNED',
}

export enum MeetingRoomStatus {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  MAINTENANCE = 'MAINTENANCE',
  UNAVAILABLE = 'UNAVAILABLE',
}

export enum StepStatus {
  MANAGER_PENDING = 'MANAGER_PENDING',
  HR_PENDING = 'HR_PENDING',
  DIRECTOR_PENDING = 'DIRECTOR_PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}
export enum LevelCode {
  MANAGER = 'MANAGER',
  INTERN = 'INTERN',
  STAFF = 'STAFF',
  CEO = 'CEO',
}

export enum ShipmentStatus {
  REGISTRATION = 'REGISTRATION',
  CHANNEL_ASSIGNMENT = 'CHANNEL_ASSIGNMENT',
  CUSTOMS_CLEARANCE = 'CUSTOMS_CLEARANCE',
}
export enum ExpenseType {
  LUNCH = 'LUNCH',
  TRANSPORT = 'TRANSPORT',
  MATERIAL = 'MATERIAL',
  HOTEL = 'HOTEL',
  OTHER = 'OTHER',
}

export enum ExpenseStatus {
  UNPROCESSED = 'UNPROCESSED',
  PROCESSED = 'PROCESSED',
}

export enum AttachmentType {
  BILL = 'BILL',
  TRANSFER = 'TRANSFER',
}

export enum SupplierKind {
  DISTY = 'DISTY',
  BROKER = 'BROKER',
  MFR = 'MFR',
}
