import { DoctorsService } from './doctors.service';

describe('DoctorsService', () => {
  let service: DoctorsService;
  let doctorRepo: any;

  beforeEach(() => {
    const qb = {
      leftJoin: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(1),
      getMany: jest.fn().mockResolvedValue([]),
    };

    doctorRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      findAndCount: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    service = new DoctorsService(doctorRepo, {
      createQueryBuilder: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
    });
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('search query should not select duplicate doctor columns', async () => {
    await service.findAll({ search: 'ad', page: 1, limit: 10 });

    const qb = doctorRepo.createQueryBuilder.mock.results[0].value;
    expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('doctor.user', 'user');
    expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('doctor.specialty', 'specialty');
    expect(qb.orderBy).toHaveBeenCalledWith('user.fullName', 'ASC');
  });
});
