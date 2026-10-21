import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { RefreshToken } from 'src/core/decorators/token.decorator';
import { PatientJwtGuard } from 'src/core/guards/jwt.guard';
import { AccountType } from 'src/core/identity/account-type';
import {
  clearRefreshTokenCookie,
  setRefreshTokenCookie,
} from 'src/core/utils/cookie.util';
import { PatientAccountsService } from '../patient_accounts/patient-accounts.service';
import {
  ChangePatientPasswordDto,
  ForgotPatientPasswordDto,
  RegisterPatientAccountDto,
  ResetPatientPasswordDto,
  UpdatePatientAccountDto,
} from '../patient_accounts/dto/patient-account.dto';
import {
  FacebookOAuthGuard,
  GoogleOAuthGuard,
} from 'src/core/guards/social-oauth.guard';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { SocialAuthService, SocialProfile } from './social-auth.service';
import { LoginDto } from './dto/login.dto';
import {
  LinkProviderDto,
  SetPasswordDto,
  UnlinkProviderDto,
} from './dto/social-login.dto';

@ApiTags('Patient Authentication')
@Controller(['auth/patient', 'auth/patients', 'auth'])
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class PatientAuthController {
  constructor(
    private readonly accounts: PatientAccountsService,
    private readonly oauth: SocialAuthService,
  ) {}
  private respond(
    res: Response,
    session: Awaited<ReturnType<PatientAccountsService['login']>>,
  ) {
    setRefreshTokenCookie(res, session.refreshToken, AccountType.PATIENT);
    return res.json({ accessToken: session.accessToken, user: session.user });
  }
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Bệnh nhân đăng nhập bằng email và mật khẩu' })
  async login(@Body() body: LoginDto, @Res() res: Response) {
    return this.respond(
      res,
      await this.accounts.login(body.identifier, body.password),
    );
  }
  @Post('register')
  @ApiOperation({
    summary: 'Tạo tài khoản bệnh nhân; không tự tạo hoặc ghép hồ sơ y tế',
  })
  async register(
    @Body() body: RegisterPatientAccountDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.respond(res, await this.accounts.register(body, req.ip));
  }
  @Post(['refresh', 'refresh-token'])
  @HttpCode(200)
  refresh(@RefreshToken(AccountType.PATIENT) token: string) {
    return this.accounts.refresh(token);
  }
  @Post('logout')
  @HttpCode(200)
  async logout(
    @RefreshToken(AccountType.PATIENT) token: string,
    @Res() res: Response,
  ) {
    try {
      await this.accounts.logout(token);
    } finally {
      clearRefreshTokenCookie(res, AccountType.PATIENT);
    }
    return res.json({ message: 'Đã đăng xuất' });
  }
  @Get('me')
  @UseGuards(PatientJwtGuard)
  @ApiBearerAuth()
  me(@Req() req: Request) {
    return this.accounts.me(req.user!.id);
  }
  @Patch('me')
  @UseGuards(PatientJwtGuard)
  @ApiBearerAuth()
  update(@Req() req: Request, @Body() body: UpdatePatientAccountDto) {
    return this.accounts.update(req.user!.id, body);
  }
  @Post('change-password')
  @UseGuards(PatientJwtGuard)
  @ApiBearerAuth()
  changePassword(@Req() req: Request, @Body() body: ChangePatientPasswordDto) {
    return this.accounts.changePassword(
      req.user!.id,
      body.password,
      body.oldPassword,
    );
  }
  @Post('forgot-password')
  @HttpCode(200)
  forgot(@Body() body: ForgotPatientPasswordDto, @Req() req: Request) {
    return this.accounts.forgotPassword(body.email, req.ip);
  }
  @Post('reset-password')
  @HttpCode(200)
  reset(@Body() body: ResetPatientPasswordDto, @Req() req: Request) {
    return this.accounts.resetPassword(body.token, body.password, req.ip);
  }
  @Get('providers')
  @UseGuards(PatientJwtGuard)
  @ApiBearerAuth()
  providers(@Req() req: Request) {
    return this.accounts.providers(req.user!.id);
  }
  @Post('link-provider')
  @UseGuards(PatientJwtGuard)
  @ApiBearerAuth()
  async link(@Req() req: Request, @Body() body: LinkProviderDto) {
    if (body.provider === AuthProvider.LOCAL)
      throw new UnauthorizedException('Dùng chức năng thiết lập mật khẩu');
    const profile =
      body.provider === AuthProvider.GOOGLE
        ? await this.oauth.verifyGoogleToken(body.token)
        : await this.oauth.verifyFacebookToken(body.token);
    return this.accounts.linkProvider(req.user!.id, profile);
  }
  @Post('unlink-provider')
  @UseGuards(PatientJwtGuard)
  @ApiBearerAuth()
  unlink(@Req() req: Request, @Body() body: UnlinkProviderDto) {
    return this.accounts.unlinkProvider(req.user!.id, body.provider);
  }
  @Post('set-password')
  @UseGuards(PatientJwtGuard)
  @ApiBearerAuth()
  setPassword(@Req() req: Request, @Body() body: SetPasswordDto) {
    return this.accounts.changePassword(
      req.user!.id,
      body.password,
      undefined,
      true,
    );
  }
  @Get('google')
  @UseGuards(GoogleOAuthGuard)
  google() {}
  @Get('facebook')
  @UseGuards(FacebookOAuthGuard)
  facebook() {}
  @Get('google/callback')
  @UseGuards(GoogleOAuthGuard)
  googleCallback(
    @Req() req: Omit<Request, 'user'> & { user: SocialProfile },
    @Res() res: Response,
  ) {
    return this.completeOAuth(req, res);
  }
  @Get('facebook/callback')
  @UseGuards(FacebookOAuthGuard)
  facebookCallback(
    @Req() req: Omit<Request, 'user'> & { user: SocialProfile },
    @Res() res: Response,
  ) {
    return this.completeOAuth(req, res);
  }

  private async completeOAuth(
    req: Omit<Request, 'user'> & { user: SocialProfile },
    res: Response,
  ) {
    const session = await this.accounts.loginWithSocialProfile(req.user);
    setRefreshTokenCookie(res, session.refreshToken, AccountType.PATIENT);
    const callback =
      process.env.OAUTH_SUCCESS_REDIRECT ||
      `${process.env.PATIENT_FRONTEND_URL || 'http://localhost:3001'}/auth/callback`;
    const url = new URL(callback);
    url.hash = new URLSearchParams({
      access_token: session.accessToken,
    }).toString();
    return res.redirect(url.toString());
  }
}
