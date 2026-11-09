import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-google-oauth20';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { SocialProfile } from '../social-auth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(
  Strategy,
  'patient-google',
) {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.get<string>('GOOGLE_CLIENT_ID') || 'disabled',
      clientSecret:
        configService.get<string>('GOOGLE_CLIENT_SECRET') || 'disabled',
      callbackURL:
        configService.get<string>('GOOGLE_CALLBACK_URL') ||
        'http://localhost:8000/api/v1/auth/patients/google/callback',
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): SocialProfile {
    const email =
      profile.emails?.find((item) => item.verified)?.value ??
      profile.emails?.[0]?.value;
    return {
      provider: AuthProvider.GOOGLE,
      providerId: profile.id,
      emailVerified:
        profile.emails?.some((item) => item.verified === true) ||
        (profile._json as { email_verified?: boolean }).email_verified === true,
      email: email?.toLowerCase(),
      fullName: profile.displayName || email || profile.id,
      avatar: profile.photos?.[0]?.value,
      raw: profile._json,
    };
  }
}
