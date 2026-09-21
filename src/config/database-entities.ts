import { Notification } from 'src/modules/notifications/entities/notification.entity';
import { Permission } from 'src/modules/permissions/entities/permission.entity';
import { Position } from 'src/modules/positions/entities/position.entity';
import { UserProvider } from 'src/modules/users/entities/user-provider.entity';
import { User } from 'src/modules/users/entities/user.entity';

export const DATABASE_ENTITIES = [
  User,
  UserProvider,
  Permission,
  Position,
  Notification,
];
