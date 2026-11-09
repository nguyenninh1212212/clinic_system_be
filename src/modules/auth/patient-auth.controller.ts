import {
  Body,
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Patch,
  Param,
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
import { RedisService } from 'src/core/cache/redis-cache.service';
import { PatientJwtGuard } from 'src/core/guards/jwt.guard';
import { AccountType } from 'src/core/identity/account-type';
import {
  clearRefreshTokenCookie,
  setRefreshTokenCookie,
} from 'src/core/utils/cookie.util';
import { PatientAccountsService } from '../patient_accounts/patient-accounts.service';
import { PhonePasswordResetService } from '../patient_accounts/phone-password-reset.service';
import { SocialPhoneRegistrationService } from '../patient_accounts/social-phone-registration.service';
import {
  ChangePatientPasswordDto,
  ForgotPatientPasswordDto,
  RegisterPatientAccountDto,
  ResetPatientPasswordDto,
  SocialPhoneRequestDto,
  SocialPhoneCompleteDto,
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
import { randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';

type OAuthLinkIntent = {
  accountId: string;
  provider: AuthProvider.GOOGLE | AuthProvider.FACEBOOK;
};

type OAuthCallbackRequest = Omit<Request, 'user'> & {
  user: SocialProfile;
  cookies?: Record<string, unknown>;
};

@ApiTags('Patient Authentication')
@Controller(['auth/patients'])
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
    private readonly redis: RedisService,
    private readonly phoneReset: PhonePasswordResetService,
    private readonly socialRegistration: SocialPhoneRegistrationService,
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
  @ApiOperation({
    summary: 'Bệnh nhân đăng nhập bằng email hoặc số điện thoại và mật khẩu',
  })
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
  @Post(['refresh'])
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
    return this.phoneReset.request(body.phone, req.ip);
  }
  @Post('social/phone/request')
  @HttpCode(200)
  requestSocialPhone(@Body() body: SocialPhoneRequestDto, @Req() req: Request) {
    return this.socialRegistration.request(body.intent, body.phone, req.ip);
  }
  @Post('social/phone/complete')
  @HttpCode(200)
  async completeSocialPhone(
    @Body() body: SocialPhoneCompleteDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.respond(
      res,
      await this.socialRegistration.complete(body.intent, body.otp, req.ip),
    );
  }
  @Post('reset-password')
  @HttpCode(200)
  reset(@Body() body: ResetPatientPasswordDto, @Req() req: Request) {
    return this.phoneReset.reset(
      body.challengeId,
      body.otp,
      body.password,
      req.ip,
    );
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
  @Post('providers/:provider/link')
  @UseGuards(PatientJwtGuard)
  @ApiBearerAuth()
  async beginProviderLink(
    @Param('provider') providerValue: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const provider = this.parseOAuthProvider(providerValue);
    const intent = randomBytes(32).toString('hex');
    await this.redis.setStrict(
      this.oauthLinkKey(intent),
      JSON.stringify({
        accountId: req.user!.id,
        provider,
      } satisfies OAuthLinkIntent),
      10 * 60,
    );
    res.cookie(
      this.oauthLinkCookieName(provider),
      intent,
      this.oauthLinkCookieOptions(),
    );
    return res.status(201).json({
      url: `/auth/patients/${provider.toLowerCase()}/link`,
    });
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
  @Get('google/link')
  @UseGuards(GoogleOAuthGuard)
  googleLink() {}
  @Get('facebook/link')
  @UseGuards(FacebookOAuthGuard)
  facebookLink() {}
  @Get('google/callback')
  @UseGuards(GoogleOAuthGuard)
  googleCallback(@Req() req: OAuthCallbackRequest, @Res() res: Response) {
    return this.completeOAuth(req, res, AuthProvider.GOOGLE);
  }
  @Get('facebook/callback')
  @UseGuards(FacebookOAuthGuard)
  facebookCallback(@Req() req: OAuthCallbackRequest, @Res() res: Response) {
    return this.completeOAuth(req, res, AuthProvider.FACEBOOK);
  }

  private async completeOAuth(
    req: OAuthCallbackRequest,
    res: Response,
    callbackProvider: AuthProvider.GOOGLE | AuthProvider.FACEBOOK,
  ) {
    const rawIntent = req.cookies?.[this.oauthLinkCookieName(callbackProvider)];
    if (rawIntent !== undefined) {
      res.clearCookie(
        this.oauthLinkCookieName(callbackProvider),
        this.oauthLinkClearCookieOptions(),
      );
      try {
        if (typeof rawIntent !== 'string' || !/^[a-f0-9]{64}$/i.test(rawIntent))
          throw new BadRequestException('Yêu cầu liên kết không hợp lệ');
        const key = this.oauthLinkKey(rawIntent);
        const serialized = await this.redis.getStrict(key);
        if (!serialized)
          throw new BadRequestException('Yêu cầu liên kết đã hết hạn');
        const intent = JSON.parse(serialized) as unknown;
        if (!this.isOAuthLinkIntent(intent, callbackProvider))
          throw new BadRequestException('Yêu cầu liên kết không hợp lệ');
        if (!(await this.redis.compareAndSetStrict(key, serialized, null)))
          throw new BadRequestException('Yêu cầu liên kết đã được sử dụng');
        if (req.user.provider !== callbackProvider)
          throw new BadRequestException('OAuth provider không khớp');
        await this.accounts.linkProvider(intent.accountId, req.user);
        return res.redirect(
          this.oauthLinkRedirectUrl('success', callbackProvider),
        );
      } catch {
        return res.redirect(
          this.oauthLinkRedirectUrl('error', callbackProvider),
        );
      }
    }

    const intent = await this.socialRegistration.begin(req.user);
    if (intent) {
      const url = new URL(
        '/auth/complete-profile',
        process.env.PATIENT_FRONTEND_URL || 'http://localhost:3001',
      );
      url.hash = new URLSearchParams({ intent }).toString();
      return res.redirect(url.toString());
    }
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

  private parseOAuthProvider(
    value: string,
  ): AuthProvider.GOOGLE | AuthProvider.FACEBOOK {
    switch (value.trim().toLowerCase()) {
      case 'google':
        return AuthProvider.GOOGLE;
      case 'facebook':
        return AuthProvider.FACEBOOK;
      default:
        throw new BadRequestException('OAuth provider không hợp lệ');
    }
  }

  private oauthLinkKey(intent: string) {
    return `auth:patient:oauth-link:${intent}`;
  }

  private oauthLinkCookieName(
    provider: AuthProvider.GOOGLE | AuthProvider.FACEBOOK,
  ) {
    return `patient_oauth_link_${provider.toLowerCase()}`;
  }

  private oauthLinkCookieOptions(): CookieOptions {
    const production = process.env.NODE_ENV === 'production';
    return {
      httpOnly: true,
      secure: production,
      sameSite: production ? 'none' : 'lax',
      path: '/api/v1/auth/patients',
      maxAge: 10 * 60 * 1000,
    };
  }

  private oauthLinkClearCookieOptions(): CookieOptions {
    const { maxAge: _maxAge, ...options } = this.oauthLinkCookieOptions();
    return options;
  }

  private isOAuthLinkIntent(
    value: unknown,
    provider: AuthProvider.GOOGLE | AuthProvider.FACEBOOK,
  ): value is OAuthLinkIntent {
    if (!value || typeof value !== 'object') return false;
    const intent = value as Partial<OAuthLinkIntent>;
    return (
      typeof intent.accountId === 'string' &&
      intent.accountId.length > 0 &&
      intent.provider === provider
    );
  }

  private oauthLinkRedirectUrl(
    status: 'success' | 'error',
    provider: AuthProvider.GOOGLE | AuthProvider.FACEBOOK,
  ) {
    const frontend =
      process.env.PATIENT_FRONTEND_URL || 'http://localhost:3001';
    const url = new URL('/patient/profiles', frontend);
    url.searchParams.set('oauth_link', status);
    url.searchParams.set('provider', provider.toLowerCase());
    return url.toString();
  }
}
