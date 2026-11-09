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
import { RefreshToken } from 'src/core/decorators/token.decorator';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { AccountType } from 'src/core/identity/account-type';
import {
  clearRefreshTokenCookie,
  setRefreshTokenCookie,
} from 'src/core/utils/cookie.util';
import { AuthService } from './auth.service';
import type { CurrentUserResponse } from './auth.service';
import { LoginDto } from './dto/login.dto';

@ApiTags('Staff Authentication')
@Controller(['auth/staff'])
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
  @Post(['refresh'])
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
  async me(@Req() req: Request): Promise<CurrentUserResponse> {
    return this.authService.getCurrentUser(req.user!.id);
  }
}
