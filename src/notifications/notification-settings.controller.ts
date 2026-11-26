import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Put,
  UseGuards,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { UpdateNotificationSettingsDto } from './dto/notification-settings.dto';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { PermissionsGuard } from '../common/permissions.guard';
import { CurrentMembership } from '../common/current-membership.decorator';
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
      'Admin or HR permissions required to manage notification settings.',
    );
  }
  return m;
}

@Controller('notification-settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NotificationSettingsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  async getSettings(@CurrentMembership() m: Membership | undefined) {
    const membership = requireMembership(m);
    return this.notificationsService.getSettings(membership.organizationId);
  }

  @Put()
  @HttpCode(200)
  async updateSettings(
    @CurrentMembership() m: Membership | undefined,
    @Body() dto: UpdateNotificationSettingsDto,
  ) {
    const membership = requireAdminOrHr(m);
    return this.notificationsService.updateSettings(
      membership.organizationId,
      dto,
    );
  }
}
