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
import type { Response } from 'express';
import { MessageConstants } from 'src/constants/common.constants';
import { RefreshToken } from 'src/core/decorators/token.decorator';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { clearRefreshTokenCookie, setRefreshTokenCookie } from 'src/core/utils/cookie.util';
import { UAParser } from 'ua-parser-js';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {
  FacebookLoginDto,
  GoogleLoginDto,
  LinkProviderDto,
  RegisterDto,
  SetPasswordDto,
  UnlinkProviderDto,
} from './dto/social-login.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private extractClientInfo(req: any) {
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.connection?.remoteAddress;
    const userAgent = req.headers['user-agent'] as string;
    const parser = new UAParser(userAgent);
    const deviceInfo = `${parser.getDevice().vendor || ''} ${parser.getDevice().model || ''} - ${parser.getOS().name || ''} ${parser.getOS().version || ''}`.trim();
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

  @ApiOperation({ summary: 'Đăng nhập bằng Email hoặc Số điện thoại & Mật khẩu' })
  @Post('login')
  async login(
    @Req() req,
    @Res() res: Response,
    @Body() body: LoginDto,
  ) {
    const clientInfo = this.extractClientInfo(req);
    const response = await this.authService.login(body.email ?? body.phone ?? '', body.password, clientInfo);
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({
      accessToken: response.accessToken,
      user: response.user,
    });
  }

  @ApiOperation({ summary: 'Đăng ký tài khoản mới bằng Email & Mật khẩu' })
  @Post('register')
  async register(
    @Req() req,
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

  @ApiOperation({ summary: 'Đăng nhập / Đăng ký nhanh qua Google (Tự động liên kết tài khoản)' })
  @Post('google')
  async loginGoogle(
    @Req() req,
    @Res() res: Response,
    @Body() body: GoogleLoginDto,
  ) {
    const clientInfo = this.extractClientInfo(req);
    const response = await this.authService.loginWithGoogle(body.token, clientInfo);
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({
      accessToken: response.accessToken,
      user: response.user,
    });
  }

  @ApiOperation({ summary: 'Đăng nhập / Đăng ký nhanh qua Facebook (Tự động liên kết tài khoản)' })
  @Post('facebook')
  async loginFacebook(
    @Req() req,
    @Res() res: Response,
    @Body() body: FacebookLoginDto,
  ) {
    const clientInfo = this.extractClientInfo(req);
    const response = await this.authService.loginWithFacebook(body.accessToken, clientInfo);
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({
      accessToken: response.accessToken,
      user: response.user,
    });
  }

  @ApiOperation({ summary: 'Lấy thông tin người dùng hiện tại' })
  @Get('me')
  @UseGuards(JwtGuard)
  async getCurrentUser(@Req() req) {
    return this.authService.getCurrentUser(req.user.id);
  }

  @ApiOperation({ summary: 'Làm mới Access Token' })
  @Post('refresh-token')
  async refreshToken(@RefreshToken() refreshToken: string) {
    const response = await this.authService.refreshToken(refreshToken);
    return response;
  }

  @ApiOperation({ summary: 'Lấy danh sách các phương thức đăng nhập đã liên kết của người dùng' })
  @Get('providers')
  @UseGuards(JwtGuard)
  async getLinkedProviders(@Req() req) {
    return this.authService.getLinkedProviders(req.user.id);
  }

  @ApiOperation({ summary: 'Liên kết thêm phương thức Google hoặc Facebook' })
  @Post('link-provider')
  @UseGuards(JwtGuard)
  async linkProvider(@Req() req, @Body() body: LinkProviderDto) {
    return this.authService.linkProvider(req.user.id, body.provider, body.token);
  }

  @ApiOperation({ summary: 'Hủy liên kết phương thức đăng nhập' })
  @Post('unlink-provider')
  @UseGuards(JwtGuard)
  async unlinkProvider(@Req() req, @Body() body: UnlinkProviderDto) {
    return this.authService.unlinkProvider(req.user.id, body.provider);
  }

  @ApiOperation({ summary: 'Thiết lập mật khẩu mới (dành cho tài khoản tạo từ mạng xã hội)' })
  @Post('set-password')
  @UseGuards(JwtGuard)
  async setPassword(@Req() req, @Body() body: SetPasswordDto) {
    return this.authService.setPassword(req.user.id, body.password);
  }
}
