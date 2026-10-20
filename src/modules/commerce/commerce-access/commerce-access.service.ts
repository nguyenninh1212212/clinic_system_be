import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from 'src/core/enums/commom.enum';
import { Doctor } from 'src/modules/doctors/entities/doctor.entity';
import { Invoice } from 'src/modules/invoices/entities/invoice.entity';
import { Patient } from 'src/modules/patients/entities/patient.entity';
import { Prescription } from 'src/modules/prescriptions/entities/prescription.entity';
import { User } from 'src/modules/users/entities/user.entity';
import { DataSource, EntityManager } from 'typeorm';
import { CommerceActor } from './commerce-actor.interface';

@Injectable()
export class CommerceAccessService {
  constructor(private readonly db: DataSource) {}

  async allowed(
    actor: CommerceActor,
    resource: string,
    action: string,
    manager = this.db.manager,
  ): Promise<boolean> {
    const user = await manager.getRepository(User).findOne({
      where: { id: actor.id, isActive: true },
      relations: { permissions: true },
    });
    if (!user) return false;
    return (
      [UserRole.ADMIN, UserRole.SUPER_ADMIN].includes(user.role) ||
      !!user.permissions?.some(
        (p) =>
          p.isActive &&
          String(p.resource) === resource &&
          String(p.action) === action,
      )
    );
  }
  async require(
    actor: CommerceActor,
    resource: string,
    action: string,
    manager = this.db.manager,
  ): Promise<void> {
    if (!(await this.allowed(actor, resource, action, manager)))
      throw new ForbiddenException('Không có quyền thực hiện thao tác');
  }
  async noDoctor(
    actor: CommerceActor,
    manager = this.db.manager,
  ): Promise<void> {
    if (await manager.getRepository(Doctor).existsBy({ userId: actor.id }))
      throw new ForbiddenException('Bác sĩ không được xác nhận thanh toán');
  }
  async patient(
    actor: CommerceActor,
    patientId: string,
    manager = this.db.manager,
  ): Promise<void> {
    const allowed = await manager.getRepository(Patient).exists({
      where: [
        { id: patientId, isActive: true, userId: actor.id },
        {
          id: patientId,
          isActive: true,
          accessList: { userId: actor.id, isActive: true },
        },
      ],
    });
    if (!allowed)
      throw new ForbiddenException('Không có quyền truy cập bệnh nhân');
  }
  async invoice(
    actor: CommerceActor,
    invoice: Pick<Invoice, 'patientId'> | null | undefined,
    action = 'READ',
    manager = this.db.manager,
  ): Promise<void> {
    if (!invoice) throw new NotFoundException('Không tìm thấy hóa đơn');
    if (!(await this.allowed(actor, 'INVOICE', action, manager)))
      await this.patient(actor, invoice.patientId, manager);
  }
  async prescription(
    actor: CommerceActor,
    prescriptionId: string,
    write: boolean,
    manager: EntityManager = this.db.manager,
  ): Promise<void> {
    const prescription = await manager.getRepository(Prescription).findOne({
      where: { id: prescriptionId },
      relations: { examination: { appointment: true, doctor: true } },
      select: {
        id: true,
        examination: {
          id: true,
          appointment: { id: true, patientId: true },
          doctor: { id: true, userId: true },
        },
      },
    });
    if (
      !prescription?.examination?.appointment ||
      !prescription.examination.doctor
    )
      throw new NotFoundException('Không tìm thấy đơn thuốc');
    const doctorUserId = prescription.examination.doctor.userId;
    const patientId = prescription.examination.appointment.patientId;
    if (write) {
      if (doctorUserId !== actor.id)
        throw new ForbiddenException('Chỉ bác sĩ phụ trách được sửa đơn');
    } else if (
      !(await this.allowed(actor, 'PRESCRIPTION', 'READ', manager)) &&
      doctorUserId !== actor.id
    ) {
      await this.patient(actor, patientId, manager);
    }
  }
}
