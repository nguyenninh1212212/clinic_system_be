import { Repository } from 'typeorm';
import { AuthProvider } from '../../core/enums/commom.enum';
import { UserProvider } from './entities/user-provider.entity';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

// Repository injection is supplied directly in these unit tests.
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

describe('UsersService social login', () => {
  const findOne = jest.fn();
  const save = jest.fn();
  let service: UsersService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new UsersService(
      null!,
      { findOne, save } as unknown as Repository<UserProvider>,
      null!,
      null!,
      null!,
      null!,
      null!,
      null!,
    );
  });

  it('loads and reuses the linked user without inserting a duplicate provider', async () => {
    const user = { id: 'linked-user', isActive: true } as User;
    findOne.mockImplementation((options: { relations?: { user?: boolean } }) =>
      Promise.resolve({
        userId: user.id,
        user: options.relations?.user ? user : undefined,
      }),
    );

    await expect(
      service.findOrCreateSocialUser({
        provider: AuthProvider.GOOGLE,
        providerId: 'google-subject',
      }),
    ).resolves.toBe(user);
    expect(findOne).toHaveBeenCalledWith({
      where: { provider: AuthProvider.GOOGLE, providerId: 'google-subject' },
      relations: { user: true },
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('preserves inactive status so the auth service can reject the login', async () => {
    const user = { id: 'inactive-user', isActive: false } as User;
    findOne.mockResolvedValue({ user });

    await expect(
      service.findOrCreateSocialUser({
        provider: AuthProvider.FACEBOOK,
        providerId: 'facebook-subject',
      }),
    ).resolves.toBe(user);
    expect(save).not.toHaveBeenCalled();
  });

  it('rejects an orphaned provider instead of linking it to another account by email', async () => {
    findOne.mockResolvedValue({ userId: 'missing-user', user: null });

    await expect(
      service.findOrCreateSocialUser({
        provider: AuthProvider.GOOGLE,
        providerId: 'google-subject',
        email: 'another@example.com',
      }),
    ).rejects.toThrow('Không tìm thấy người dùng đã liên kết');
    expect(save).not.toHaveBeenCalled();
  });
});
