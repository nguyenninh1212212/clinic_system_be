import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AppWebSocketGateway } from './websocket.gateway';
import { WebSocketService } from './websocket.service';
import { ConfigModule, ConfigService } from '@nestjs/config';

@Module({
    imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '30m' },
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [
    AppWebSocketGateway,
    WebSocketService,
  ],
  exports: [WebSocketService],
})
export class WebSocketModule {}