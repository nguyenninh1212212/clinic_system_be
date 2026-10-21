import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { randomBytes } from 'crypto';
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';

type OAuthRequest = ExpressRequest & {
  oauthState?: string;
};

function createSocialOAuthGuard(
  strategy: 'google' | 'facebook',
  scope: string[],
) {
  @Injectable()
  class SocialOAuthGuard extends AuthGuard(strategy) implements CanActivate {
    async canActivate(context: ExecutionContext): Promise<boolean> {
      const request = context.switchToHttp().getRequest<OAuthRequest>();
      const response = context.switchToHttp().getResponse<ExpressResponse>();
      if (!request.query?.code) {
        request.oauthState = randomBytes(32).toString('hex');
        response.cookie(
          `oauth_state_${strategy}`,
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
