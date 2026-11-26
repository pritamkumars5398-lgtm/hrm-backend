import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformAuditService } from '../services/platform-audit.service';
import { PlatformEmailProvider } from '../communication/providers/email.provider';
import { TotpService } from './services/totp.service';
import {
  InviteStaffDto,
  UpdateStaffDto,
  Verify2FADto,
} from './dto/superadmin-team.dto';

@Injectable()
export class SuperAdminTeamService {
  private readonly logger = new Logger(SuperAdminTeamService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
    private readonly emailService: PlatformEmailProvider,
    private readonly totpService: TotpService,
  ) {}

  async listStaff() {
    const staff = await this.prisma.platformUser.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        failedAttempts: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    return staff.map((s) => ({
      ...s,
      roleDisplay:
        s.role === 'platform_owner' || s.role === 'owner'
          ? 'Platform Owner'
          : s.role === 'support'
            ? 'Support Specialist'
            : 'Billing Manager',
    }));
  }

  async inviteStaff(dto: InviteStaffDto, actor: any, ip?: string) {
    const cleanEmail = dto.email.trim().toLowerCase();

    const existing = await this.prisma.platformUser.findUnique({
      where: { email: cleanEmail },
    });
    if (existing) {
      throw new BadRequestException(
        `A platform user with email "${cleanEmail}" already exists.`,
      );
    }

    const tempPassword = randomBytes(16).toString('hex');
    const passwordHash = await bcrypt.hash(tempPassword, 10);
    const inviteToken = randomBytes(32).toString('hex');
    const inviteTokenExpires = new Date(Date.now() + 48 * 3600 * 1000); // 48 hours

    const created = await this.prisma.platformUser.create({
      data: {
        id: `plat_usr_${randomUUID()}`,
        email: cleanEmail,
        passwordHash,
        name: dto.name.trim(),
        role: dto.role,
        isActive: true,
        inviteToken,
        inviteTokenExpires,
      },
    });

    // Send invitation email with set-password link
    const inviteLink = `/superadmin/reset-password?token=${inviteToken}`;
    await this.emailService.sendEmail({
      to: cleanEmail,
      subject: 'You have been invited to Keystone HRM Platform Team',
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
          <h2 style="color: #16403A;">Welcome to Keystone HRM Platform Team</h2>
          <p>Hi ${dto.name},</p>
          <p>You have been invited to the Keystone HRM platform owner administration team with the role of <strong>${dto.role}</strong>.</p>
          <p style="margin: 24px 0;">
            <a href="${inviteLink}" style="background: #52B183; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">
              Set Your Password & Access Console
            </a>
          </p>
          <p style="font-size: 13px; color: #6B7770;">This invitation link will expire in 48 hours.</p>
        </div>
      `,
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'team.invite',
      ip,
      after: { id: created.id, email: created.email, role: created.role },
    });

    return {
      success: true,
      user: {
        id: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
      },
      inviteLink,
    };
  }

  async updateStaff(id: string, dto: UpdateStaffDto, actor: any, ip?: string) {
    const user = await this.prisma.platformUser.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException(`Platform staff user ${id} not found.`);
    }

    const isTargetOwner =
      user.role === 'platform_owner' || user.role === 'owner';

    // Protect the last remaining owner
    if (
      isTargetOwner &&
      ((dto.role && dto.role !== 'platform_owner') || dto.isActive === false)
    ) {
      const activeOwnersCount = await this.prisma.platformUser.count({
        where: {
          role: { in: ['platform_owner', 'owner'] },
          isActive: true,
        },
      });

      if (activeOwnersCount <= 1) {
        throw new BadRequestException(
          'Action prohibited: The last remaining platform owner cannot be demoted or deactivated.',
        );
      }
    }

    const updated = await this.prisma.platformUser.update({
      where: { id },
      data: {
        name: dto.name ? dto.name.trim() : undefined,
        role: dto.role !== undefined ? dto.role : undefined,
        isActive: dto.isActive !== undefined ? dto.isActive : undefined,
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'team.update',
      ip,
      before: {
        id: user.id,
        name: user.name,
        role: user.role,
        isActive: user.isActive,
      },
      after: {
        id: updated.id,
        name: updated.name,
        role: updated.role,
        isActive: updated.isActive,
      },
    });

    return updated;
  }

  async removeStaff(id: string, actor: any, ip?: string) {
    if (id === actor?.id || id === actor?.sub) {
      throw new BadRequestException(
        'Action prohibited: You cannot remove your own platform account.',
      );
    }

    const user = await this.prisma.platformUser.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException(`Platform staff user ${id} not found.`);
    }

    if (user.role === 'platform_owner' || user.role === 'owner') {
      const activeOwnersCount = await this.prisma.platformUser.count({
        where: {
          role: { in: ['platform_owner', 'owner'] },
          isActive: true,
        },
      });

      if (activeOwnersCount <= 1) {
        throw new BadRequestException(
          'Action prohibited: The last remaining platform owner cannot be removed.',
        );
      }
    }

    await this.prisma.platformUser.delete({ where: { id } });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'team.remove',
      ip,
      before: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });

    return { success: true, message: `Staff user ${user.email} removed.` };
  }

  // ─────────────────────────────────────────────────────────────
  // 2FA TOTP SERVICES
  // ─────────────────────────────────────────────────────────────

  async setup2FA(userId: string) {
    const user = await this.prisma.platformUser.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    const secret = this.totpService.generateSecret();
    const backupCodes = this.totpService.generateBackupCodes();
    const otpAuthUri = this.totpService.generateOtpAuthUri(
      user.email,
      'Keystone HRM',
      secret,
    );

    // Save pending secret and codes
    await this.prisma.platformUser.update({
      where: { id: userId },
      data: {
        twoFactorSecret: secret,
        twoFactorBackupCodes: backupCodes,
      },
    });

    return {
      secret,
      otpAuthUri,
      backupCodes,
    };
  }

  async verifyAndEnable2FA(
    userId: string,
    dto: Verify2FADto,
    actor: any,
    ip?: string,
  ) {
    const user = await this.prisma.platformUser.findUnique({
      where: { id: userId },
    });
    if (!user || !user.twoFactorSecret) {
      throw new BadRequestException('2FA setup has not been initiated.');
    }

    const isValid = this.totpService.verifyCode(user.twoFactorSecret, dto.code);
    if (!isValid) {
      throw new BadRequestException(
        'Invalid authentication code. Please check your authenticator app and try again.',
      );
    }

    await this.prisma.platformUser.update({
      where: { id: userId },
      data: { twoFactorEnabled: true },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || user.name,
        email: actor?.email || user.email,
        role: actor?.role || user.role,
      },
      action: 'team.2fa.enable',
      ip,
    });

    return {
      success: true,
      message: 'Two-factor authentication successfully enabled.',
    };
  }

  async disable2FA(userId: string, dto: Verify2FADto, actor: any, ip?: string) {
    const user = await this.prisma.platformUser.findUnique({
      where: { id: userId },
    });
    if (!user || !user.twoFactorEnabled) {
      throw new BadRequestException('2FA is not enabled on this account.');
    }

    // Verify code or backup code before disabling
    let valid = false;
    if (
      user.twoFactorSecret &&
      this.totpService.verifyCode(user.twoFactorSecret, dto.code)
    ) {
      valid = true;
    } else if (
      user.twoFactorBackupCodes.includes(dto.code.trim().toUpperCase())
    ) {
      valid = true;
    }

    if (!valid) {
      throw new BadRequestException('Invalid security code or backup code.');
    }

    await this.prisma.platformUser.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: [],
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || user.name,
        email: actor?.email || user.email,
        role: actor?.role || user.role,
      },
      action: 'team.2fa.disable',
      ip,
    });

    return {
      success: true,
      message: 'Two-factor authentication has been disabled.',
    };
  }
}
