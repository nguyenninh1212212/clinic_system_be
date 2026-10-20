import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { PrescriptionItem } from '../../prescription_items/entities/prescription_item.entity';
import { Inventory } from '../../inventory/entities/inventory.entity';
import { MedicineCategory } from 'src/core/enums/commom.enum';

@Entity('medicines')
export class Medicine extends BaseEntity {
  @Column({
    name: 'selling_price',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
  })
  sellingPrice: string | null;
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  @Column({ name: 'generic_name', nullable: true })
  genericName: string;

  @Column()
  unit: string; // viên, chai, ống, gói...

  @Column({
    type: 'enum',
    enum: MedicineCategory,
    default: MedicineCategory.OTHER,
  })
  category: MedicineCategory;

  @Column({ nullable: true, type: 'text' })
  description: string;

  @Column({ name: 'min_stock_level', type: 'int', default: 10 })
  minStockLevel: number;

  @Column({ nullable: true })
  manufacturer: string;

  @Column({ name: 'registration_number', nullable: true, unique: true })
  registrationNumber: string;

  @OneToMany(
    () => PrescriptionItem,
    (prescriptionItem) => prescriptionItem.medicine,
    { eager: false },
  )
  prescriptionItems: PrescriptionItem[];

  @OneToMany(() => Inventory, (inventory) => inventory.medicine, {
    eager: false,
  })
  inventories: Inventory[];
}
