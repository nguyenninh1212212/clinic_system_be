import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-facebook';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { SocialProfile } from '../social-auth.service';

@Injectable()
export class FacebookStrategy extends PassportStrategy(
  Strategy,
  'patient-facebook',
) {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.get<string>('FACEBOOK_APP_ID') || 'disabled',
      clientSecret:
        configService.get<string>('FACEBOOK_APP_SECRET') || 'disabled',
      callbackURL:
        configService.get<string>('FACEBOOK_CALLBACK_URL') ||
        'http://localhost:8000/api/v1/auth/patients/facebook/callback',
      profileFields: ['id', 'displayName', 'emails', 'photos'],
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): SocialProfile {
    const email = profile.emails?.[0]?.value;
    return {
      provider: AuthProvider.FACEBOOK,
      providerId: profile.id,
      email: email?.toLowerCase(),
      fullName: profile.displayName || email || profile.id,
      avatar: profile.photos?.[0]?.value,

      raw: profile._json,
    };
  }
}
