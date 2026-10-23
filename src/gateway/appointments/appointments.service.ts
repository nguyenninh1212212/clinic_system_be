import { AccountType } from 'src/core/identity/account-type';
import { Injectable } from '@nestjs/common';
import { WebSocketService } from '../websocket/websocket.service';
import { Appointment } from 'src/modules/appointments/entities/appointment.entity';

@Injectable()
export class AppointmentsService {
  constructor(private readonly websocketService: WebSocketService) {}

  notifyBookingConfirmed(
    userId: string,
    appointment: Appointment,
    accountType: AccountType,
  ): void {
    const data = {
      appointment,
      status: appointment.status,
      message: 'Đã ghi nhận yêu cầu đặt lịch khám',
    };
    console.log('[Socket] Đang phát sự kiện:', {
      event: 'appointment:booking-status',
      userId,
      appointmentId: appointment.id,
    });

    void this.websocketService.emitToAccount(
      accountType,
      userId,
      'appointment:booking-status',
      data,
    );

    void this.websocketService.emitToAccount(
      accountType,
      userId,
      'notification',
      {
        title: 'Đã ghi nhận lịch khám',
        ...data,
        type: 'APPOINTMENT',
      },
    );
  }
}
