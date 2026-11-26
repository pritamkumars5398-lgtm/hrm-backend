import {
  SetMetadata,
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import {
  PlatformRole,
  SuperAdminJwtPayload,
} from '../auth/superadmin-jwt.payload';

export const PLATFORM_ROLES_KEY = 'platform_roles';
export const RequirePlatformRole = (...roles: PlatformRole[]) =>
  SetMetadata(PLATFORM_ROLES_KEY, roles);

export const CurrentPlatformUser = createParamDecorator(
  (data: keyof SuperAdminJwtPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ platformUser?: SuperAdminJwtPayload }>();
    const user = request.platformUser;
    return data && user ? user[data] : user;
  },
);
