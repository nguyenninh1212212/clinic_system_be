import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  Res,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { setRefreshTokenCookie } from 'src/core/utils/cookie.util';
import { extractClientInfo } from './auth-client-info';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/social-login.dto';

@ApiTags('Patient Auth')
@Controller(['auth/patients', 'auth'])
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class PatientAuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Người bệnh đăng nhập bằng email hoặc số điện thoại',
  })
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const response = await this.authService.login(
      body.identifier,
      body.password,
      extractClientInfo(req),
      'PATIENT',
    );
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({ accessToken: response.accessToken, user: response.user });
  }

  @Post('register')
  @ApiOperation({ summary: 'Người bệnh tự đăng ký tài khoản' })
  async register(
    @Body() body: RegisterDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const response = await this.authService.register(
      body,
      extractClientInfo(req),
    );
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({ accessToken: response.accessToken, user: response.user });
  }
}
