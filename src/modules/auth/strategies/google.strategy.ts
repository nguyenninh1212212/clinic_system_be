import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-google-oauth20';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { SocialProfile } from '../social-auth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('GOOGLE_CLIENT_SECRET'),
      callbackURL: configService.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): Promise<SocialProfile> {
    const email =
      profile.emails?.find((item) => item.verified)?.value ??
      profile.emails?.[0]?.value;
    return {
      provider: AuthProvider.GOOGLE,
      providerId: profile.id,
      email: email?.toLowerCase(),
      fullName: profile.displayName || email || profile.id,
      avatar: profile.photos?.[0]?.value,
      raw: profile._json,
    };
  }
}
