import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Prescription } from './entities/prescription.entity';
import { CreatePrescriptionDto } from './dto/create-prescription.dto';
import { UpdatePrescriptionDto } from './dto/update-prescription.dto';

@Injectable()
export class PrescriptionsService {
  constructor(
    @InjectRepository(Prescription)
    private readonly prescriptionRepository: Repository<Prescription>,
  ) {}

  create(createPrescriptionDto: CreatePrescriptionDto) {
    const prescription = this.prescriptionRepository.create(createPrescriptionDto);
    return this.prescriptionRepository.save(prescription);
  }

  findAll() {
    return this.prescriptionRepository.find();
  }

  findOne(id: string) {
    return this.prescriptionRepository.findOne({
      where: { id },
      relations: { items: { medicine: true }, examination: true },
    });
  }

  async update(id: string, updatePrescriptionDto: UpdatePrescriptionDto) {
    await this.prescriptionRepository.update(id, updatePrescriptionDto);
    return this.findOne(id);
  }

  remove(id: string) {
    return this.prescriptionRepository.softDelete(id);
  }
}
