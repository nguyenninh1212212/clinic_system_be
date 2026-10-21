import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Roles } from 'src/core/decorators/roles.decorator';
import { RefreshToken } from 'src/core/decorators/token.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { AccountType } from 'src/core/identity/account-type';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import {
  clearRefreshTokenCookie,
  setRefreshTokenCookie,
} from 'src/core/utils/cookie.util';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { MedicalRegisterDto } from './dto/medical-register.dto';

@ApiTags('Staff Authentication')
@Controller(['auth/staff', 'auth/medical'])
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class MedicalAuthController {
  constructor(private readonly authService: AuthService) {}
  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Nhân sự đăng nhập bằng email/username và mật khẩu nội bộ',
  })
  async login(@Body() body: LoginDto, @Res() res: Response) {
    const session = await this.authService.login(
      body.identifier,
      body.password,
    );
    setRefreshTokenCookie(res, session.refreshToken, AccountType.STAFF);
    return res.json({ accessToken: session.accessToken, user: session.user });
  }
  @Post('register')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Quản trị viên cấp tài khoản nhân sự (không phải tự đăng ký)',
  })
  register(@Body() body: MedicalRegisterDto) {
    return this.authService.registerMedical(body);
  }
  @Post(['refresh', 'refresh-token'])
  @HttpCode(200)
  refresh(@RefreshToken(AccountType.STAFF) token: string) {
    return this.authService.refreshToken(token);
  }
  @Post('logout')
  @HttpCode(200)
  async logout(
    @RefreshToken(AccountType.STAFF) token: string,
    @Res() res: Response,
  ) {
    try {
      await this.authService.logout(token);
    } finally {
      clearRefreshTokenCookie(res, AccountType.STAFF);
    }
    return res.json({ message: 'Đã đăng xuất' });
  }
  @Get('me')
  @UseGuards(JwtGuard)
  @ApiBearerAuth()
  me(@Req() req: Request) {
    return this.authService.getCurrentUser(req.user!.id);
  }
}
