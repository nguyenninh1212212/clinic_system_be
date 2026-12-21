import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { RABBITMQ_QUEUES } from './core/rabbitmq/rabbitmq.constants';
import { getRabbitMQConsumerConfig } from './core/rabbitmq/rabbitmq.config';
import { AppModule } from './app.module';
import cookieParser from 'cookie-parser';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');
  app.connectMicroservice(
    getRabbitMQConsumerConfig(RABBITMQ_QUEUES.APPOINTMENT),
  );
  app.connectMicroservice(
    getRabbitMQConsumerConfig(RABBITMQ_QUEUES.NOTIFICATION),
  );
  await app.startAllMicroservices();
  app.use(cookieParser());
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Clinic Management System API')
    .setDescription('API documentation for the clinic management system')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, swaggerDocument);
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(','),
    credentials: true,
  });
  await app.listen(process.env.PORT ?? 8000);
}
bootstrap().catch((error: unknown) => {
  console.error('Khởi động ứng dụng thất bại:', error);
  process.exitCode = 1;
});
