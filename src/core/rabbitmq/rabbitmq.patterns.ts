export const RABBITMQ_PATTERNS = {
  NOTIFICATION: {
    SEND: 'notification.send',
    SEND_TO_USER: 'notification.user',
  },
  SUPPLIES: {
    IMPORT: 'supplies.import',
  },
  AWB_TRACKING: {
    UPDATE_AWB_DHL: 'awb-tracking.update-awb-dhl',
    UPDATE_AWB_FEDEX: 'awb-tracking.update-awb-fedex',
    UPDATE_AWB_UPS: 'awb-tracking.update-awb-ups',
  },
  ATTENDANCE: {
    CREATE: 'attendance.create',
  },
  STATIONERY: {
    OPEN_PERIOD: 'stationery.period.open',
    CLOSE_PERIOD: 'stationery.period.close',
  },
  RESEARCH_PROJECT: {
    START: 'research.project.start',
    COMPLETE: 'research.project.complete',
  },
} as const;

export type RabbitMQPattern =
  | (typeof RABBITMQ_PATTERNS.NOTIFICATION)[keyof typeof RABBITMQ_PATTERNS.NOTIFICATION]
  | (typeof RABBITMQ_PATTERNS.SUPPLIES)[keyof typeof RABBITMQ_PATTERNS.SUPPLIES]
  | (typeof RABBITMQ_PATTERNS.AWB_TRACKING)[keyof typeof RABBITMQ_PATTERNS.AWB_TRACKING]
  | (typeof RABBITMQ_PATTERNS.ATTENDANCE)[keyof typeof RABBITMQ_PATTERNS.ATTENDANCE]
  | (typeof RABBITMQ_PATTERNS.STATIONERY)[keyof typeof RABBITMQ_PATTERNS.STATIONERY]
  | (typeof RABBITMQ_PATTERNS.RESEARCH_PROJECT)[keyof typeof RABBITMQ_PATTERNS.RESEARCH_PROJECT];
