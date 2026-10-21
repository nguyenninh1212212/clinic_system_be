import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response, Request } from 'express';
import { MessageConstants } from 'src/constants/common.constants';
import { RefreshToken } from 'src/core/decorators/token.decorator';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import {
  clearRefreshTokenCookie,
  setRefreshTokenCookie,
} from 'src/core/utils/cookie.util';
import { UAParser } from 'ua-parser-js';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {
  LinkProviderDto,
  RegisterDto,
  SetPasswordDto,
  UnlinkProviderDto,
} from './dto/social-login.dto';
import {
  FacebookOAuthGuard,
  GoogleOAuthGuard,
} from '../../core/guards/social-oauth.guard';
import { UnauthorizedException } from '@nestjs/common';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { JwtPayloadDto } from './dto/jwt.dto';
import { SocialProfile } from './social-auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private extractClientInfo(req: Request) {
    const ipAddress =
      (req.headers['x-forwarded-for'] as string) ||
      req.connection?.remoteAddress;
    const userAgent = req.headers['user-agent'] as string;
    const parser = new UAParser(userAgent);
    const deviceInfo =
      `${parser.getDevice().vendor || ''} ${parser.getDevice().model || ''} - ${parser.getOS().name || ''} ${parser.getOS().version || ''}`.trim();
    return { ipAddress, userAgent, deviceInfo };
  }

  @ApiOperation({ summary: 'Đăng xuất tài khoản' })
  @Post('logout')
  async logout(@RefreshToken() refreshToken: string, @Res() res: Response) {
    await this.authService.logout(refreshToken);
    clearRefreshTokenCookie(res);
    return res.json({
      message: MessageConstants.LOGOUT_SUCCESS,
    });
  }

  @ApiOperation({
    summary: 'Đăng nhập bằng Email hoặc Số điện thoại & Mật khẩu',
  })
  @Post('login')
  async login(
    @Req() req: Request,
    @Res() res: Response,
    @Body() body: LoginDto,
  ) {
    const clientInfo = this.extractClientInfo(req);
    const response = await this.authService.login(
      body.identifier ?? '',
      body.password,
      clientInfo,
    );
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({
      accessToken: response.accessToken,
      user: response.user,
    });
  }

  @ApiOperation({ summary: 'Đăng ký tài khoản mới bằng Email & Mật khẩu' })
  @Post('register')
  async register(
    @Req() req: Request,
    @Res() res: Response,
    @Body() body: RegisterDto,
  ) {
    const clientInfo = this.extractClientInfo(req);
    const response = await this.authService.register(body, clientInfo);
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({
      accessToken: response.accessToken,
      user: response.user,
    });
  }

  @ApiOperation({ summary: 'Chuyển hướng đến Google để đăng nhập/đăng ký' })
  @Get('google')
  @UseGuards(GoogleOAuthGuard)
  async loginGoogle() {}

  @Get('google/callback')
  @UseGuards(GoogleOAuthGuard)
  async googleCallback(
    @Req()
    req: Request & {
      user: SocialProfile;
    },
    @Res() res: Response,
  ) {
    return this.completeOAuthLogin(req, res, AuthProvider.GOOGLE);
  }

  @ApiOperation({ summary: 'Chuyển hướng đến Facebook để đăng nhập/đăng ký' })
  @Get('facebook')
  @UseGuards(FacebookOAuthGuard)
  async loginFacebook() {}

  @Get('facebook/callback')
  @UseGuards(FacebookOAuthGuard)
  async facebookCallback(
    @Req()
    req: Request & {
      user: SocialProfile;
    },
    @Res() res: Response,
  ) {
    return this.completeOAuthLogin(req, res, AuthProvider.FACEBOOK);
  }

  @ApiOperation({ summary: 'Lấy thông tin người dùng hiện tại' })
  @Get('me')
  @UseGuards(JwtGuard)
  async getCurrentUser(@Req() req: { user: JwtPayloadDto }) {
    return this.authService.getCurrentUser(req.user.id);
  }

  @ApiOperation({ summary: 'Làm mới Access Token' })
  @Post('refresh-token')
  async refreshToken(@RefreshToken() refreshToken: string) {
    const response = await this.authService.refreshToken(refreshToken);
    return response;
  }

  @ApiOperation({
    summary:
      'Lấy danh sách các phương thức đăng nhập đã liên kết của người dùng',
  })
  @Get('providers')
  @UseGuards(JwtGuard)
  async getLinkedProviders(@Req() req: { user: JwtPayloadDto }) {
    return this.authService.getLinkedProviders(req.user.id);
  }

  @ApiOperation({ summary: 'Liên kết thêm phương thức Google hoặc Facebook' })
  @Post('link-provider')
  @UseGuards(JwtGuard)
  async linkProvider(
    @Req() req: { user: JwtPayloadDto },
    @Body() body: LinkProviderDto,
  ) {
    return this.authService.linkProvider(
      req.user.id,
      body.provider,
      body.token,
    );
  }

  @ApiOperation({ summary: 'Hủy liên kết phương thức đăng nhập' })
  @Post('unlink-provider')
  @UseGuards(JwtGuard)
  async unlinkProvider(
    @Req() req: { user: JwtPayloadDto },
    @Body() body: UnlinkProviderDto,
  ) {
    return this.authService.unlinkProvider(req.user.id, body.provider);
  }

  @ApiOperation({
    summary: 'Thiết lập mật khẩu mới (dành cho tài khoản tạo từ mạng xã hội)',
  })
  @Post('set-password')
  @UseGuards(JwtGuard)
  async setPassword(
    @Req() req: { user: JwtPayloadDto },
    @Body() body: SetPasswordDto,
  ) {
    return this.authService.setPassword(req.user.id, body.password);
  }

  private async completeOAuthLogin(
    req: Request & {
      user: SocialProfile;
    },
    res: Response,
    provider: AuthProvider,
  ) {
    this.assertOAuthState(req, res, provider);
    const response = await this.authService.loginWithSocialProfile(
      req.user,
      this.extractClientInfo(req),
    );
    setRefreshTokenCookie(res, response.refreshToken);
    const callbackUrl =
      process.env.OAUTH_SUCCESS_REDIRECT ||
      `${process.env.FRONTEND_URL || 'http://localhost:3001'}/auth/callback`;
    const separator = callbackUrl.includes('#') ? '&' : '#';
    return res.redirect(
      `${callbackUrl}${separator}access_token=${encodeURIComponent(response.accessToken)}`,
    );
  }

  private assertOAuthState(
    req: Request,
    res: Response,
    provider: AuthProvider,
  ) {
    const cookieName = `oauth_state_${provider.toLowerCase()}`;
    const expected = req.cookies?.[cookieName];
    const received = req.query?.state;
    res.clearCookie(cookieName, { path: '/api/v1/auth' });
    if (!expected || !received || expected !== received) {
      throw new UnauthorizedException(
        'OAuth state không hợp lệ hoặc đã hết hạn',
      );
    }
  }
}
