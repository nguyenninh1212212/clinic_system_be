import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { randomBytes } from 'crypto';
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';

type OAuthRequest = ExpressRequest & {
  oauthState?: string;
  cookies?: Record<string, unknown>;
};

function createSocialOAuthGuard(
  strategy: 'google' | 'facebook',
  scope: string[],
) {
  @Injectable()
  class SocialOAuthGuard
    extends AuthGuard(`patient-${strategy}`)
    implements CanActivate
  {
    async canActivate(context: ExecutionContext): Promise<boolean> {
      const request = context.switchToHttp().getRequest<OAuthRequest>();
      const response = context.switchToHttp().getResponse<ExpressResponse>();
      const enabled =
        strategy === 'google'
          ? process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
          : process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET;
      if (!enabled)
        throw new ServiceUnavailableException('Chưa cấu hình OAuth provider');
      if (request.query?.code || request.path.endsWith('/callback')) {
        const expected = request.cookies?.[
          `patient_oauth_state_${strategy}`
        ] as unknown;
        response.clearCookie(`patient_oauth_state_${strategy}`, {
          path: '/api/v1/auth',
        });
        if (
          typeof expected !== 'string' ||
          !expected ||
          request.query.state !== expected
        ) {
          const linkCookie =
            request.cookies?.[`patient_oauth_link_${strategy}`];
          if (typeof linkCookie === 'string') {
            const production = process.env.NODE_ENV === 'production';
            response.clearCookie(`patient_oauth_link_${strategy}`, {
              httpOnly: true,
              secure: production,
              sameSite: (production ? 'none' : 'lax') as 'none' | 'lax',
              path: '/api/v1/auth/patients',
            });
            const frontendUrl =
              process.env.PATIENT_FRONTEND_URL || 'http://localhost:3001';
            const profileUrl = new URL('/patient/profiles', frontendUrl);
            profileUrl.searchParams.set('oauth_link', 'error');
            profileUrl.searchParams.set('provider', strategy);
            response.redirect(profileUrl.toString());
            return false;
          }
          const frontendUrl = (
            process.env.PATIENT_FRONTEND_URL || 'http://localhost:3001'
          ).replace(/\/+$/, '');
          const loginUrl = new URL(`${frontendUrl}/login`);
          loginUrl.searchParams.set('error', 'oauth_state_invalid');
          response.redirect(loginUrl.toString());
          return false;
        }
      } else {
        if (
          request.path.endsWith('/link') &&
          typeof request.cookies?.[`patient_oauth_link_${strategy}`] !==
            'string'
        ) {
          throw new UnauthorizedException(
            'Yêu cầu liên kết tài khoản đã hết hạn hoặc không hợp lệ',
          );
        }
        request.oauthState = randomBytes(32).toString('hex');
        response.cookie(
          `patient_oauth_state_${strategy}`,
          request.oauthState,
          this.cookieOptions,
        );
      }
      return super.canActivate(context) as Promise<boolean>;
    }

    getAuthenticateOptions(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest<OAuthRequest>();
      return { scope, session: false, state: request.oauthState };
    }

    get cookieOptions() {
      return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax' as const,
        path: '/api/v1/auth',
        maxAge: 10 * 60 * 1000,
      };
    }
  }
  return SocialOAuthGuard;
}

export class GoogleOAuthGuard extends createSocialOAuthGuard('google', [
  'email',
  'profile',
]) {}
export class FacebookOAuthGuard extends createSocialOAuthGuard('facebook', [
  'email',
  'public_profile',
]) {}
