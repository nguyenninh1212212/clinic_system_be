import { AccountType } from 'src/core/identity/account-type';
import { Controller } from '@nestjs/common';
import { Ctx, EventPattern, Payload, RmqContext } from '@nestjs/microservices';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import { AppointmentsService } from './appointments.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { Channel, ConsumeMessage } from 'amqplib';

@Controller()
export class AppointmentsConsumer {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @EventPattern(RABBITMQ_PATTERNS.APPOINTMENT.CREATE)
  async handleAppointment(
    @Payload()
    payload: {
      appointmentDto: CreateAppointmentDto;
      actor: { id: string; accountType: AccountType };
    },
    @Ctx() context: RmqContext,
  ) {
    const channel = context.getChannelRef() as Channel;
    const message = context.getMessage() as ConsumeMessage;
    try {
      const data = await this.appointmentsService.create(
        payload.appointmentDto,
        payload.actor,
      );

      channel.ack(message);
      return data;
    } catch (error) {
      channel.nack(message, false, true);
      throw error;
    }
  }

  @EventPattern(RABBITMQ_PATTERNS.APPOINTMENT.AUTO_CANCEL_EXPIRED)
  async handleAutoCancelExpired(
    @Payload()
    payload: { appointmentId: string; expectedAppointmentDate: string },
    @Ctx() context: RmqContext,
  ) {
    const channel = context.getChannelRef() as Channel;
    const message = context.getMessage() as ConsumeMessage;

    try {
      await this.appointmentsService.autoCancelExpired(
        payload.appointmentId,
        payload.expectedAppointmentDate,
      );
      channel.ack(message);
    } catch (error) {
      channel.nack(message, false, true);
      throw error;
    }
  }
}
