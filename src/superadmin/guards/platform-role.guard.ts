import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PLATFORM_ROLES_KEY } from './platform-roles.decorator';
import { PlatformRole } from '../auth/superadmin-jwt.payload';
import { SuperAdminRequest } from './platform-auth.guard';

@Injectable()
export class PlatformRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<PlatformRole[]>(
      PLATFORM_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // If no roles specified on endpoint, default is accessible to all platform staff
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<SuperAdminRequest>();
    const user = request.platformUser;

    if (!user) {
      throw new ForbiddenException('Platform authorization required.');
    }

    const userRole = user.role;

    // Platform owner has universal superuser access
    if (userRole === 'platform_owner' || userRole === 'owner') {
      return true;
    }

    const hasRole = requiredRoles.includes(userRole);
    if (!hasRole) {
      throw new ForbiddenException(
        `Insufficient permissions. Your role '${userRole}' cannot perform this action.`,
      );
    }

    return true;
  }
}
