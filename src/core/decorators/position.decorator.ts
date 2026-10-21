import { SetMetadata } from '@nestjs/common';
import { PositionCode } from '../enums/commom.enum';

export const POSITION_KEY = 'position';

export const RequirePosition = (positionCode: PositionCode | PositionCode[]) =>
  SetMetadata(POSITION_KEY, positionCode);
