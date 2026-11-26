import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { RegisterTokenDto } from './dto/register-token.dto';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { UpdateNotificationDto } from './dto/update-notification.dto';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { PermissionsGuard } from '../common/permissions.guard';
import { CurrentMembership } from '../common/current-membership.decorator';
import { CurrentUser } from '../common/current-user.decorator';
import type { JwtPayload } from '../common/jwt-payload';
import type { Membership } from '../users/user.entity';

function requireMembership(membership: Membership | undefined): Membership {
  if (!membership) {
    throw new BadRequestException('X-Workspace-Id header is required.');
  }
  return membership;
}

function requireAdminOrHr(membership: Membership | undefined): Membership {
  const m = requireMembership(membership);
  const perms = m.permissions || [];
  const allowed =
    perms.includes('*') ||
    perms.includes('employees.*') ||
    perms.includes('employees.manage') ||
    perms.includes('announcements.*') ||
    perms.includes('announcements.manage') ||
    perms.includes('notifications.*') ||
    perms.includes('notifications.manage') ||
    perms.includes('team.invite') ||
    perms.some(
      (p) =>
        p.startsWith('organization.') ||
        p.startsWith('company.') ||
        p.startsWith('employees.'),
    );
  if (!allowed) {
    throw new ForbiddenException(
      'Admin or HR permissions required to manage broadcasts.',
    );
  }
  return m;
}

@Controller('notifications')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  // ══════════ ADMIN / BROADCAST ENDPOINTS ══════════

  /**
   * Admin/HR sends a broadcast notification / holiday / alert to employees.
   */
  @Post()
  @HttpCode(201)
  async create(
    @CurrentMembership() m: Membership | undefined,
    @CurrentUser() payload: JwtPayload,
    @Body() dto: CreateNotificationDto,
  ) {
    const membership = requireAdminOrHr(m);
    return this.notificationsService.createBroadcast(
      membership.organizationId,
      payload.sub,
      dto,
    );
  }

  /**
   * Audience count live preview for targeted broadcasting.
   */
  @Get('audience-count')
  async audienceCount(
    @CurrentMembership() m: Membership | undefined,
    @Query('department') department?: string,
    @Query('location') location?: string,
    @Query('employeeIds') employeeIdsStr?: string,
  ) {
    const membership = requireAdminOrHr(m);
    const employeeIds = employeeIdsStr
      ? employeeIdsStr.split(',').filter(Boolean)
      : undefined;
    return this.notificationsService.calculateAudienceCount(
      membership.organizationId,
      {
        department,
        location,
        employeeIds,
      },
    );
  }

  /**
   * Send a test push notification to caller's registered device.
   */
  @Post('test')
  @HttpCode(200)
  async sendTestPush(
    @CurrentMembership() m: Membership | undefined,
    @CurrentUser() payload: JwtPayload,
  ) {
    const membership = requireMembership(m);
    return this.notificationsService.sendTestPush(
      payload.sub,
      membership.organizationId,
    );
  }

  /**
   * Resend push notification to recipients who haven't read/acknowledged yet.
   */
  @Post(':id/resend')
  @HttpCode(200)
  async resend(
    @CurrentMembership() m: Membership | undefined,
    @Param('id') id: string,
  ) {
    const membership = requireAdminOrHr(m);
    return this.notificationsService.resendBroadcast(
      id,
      membership.organizationId,
    );
  }

  /**
   * List notifications:
   * If scope=admin or caller passes admin filters, returns Admin broadcast list with delivery metrics.
   * Defaults to personal notifications list for backward compatibility with existing topbar bell.
   */
  @Get()
  async list(
    @CurrentMembership() m: Membership | undefined,
    @Query('scope') scope?: string,
    @Query('type') type?: string,
    @Query('priority') priority?: string,
    @Query('limit') limitStr?: string,
    @Query('offset') offsetStr?: string,
  ) {
    const membership = requireMembership(m);
    const limit = limitStr ? parseInt(limitStr, 10) : 50;
    const offset = offsetStr ? parseInt(offsetStr, 10) : 0;

    if (scope === 'admin' || scope === 'broadcasts') {
      requireAdminOrHr(m);
      return this.notificationsService.listBroadcasts(
        membership.organizationId,
        {
          type,
          priority,
          limit,
          offset,
        },
      );
    }

    // Default: personal notification center
    return this.notificationsService.listMyNotifications(
      membership.userId,
      membership.organizationId,
      {
        limit,
      },
    );
  }

  /**
   * Fetch single notification broadcast details.
   */
  @Get(':id')
  async getById(
    @CurrentMembership() m: Membership | undefined,
    @Param('id') id: string,
  ) {
    const membership = requireMembership(m);
    return this.notificationsService.getBroadcastById(
      id,
      membership.organizationId,
    );
  }

  /**
   * Update notification broadcast (pin, status, title, body).
   */
  @Patch(':id')
  async update(
    @CurrentMembership() m: Membership | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateNotificationDto,
  ) {
    const membership = requireAdminOrHr(m);
    return this.notificationsService.updateBroadcast(
      id,
      membership.organizationId,
      dto,
    );
  }

  /**
   * Delete broadcast notification.
   */
  @Delete(':id')
  async delete(
    @CurrentMembership() m: Membership | undefined,
    @Param('id') id: string,
  ) {
    const membership = requireAdminOrHr(m);
    await this.notificationsService.deleteBroadcast(
      id,
      membership.organizationId,
    );
    return { ok: true };
  }

  // ══════════ BACKWARD-COMPATIBLE PERSONAL ACTIONS ══════════

  @Post(':id/read')
  @HttpCode(200)
  async markRead(
    @CurrentMembership() m: Membership | undefined,
    @CurrentUser() payload: JwtPayload,
    @Param('id') id: string,
  ): Promise<{ ok: true }> {
    const membership = requireMembership(m);
    await this.notificationsService.markRecipientRead(
      id,
      payload.sub,
      membership.organizationId,
    );
    return { ok: true };
  }

  @Post('read-all')
  @HttpCode(200)
  async markAllRead(
    @CurrentMembership() m: Membership | undefined,
  ): Promise<{ ok: true }> {
    const membership = requireMembership(m);
    await this.notificationsService.markAllRecipientsRead(
      membership.userId,
      membership.organizationId,
    );
    return { ok: true };
  }

  @Post('register-token')
  @HttpCode(200)
  async registerToken(
    @CurrentUser() payload: JwtPayload,
    @Body() dto: RegisterTokenDto,
  ): Promise<{ ok: true }> {
    await this.notificationsService.registerToken(payload.sub, dto.token);
    return { ok: true };
  }
}
