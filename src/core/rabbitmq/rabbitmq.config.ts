import { RmqOptions, Transport } from '@nestjs/microservices';
import { RABBITMQ_QUEUES } from './rabbitmq.constants';

function getRabbitMQUrl(): string {
  const rabbitmqUrl = process.env.RABBITMQ_URL;
  if (rabbitmqUrl) return rabbitmqUrl;
  console.log(rabbitmqUrl);
  
  const host = process.env.RABBITMQ_HOST || 'localhost';
  const port = process.env.RABBITMQ_PORT || '5672';
  const username = process.env.RABBITMQ_USERNAME || 'guest';
  const password = process.env.RABBITMQ_PASSWORD || 'guest';
  const vhost = process.env.RABBITMQ_VHOST || '/';

  return `amqp://${username}:${password}@${host}:${port}${vhost}`;
}

export function getRabbitMQConsumerConfig(
  queue: string = RABBITMQ_QUEUES.NOTIFICATION,
): RmqOptions {
  return {
    transport: Transport.RMQ,
    options: {
      urls: [getRabbitMQUrl()],
      queue,
      queueOptions: {
        durable: true,
      },
      noAck: false,
      prefetchCount: 10,
    },
  };
}

export function getAllRabbitMQConsumerQueues(): string[] {
  return Object.values(RABBITMQ_QUEUES);
}

export { getRabbitMQUrl };
