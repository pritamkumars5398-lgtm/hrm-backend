import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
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

@Controller('my/notifications')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MyNotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /**
   * Employee notification feed with tab filtering (all, announcements, holidays, attendance, unread)
   * and pagination.
   */
  @Get()
  async getMyNotifications(
    @CurrentMembership() m: Membership | undefined,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
    @Query('tab') tab?: string,
  ) {
    const membership = requireMembership(m);
    const page = pageStr ? parseInt(pageStr, 10) : 1;
    const limit = limitStr ? parseInt(limitStr, 10) : 30;

    return this.notificationsService.listMyNotifications(
      membership.userId,
      membership.organizationId,
      {
        page,
        limit,
        tab,
      },
    );
  }

  /**
   * Badge counter for in-app bell.
   */
  @Get('unread-count')
  async getUnreadCount(@CurrentMembership() m: Membership | undefined) {
    const membership = requireMembership(m);
    const count = await this.notificationsService.getMyUnreadCount(
      membership.userId,
      membership.organizationId,
    );
    return { unreadCount: count };
  }

  /**
   * Mark individual notification as read.
   */
  @Patch(':id/read')
  @HttpCode(200)
  async markRead(
    @CurrentMembership() m: Membership | undefined,
    @CurrentUser() payload: JwtPayload,
    @Param('id') id: string,
  ) {
    const membership = requireMembership(m);
    await this.notificationsService.markRecipientRead(
      id,
      payload.sub,
      membership.organizationId,
    );
    return { ok: true };
  }

  /**
   * Mark all notifications as read.
   */
  @Post('read-all')
  @HttpCode(200)
  async markAllRead(@CurrentMembership() m: Membership | undefined) {
    const membership = requireMembership(m);
    await this.notificationsService.markAllRecipientsRead(
      membership.userId,
      membership.organizationId,
    );
    return { ok: true };
  }

  /**
   * Employee acknowledges an urgent alert or policy update.
   */
  @Post(':id/acknowledge')
  @HttpCode(200)
  async acknowledge(
    @CurrentMembership() m: Membership | undefined,
    @CurrentUser() payload: JwtPayload,
    @Param('id') id: string,
  ) {
    const membership = requireMembership(m);
    await this.notificationsService.acknowledgeNotification(
      id,
      payload.sub,
      membership.organizationId,
    );
    return { ok: true, acknowledged: true };
  }
}
