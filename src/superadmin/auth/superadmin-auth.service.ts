import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'node:crypto';
import type { CookieOptions, Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformAuditService } from '../services/platform-audit.service';
import { TotpService } from '../team/services/totp.service';
import {
  PlatformRole,
  SUPERADMIN_AUTH_COOKIE,
  SuperAdminJwtPayload,
} from './superadmin-jwt.payload';
import {
  SuperAdminForgotPasswordDto,
  SuperAdminLoginDto,
  SuperAdminResetPasswordDto,
} from './dto/superadmin-auth.dto';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const BCRYPT_ROUNDS = 10;

function superAdminCookieOptions(isProduction: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    path: '/',
    maxAge: SEVEN_DAYS_MS,
  };
}

@Injectable()
export class SuperAdminAuthService {
  private readonly logger = new Logger(SuperAdminAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: PlatformAuditService,
    private readonly totpService: TotpService,
  ) {}

  private getJwtSecret(): string {
    return (
      this.configService.get<string>('SUPERADMIN_JWT_SECRET') ||
      this.configService.get<string>('JWT_SECRET') ||
      'superadmin_fallback_secret_keystone'
    );
  }

  async login(
    dto: SuperAdminLoginDto,
    res: Response,
    ip: string = '127.0.0.1',
  ): Promise<{
    user: {
      id: string;
      email: string;
      name: string;
      role: PlatformRole;
    };
    token: string;
  }> {
    const cleanEmail = dto.email.trim().toLowerCase();

    // Check if account exists in PlatformUser
    const platformUser = await this.prisma.platformUser.findUnique({
      where: { email: cleanEmail },
    });

    if (!platformUser) {
      // Check if user is a tenant/company user trying to access platform owner console
      const tenantUser = await this.prisma.user.findUnique({
        where: { email: cleanEmail },
      });

      if (tenantUser) {
        throw new ForbiddenException(
          'This portal is restricted to Keystone platform staff. If you are a company administrator or employee, please sign in at /login.',
        );
      }

      // Record failed attempt in audit log
      await this.auditService.logAudit({
        actor: {
          id: 'anonymous',
          name: 'Unknown',
          email: cleanEmail,
          role: 'unknown',
        },
        action: 'auth.login.failed_unknown_user',
        ip,
      });

      throw new UnauthorizedException('Invalid platform credentials.');
    }

    if (!platformUser.isActive) {
      throw new ForbiddenException(
        'This platform account has been deactivated. Please contact the platform owner.',
      );
    }

    // Check account lockout
    const now = new Date();
    if (platformUser.lockedUntil && platformUser.lockedUntil > now) {
      const minutesRemaining = Math.ceil(
        (platformUser.lockedUntil.getTime() - now.getTime()) / (60 * 1000),
      );
      throw new UnauthorizedException(
        `Account temporarily locked due to ${MAX_FAILED_ATTEMPTS} consecutive failed attempts. Try again in ${minutesRemaining} minute(s).`,
      );
    }

    // Verify password
    const passwordMatch = await bcrypt.compare(
      dto.password,
      platformUser.passwordHash,
    );

    if (!passwordMatch) {
      const newAttempts = platformUser.failedAttempts + 1;
      let lockoutDate: Date | null = null;

      if (newAttempts >= MAX_FAILED_ATTEMPTS) {
        lockoutDate = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
      }

      await this.prisma.platformUser.update({
        where: { id: platformUser.id },
        data: {
          failedAttempts: newAttempts,
          lockedUntil: lockoutDate,
        },
      });

      await this.auditService.logAudit({
        actor: {
          id: platformUser.id,
          name: platformUser.name,
          email: platformUser.email,
          role: platformUser.role,
        },
        action: 'auth.login.failed_bad_password',
        ip,
        after: { attempts: newAttempts, locked: !!lockoutDate },
      });

      if (lockoutDate) {
        throw new UnauthorizedException(
          `Account temporarily locked due to ${MAX_FAILED_ATTEMPTS} consecutive failed attempts. Try again in ${LOCKOUT_MINUTES} minutes.`,
        );
      }

      const remainingAttempts = MAX_FAILED_ATTEMPTS - newAttempts;
      throw new UnauthorizedException(
        `Invalid platform credentials. ${remainingAttempts} attempt(s) remaining before temporary lockout.`,
      );
    }

    // Login successful — reset failure counters
    await this.prisma.platformUser.update({
      where: { id: platformUser.id },
      data: {
        failedAttempts: 0,
        lockedUntil: null,
      },
    });

    const role = (
      platformUser.role === 'owner' ? 'platform_owner' : platformUser.role
    ) as PlatformRole;

    // Check if 2FA is enabled
    if (platformUser.twoFactorEnabled) {
      const tempToken = await this.jwtService.signAsync(
        {
          sub: platformUser.id,
          email: platformUser.email,
          type: '2fa_pending',
        },
        {
          secret: this.getJwtSecret(),
          expiresIn: '5m',
        },
      );

      return {
        requires2FA: true,
        tempToken,
        user: {
          id: platformUser.id,
          email: platformUser.email,
          name: platformUser.name,
          role,
        },
        token: '',
      } as any;
    }

    const payload: SuperAdminJwtPayload = {
      sub: platformUser.id,
      email: platformUser.email,
      name: platformUser.name,
      role,
      type: 'superadmin',
    };

    const token = await this.jwtService.signAsync(payload, {
      secret: this.getJwtSecret(),
      expiresIn: '7d',
    });

    const isProduction =
      this.configService.get<string>('NODE_ENV') === 'production';
    res.cookie(
      SUPERADMIN_AUTH_COOKIE,
      token,
      superAdminCookieOptions(isProduction),
    );

    await this.prisma.platformUser.update({
      where: { id: platformUser.id },
      data: {
        lastLoginAt: new Date(),
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: platformUser.id,
        name: platformUser.name,
        email: platformUser.email,
        role,
      },
      action: 'auth.login.success',
      ip,
    });

    return {
      user: {
        id: platformUser.id,
        email: platformUser.email,
        name: platformUser.name,
        role,
      },
      token,
    };
  }

  async verify2FALogin(
    tempToken: string,
    code: string,
    res: Response,
    ip: string = '127.0.0.1',
  ) {
    let decoded: any;
    try {
      decoded = await this.jwtService.verifyAsync(tempToken, {
        secret: this.getJwtSecret(),
      });
    } catch {
      throw new UnauthorizedException(
        '2FA verification session has expired. Please sign in again.',
      );
    }

    if (decoded.type !== '2fa_pending' || !decoded.sub) {
      throw new UnauthorizedException('Invalid 2FA session token.');
    }

    const user = await this.prisma.platformUser.findUnique({
      where: { id: decoded.sub },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException(
        'Platform account not found or deactivated.',
      );
    }

    let codeValid = false;
    const cleanCode = code.trim().toUpperCase();

    if (
      user.twoFactorSecret &&
      this.totpService.verifyCode(user.twoFactorSecret, cleanCode)
    ) {
      codeValid = true;
    } else if (
      user.twoFactorBackupCodes &&
      user.twoFactorBackupCodes.includes(cleanCode)
    ) {
      codeValid = true;
      // Consume backup code
      await this.prisma.platformUser.update({
        where: { id: user.id },
        data: {
          twoFactorBackupCodes: user.twoFactorBackupCodes.filter(
            (c) => c !== cleanCode,
          ),
        },
      });
    }

    if (!codeValid) {
      throw new UnauthorizedException(
        'Invalid two-factor authentication code or backup code.',
      );
    }

    const role = (
      user.role === 'owner' ? 'platform_owner' : user.role
    ) as PlatformRole;

    const payload: SuperAdminJwtPayload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role,
      type: 'superadmin',
    };

    const token = await this.jwtService.signAsync(payload, {
      secret: this.getJwtSecret(),
      expiresIn: '7d',
    });

    const isProduction =
      this.configService.get<string>('NODE_ENV') === 'production';
    res.cookie(
      SUPERADMIN_AUTH_COOKIE,
      token,
      superAdminCookieOptions(isProduction),
    );

    await this.prisma.platformUser.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.auditService.logAudit({
      actor: {
        id: user.id,
        name: user.name,
        email: user.email,
        role,
      },
      action: 'auth.login.2fa_success',
      ip,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role,
      },
      token,
    };
  }

  async logout(
    res: Response,
    user?: SuperAdminJwtPayload,
    ip: string = '127.0.0.1',
  ): Promise<{ success: boolean }> {
    const isProduction =
      this.configService.get<string>('NODE_ENV') === 'production';
    res.clearCookie(SUPERADMIN_AUTH_COOKIE, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      path: '/',
    });

    if (user) {
      await this.auditService.logAudit({
        actor: {
          id: user.sub,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        action: 'auth.logout',
        ip,
      });
    }

    return { success: true };
  }

  async me(userId: string) {
    const user = await this.prisma.platformUser.findUnique({
      where: { id: userId },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Platform user not found or inactive.');
    }

    const role = (
      user.role === 'owner' ? 'platform_owner' : user.role
    ) as PlatformRole;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role,
      createdAt: user.createdAt,
    };
  }

  async forgotPassword(
    dto: SuperAdminForgotPasswordDto,
    ip: string = '127.0.0.1',
  ) {
    const cleanEmail = dto.email.trim().toLowerCase();
    const user = await this.prisma.platformUser.findUnique({
      where: { email: cleanEmail },
    });

    if (user && user.isActive) {
      const resetToken = randomBytes(32).toString('hex');
      const resetTokenExpires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await this.prisma.platformUser.update({
        where: { id: user.id },
        data: {
          resetToken,
          resetTokenExpires,
        },
      });

      await this.auditService.logAudit({
        actor: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        action: 'auth.password_reset.requested',
        ip,
      });

      // Mock email delivery logging
      this.logger.log(
        `[MOCK EMAIL DISPATCH] Platform Password Reset Requested for ${user.email}:\n` +
          `Reset Link: /superadmin/reset-password?token=${resetToken}\n` +
          `Expires at: ${resetTokenExpires.toISOString()}`,
      );
    }

    // Always return success to prevent user enumeration
    return {
      message:
        'If that email address is associated with a platform administrator account, a password reset link has been dispatched.',
    };
  }

  async resetPassword(
    dto: SuperAdminResetPasswordDto,
    ip: string = '127.0.0.1',
  ) {
    const user = await this.prisma.platformUser.findFirst({
      where: {
        resetToken: dto.token,
        resetTokenExpires: { gt: new Date() },
      },
    });

    if (!user) {
      throw new BadRequestException(
        'Password reset token is invalid or has expired.',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    await this.prisma.platformUser.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetToken: null,
        resetTokenExpires: null,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      action: 'auth.password_reset.completed',
      ip,
    });

    return {
      message:
        'Your platform administrator password has been updated. You can now log in.',
    };
  }

  async seedInitialOwner(
    email: string,
    password: string,
    name: string = 'Platform Owner',
    role: PlatformRole = 'platform_owner',
  ) {
    const cleanEmail = email.trim().toLowerCase();
    const existing = await this.prisma.platformUser.findUnique({
      where: { email: cleanEmail },
    });

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    if (!existing) {
      const user = await this.prisma.platformUser.create({
        data: {
          id: `pu-${randomUUID().slice(0, 8)}`,
          email: cleanEmail,
          passwordHash,
          name,
          role,
          isActive: true,
        },
      });
      this.logger.log(`Seeded platform user: ${cleanEmail} (${role})`);
      return { user, created: true };
    } else {
      const user = await this.prisma.platformUser.update({
        where: { email: cleanEmail },
        data: {
          passwordHash,
          name,
          role,
          isActive: true,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      this.logger.log(`Updated platform user: ${cleanEmail} (${role})`);
      return { user, created: false };
    }
  }
}
