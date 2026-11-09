// Repositories are supplied by mocks; avoid loading the TypeORM adapter in isolated tests.
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

import { Repository } from 'typeorm';
import { Doctor } from '../doctors/entities/doctor.entity';
import { Specialty } from '../specialties/entities/specialty.entity';
import { AiChatRecommendationsService } from './ai-chat-recommendations.service';

describe('Chat booking recommendations', () => {
  const findSpecialties = jest.fn();
  const findDoctors = jest.fn();
  const service = new AiChatRecommendationsService(
    { find: findSpecialties } as unknown as Repository<Specialty>,
    { find: findDoctors } as unknown as Repository<Doctor>,
  );
  const specialty = { id: 4, name: 'Khoa Thần kinh', iconUrl: null };
  beforeEach(() => {
    findSpecialties.mockReset().mockResolvedValue([specialty]);
    findDoctors.mockReset().mockResolvedValue([]);
  });

  it('matches Vietnamese formatting variants, caps doctors at three and exposes public fields only', async () => {
    findDoctors.mockResolvedValue(
      Array.from({ length: 5 }, (_, index) => ({
        id: `d${index}`,
        userId: `u${index}`,
        specialtyId: 4,
        degree: 'MD',
        yearsOfExperience: 10 - index,
        licenseNumber: 'private-license',
        user: {
          id: `u${index}`,
          fullName: `Bác sĩ ${index}`,
          avatar: null,
          email: 'private@example.com',
        },
        specialty,
      })),
    );
    const result = await service.suggest('  Chuyên khoa THẦN KINH  ');
    expect(result.status).toBe('suggested');
    expect(result.specialty).toEqual(specialty);
    expect(result.doctors).toHaveLength(3);
    expect(result.doctors[0].id).toBe('d0');
    expect(JSON.stringify(result)).not.toContain('private');
    expect(findSpecialties).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isActive: true } }),
    );
    expect(findDoctors).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { specialtyId: 4, isActive: true, user: { isActive: true } },
        take: 3,
        order: {
          yearsOfExperience: 'DESC',
          user: { fullName: 'ASC' },
          id: 'ASC',
        },
      }),
    );
  });

  it('does not substitute another specialty when there is no exact match', async () => {
    const result = await service.suggest('Ngoại thần kinh');
    expect(result.status).toBe('no_specialty');
    expect(result.doctors).toEqual([]);
    expect(findDoctors).not.toHaveBeenCalled();
  });

  it('withholds recommendations if the specialty mapping is ambiguous', async () => {
    findSpecialties.mockResolvedValue([
      specialty,
      { ...specialty, id: 5, name: 'Thần kinh' },
    ]);
    expect((await service.suggest('Thần kinh')).status).toBe('no_specialty');
    expect(findDoctors).not.toHaveBeenCalled();
  });

  it('returns the matching specialty and an explicit notice when there are no active doctors', async () => {
    const result = await service.suggest('Thần kinh');
    expect(result.status).toBe('no_doctors');
    expect(result.specialty).toEqual(specialty);
    expect(result.doctors).toEqual([]);
    expect(result.message).toContain('chưa có bác sĩ');
  });
});
