import { AccountType } from '../identity/account-type';
import { Doctor } from '../../modules/doctors/entities/doctor.entity';
import { PrescriptionItem } from '../../modules/prescription_items/entities/prescription_item.entity';
import { Examination } from '../../modules/examinations/entities/examination.entity';
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CommerceAccessService } from 'src/modules/commerce/commerce-access/commerce-access.service';
import { ResourceType } from 'src/core/enums/commom.enum';

@Injectable()
export class ClinicalAccessGuard implements CanActivate {
  constructor(
    private readonly db: DataSource,
    private readonly access: CommerceAccessService,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      user: import('../../modules/commerce/commerce-access/commerce-actor.interface').CommerceActor;
      method: string;
      baseUrl: string;
      originalUrl: string;
      params: Record<string, string>;
      query: Record<string, string>;
      body: { prescriptionId?: string; examinationId?: string };
    }>();
    const actor = req.user;
    const write = !['GET', 'HEAD'].includes(req.method);
    if (write && actor.accountType !== AccountType.STAFF)
      throw new ForbiddenException('Bệnh nhân không được ghi đơn thuốc');
    const isItems =
      req.baseUrl?.includes('prescription-items') ||
      req.originalUrl.split('?')[0].includes('/prescription-items');
    if (isItems) {
      let prescriptionId: string | undefined =
        req.body?.prescriptionId ?? req.query.prescriptionId;
      if (req.params.id) {
        const item = await this.db.getRepository(PrescriptionItem).findOne({
          where: { id: req.params.id },
          select: { id: true, prescriptionId: true },
        });
        prescriptionId = item?.prescriptionId;
      }
      if (!prescriptionId)
        throw new ForbiddenException('Cần prescriptionId hợp lệ');
      await this.access.prescription(actor, prescriptionId, write);
      if (
        req.body?.prescriptionId &&
        req.body.prescriptionId !== prescriptionId
      )
        throw new ForbiddenException('Không chuyển mục thuốc sang đơn khác');
    } else if (req.params.id)
      await this.access.prescription(actor, req.params.id, write);
    else if (write) {
      const examinationId = req.body?.examinationId;
      const exam = examinationId
        ? await this.db.getRepository(Examination).findOne({
            where: { id: examinationId },
            relations: { doctor: true },
            select: { id: true, doctor: { id: true, userId: true } },
          })
        : null;
      if (exam?.doctor?.userId !== actor.id)
        throw new ForbiddenException('Chỉ bác sĩ phụ trách được tạo đơn');
    } else if (
      !(await this.access.allowed(actor, ResourceType.PRESCRIPTION, 'READ'))
    ) {
      const doctor =
        actor.accountType === AccountType.STAFF &&
        (await this.db.getRepository(Doctor).existsBy({ userId: actor.id }));
      if (doctor && !req.originalUrl.split('?')[0].endsWith('/charts'))
        return true;
      if (!req.query.patientId)
        throw new ForbiddenException(
          'Cần chọn hồ sơ bệnh nhân được phép truy cập',
        );
      await this.access.patient(actor, req.query.patientId);
      if (req.originalUrl.split('?')[0].endsWith('/charts'))
        throw new ForbiddenException('Không có quyền thống kê');
    }
    return true;
  }
}
