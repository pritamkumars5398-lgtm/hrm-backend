import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import {
  PlatformRole,
  SUPERADMIN_AUTH_COOKIE,
  SuperAdminJwtPayload,
} from '../auth/superadmin-jwt.payload';

export interface SuperAdminRequest extends Request {
  platformUser?: SuperAdminJwtPayload;
}

@Injectable()
export class PlatformAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SuperAdminRequest>();

    const cookieToken = (
      request.cookies as Record<string, string> | undefined
    )?.[SUPERADMIN_AUTH_COOKIE];

    const authHeader = request.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;

    const token = bearerToken || cookieToken;

    if (!token) {
      throw new UnauthorizedException(
        'Authentication required. Please sign in as a platform administrator.',
      );
    }

    const secret =
      this.configService.get<string>('SUPERADMIN_JWT_SECRET') ||
      this.configService.get<string>('JWT_SECRET');

    try {
      const payload = await this.jwtService.verifyAsync<SuperAdminJwtPayload>(
        token,
        { secret },
      );

      if (payload.type !== 'superadmin') {
        throw new UnauthorizedException('Invalid platform token.');
      }

      // Verify user is active in DB
      const user = await this.prisma.platformUser.findUnique({
        where: { id: payload.sub },
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException(
          'Platform account not found or has been deactivated.',
        );
      }

      request.platformUser = {
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role as PlatformRole,
        type: 'superadmin',
      };

      return true;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException(
        'Your platform session has expired or is invalid. Please sign in again.',
      );
    }
  }
}
