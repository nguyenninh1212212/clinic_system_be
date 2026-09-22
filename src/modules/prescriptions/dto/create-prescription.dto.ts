export class CreatePrescriptionDto {
  examinationId: string;
  notes?: string;
  issuedAt?: Date;
  validUntil?: Date;
}
