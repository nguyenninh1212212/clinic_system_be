import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { MessageConstants } from 'src/constants/common.constants';
import { RefreshToken } from 'src/core/decorators/token.decorator';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { clearRefreshTokenCookie, setRefreshTokenCookie } from 'src/core/utils/cookie.util';
import { UAParser } from 'ua-parser-js';
import { AuthService } from './auth.service';
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}
  @Post('logout')
  async logout(@RefreshToken() refreshToken: string, @Res() res: Response) {
    await this.authService.logout(refreshToken);
    clearRefreshTokenCookie(res);
    return res.json({
      message: MessageConstants.LOGOUT_SUCCESS,
    });
  }
  @Post('login')
  async login(@Req() req, @Res() res: Response, @Body() body: { email: string; password: string }) {
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.connection.remoteAddress;
    const userAgent = req.headers['user-agent'] as string;
    const parser = new UAParser(userAgent);
    const deviceInfo = `${parser.getDevice().vendor || ''} ${parser.getDevice().model || ''} - ${parser.getOS().name} ${parser.getOS().version}`;
    const response = await this.authService.login(body.email, body.password, {
      ipAddress,
      deviceInfo,
      userAgent,
    });
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({
      accessToken: response.accessToken,
      user: response.user,
    });
  }
  @Get('me')
  @UseGuards(JwtGuard)
  async getCurrentUser(@Req() req) {
    return this.authService.getCurrentUser(req.user.id);
  }

  @Post('refresh-token')
  async refreshToken(@RefreshToken() refreshToken: string) {
    const response = await this.authService.refreshToken(refreshToken);
    return response;
  }
}
