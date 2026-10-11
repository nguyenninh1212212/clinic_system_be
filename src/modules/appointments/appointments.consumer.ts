import { Controller } from '@nestjs/common';
import { Ctx, EventPattern, Payload, RmqContext } from '@nestjs/microservices';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { AppointmentsService } from './appointments.service';

@Controller()
export class AppointmentsConsumer {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @EventPattern(RABBITMQ_PATTERNS.APPOINTMENT.CREATE)
  async handleAppointment(
    @Payload()
    payload: {
      appointmentDto: CreateAppointmentDto;
      bookedByUserId?: string | null;
    },
    @Ctx() context: RmqContext,
  ) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    try {
      const data = await this.appointmentsService.create(
        payload.appointmentDto,
        payload.bookedByUserId ?? undefined,
      );

      channel.ack(message);
      return data;
    } catch (error) {
      channel.nack(message, false, true);
      throw error;
    }
  }
}
