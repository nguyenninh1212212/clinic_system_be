import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthProvider } from 'src/core/enums/commom.enum';
import type { Profile as GoogleProfile } from 'passport-google-oauth20';

type GoogleProfileJson = GoogleProfile['_json'] & {
  error?: string;
  error_description?: string;
};

type FacebookProfileJson = {
  id: string;
  name?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  picture?: {
    data?: {
      url?: string;
      is_silhouette?: boolean;
    };
  };
  error?: {
    message: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
};

export interface SocialProfile {
  provider: AuthProvider;
  providerId: string;
  emailVerified?: boolean;
  email?: string;
  fullName?: string;
  avatar?: string;
  raw?: any;
}

@Injectable()
export class SocialAuthService {
  async verifyGoogleToken(token: string): Promise<SocialProfile> {
    try {
      const response = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`,
      );

      if (response.ok) {
        const data = (await response.json()) as GoogleProfileJson;

        if (data.error_description || data.error) {
          throw new UnauthorizedException('Token Google không hợp lệ');
        }

        const isEmailVerified =
          data.email_verified === true ||
          data.email_verified?.toString() === 'true';
        if (
          !process.env.GOOGLE_CLIENT_ID ||
          (data as unknown as { aud?: string }).aud !==
            process.env.GOOGLE_CLIENT_ID
        ) {
          throw new UnauthorizedException(
            'Token Google không thuộc ứng dụng này',
          );
        }
        if (!isEmailVerified) {
          throw new BadRequestException('Email Google chưa được xác thực');
        }

        return {
          provider: AuthProvider.GOOGLE,
          emailVerified: true,
          providerId: data.sub,
          email: data.email?.toLowerCase(),
          fullName: data.name || data.email,
          avatar: data.picture,
          raw: data,
        };
      }

      throw new UnauthorizedException(
        'Token Google không hợp lệ hoặc đã hết hạn',
      );
    } catch (error: any) {
      if (
        error instanceof UnauthorizedException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new UnauthorizedException('Không thể xác thực với Google');
    }
  }

  async verifyFacebookToken(accessToken: string): Promise<SocialProfile> {
    try {
      const appId = process.env.FACEBOOK_APP_ID;
      const appSecret = process.env.FACEBOOK_APP_SECRET;
      if (!appId || !appSecret)
        throw new UnauthorizedException('Chưa cấu hình Facebook');
      const validation = await fetch(
        `https://graph.facebook.com/debug_token?input_token=${encodeURIComponent(accessToken)}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`,
        { signal: AbortSignal.timeout(5000) },
      );
      const validated = (await validation.json()) as {
        data?: { is_valid?: boolean; app_id?: string; user_id?: string };
      };
      if (
        !validation.ok ||
        !validated.data?.is_valid ||
        validated.data.app_id !== appId ||
        !validated.data.user_id
      )
        throw new UnauthorizedException(
          'Token Facebook không thuộc ứng dụng này',
        );

      const response = await fetch(
        `https://graph.facebook.com/v19.0/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(
          accessToken,
        )}`,
      );

      const data = (await response.json()) as FacebookProfileJson;

      if (!response.ok || data.error || data.id !== validated.data.user_id) {
        throw new UnauthorizedException(
          data.error?.message ||
            'Access Token Facebook không hợp lệ hoặc đã hết hạn',
        );
      }

      return {
        provider: AuthProvider.FACEBOOK,
        providerId: data.id,
        email: data.email?.toLowerCase(),
        fullName: data.name,
        avatar: data.picture?.data?.url,
        raw: data,
      };
    } catch (error) {
      if (
        error instanceof UnauthorizedException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new UnauthorizedException('Không thể xác thực với Facebook');
    }
  }
}
