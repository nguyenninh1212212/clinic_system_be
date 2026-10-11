export const RABBITMQ_EXCHANGES = {
  DIRECT: 'clinic.direct',
  DELAYED: 'clinic.delayed',
} as const;

export const RABBITMQ_QUEUES = {
  NOTIFICATION: 'clinic.notification',
  APPOINTMENT: 'clinic.appointment',
} as const;

export const RABBITMQ_ROUTING_KEYS = {
  NOTIFICATION: {
    SEND: 'notification.send',
    SEND_TO_USER: 'notification.user',
  },
  APPOINTMENT: {
    CREATE: 'CREATE_APPOINTMENT',
  },
} as const;

export const RABBITMQ_QUEUE_BY_ROUTING_KEY: Record<string, string> = {
  [RABBITMQ_ROUTING_KEYS.NOTIFICATION.SEND]: RABBITMQ_QUEUES.NOTIFICATION,
  [RABBITMQ_ROUTING_KEYS.NOTIFICATION.SEND_TO_USER]: RABBITMQ_QUEUES.NOTIFICATION,
  [RABBITMQ_ROUTING_KEYS.APPOINTMENT.CREATE]: RABBITMQ_QUEUES.APPOINTMENT,
};
