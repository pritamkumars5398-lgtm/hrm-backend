import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { sendPushToTokens } from '../common/firebase-admin';
import { writeAuditLog } from '../common/audit-log';
import { NotificationsGateway } from './notifications.gateway';
import {
  toPublicNotification,
  type PublicNotification,
  type AdminBroadcastNotification,
} from './notification.entity';
import type { CreateNotificationDto } from './dto/create-notification.dto';
import type { UpdateNotificationDto } from './dto/update-notification.dto';
import type { UpdateNotificationSettingsDto } from './dto/notification-settings.dto';

type CreateParams = {
  userId: string;
  organizationId: string;
  title: string;
  body: string;
  kind?: string;
  link?: string;
  type?: string;
  priority?: string;
  icon?: string;
  employeeId?: string;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly gateway: NotificationsGateway,
  ) {}

  /**
   * Legacy & direct notification creator (kept for backward compatibility).
   */
  async create(params: CreateParams): Promise<void> {
    const notifId = `ntf-${randomUUID().slice(0, 8)}`;
    const created = await this.prisma.notification.create({
      data: {
        id: notifId,
        organizationId: params.organizationId,
        companyId: params.organizationId,
        userId: params.userId,
        title: params.title,
        body: params.body,
        kind: params.kind ?? 'ANNOUNCEMENT',
        type: params.type ?? 'SYSTEM',
        priority: params.priority ?? 'NORMAL',
        icon: params.icon ?? null,
        link: params.link ?? null,
        source: 'system',
        status: 'SENT',
      },
    });

    let empId = params.employeeId;
    if (!empId) {
      const emp = await this.prisma.employee.findFirst({
        where: {
          userId: params.userId,
          organizationId: params.organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });
      empId = emp?.id;
    }

    if (empId) {
      await this.prisma.notificationRecipient.create({
        data: {
          id: `rcp-${randomUUID().slice(0, 8)}`,
          notificationId: notifId,
          employeeId: empId,
          userId: params.userId,
          pushStatus: 'PENDING',
        },
      });
    }

    this.gateway.emitToUser(params.userId, toPublicNotification(created));

    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
      select: { fcmTokens: true },
    });

    if (user?.fcmTokens && user.fcmTokens.length > 0) {
      const pushResult = await sendPushToTokens(
        this.configService,
        user.fcmTokens,
        { title: params.title, body: params.body },
        {
          notificationId: notifId,
          type: params.type ?? 'SYSTEM',
          link: params.link ?? '',
        },
      );

      if (pushResult.deadTokens.length > 0) {
        await this.pruneDeadTokens(pushResult.deadTokens);
      }

      if (empId) {
        await this.prisma.notificationRecipient.updateMany({
          where: { notificationId: notifId, employeeId: empId },
          data: {
            pushStatus: pushResult.successCount > 0 ? 'DELIVERED' : 'FAILED',
            deliveredAt: pushResult.successCount > 0 ? new Date() : null,
          },
        });
      }
    }
  }

  async createForMany(
    userIds: string[],
    params: Omit<CreateParams, 'userId'>,
  ): Promise<void> {
    await Promise.all(
      userIds.map((userId) => this.create({ ...params, userId })),
    );
  }

  /**
   * Push-only, no DB row — used when an organization is being removed.
   */
  async pushOnly(
    userIds: string[],
    notification: { title: string; body: string },
  ): Promise<void> {
    if (userIds.length === 0) return;
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { fcmTokens: true },
    });
    const tokens = users.flatMap((u) => u.fcmTokens);
    await sendPushToTokens(this.configService, tokens, notification);
  }

  /**
   * System notification hook for attendance, leave, payroll, etc.
   * Safe, non-blocking, tenant-isolated.
   */
  async createSystemNotification(params: {
    organizationId: string;
    employeeId?: string;
    userId: string;
    title: string;
    body: string;
    type?: string;
    priority?: string;
    icon?: string;
    link?: string;
  }): Promise<void> {
    try {
      await this.create({
        organizationId: params.organizationId,
        userId: params.userId,
        employeeId: params.employeeId,
        title: params.title,
        body: params.body,
        type: params.type ?? 'SYSTEM',
        kind: params.type ?? 'SYSTEM',
        priority: params.priority ?? 'NORMAL',
        icon: params.icon,
        link: params.link,
      });
    } catch (err) {
      this.logger.error('Failed to dispatch system notification', err);
    }
  }

  /**
   * Admin / HR broadcast creator:
   * 1. Save the notification in the database FIRST.
   * 2. Resolve audience filter and create recipient rows per employee.
   * 3. Fetch device tokens and send push in batches of 500 with retries and backoff.
   * 4. Deactivate invalid/expired tokens automatically and update recipient status.
   */
  async createBroadcast(
    organizationId: string,
    createdByUserId: string,
    dto: CreateNotificationDto,
  ): Promise<{
    id: string;
    totalRecipients: number;
    deliveredCount: number;
    status: string;
  }> {
    const notifId = `ntf-${randomUUID().slice(0, 8)}`;
    const isScheduled = Boolean(
      dto.scheduledAt && new Date(dto.scheduledAt) > new Date(),
    );
    const status = isScheduled ? 'scheduled' : 'sent';

    const notification = await this.prisma.notification.create({
      data: {
        id: notifId,
        organizationId,
        companyId: organizationId,
        title: dto.title.trim(),
        body: dto.body.trim(),
        type: dto.type ?? 'ANNOUNCEMENT',
        kind: dto.type ?? 'ANNOUNCEMENT',
        priority: dto.priority ?? 'NORMAL',
        icon: dto.icon ?? null,
        imageUrl: dto.imageUrl ?? null,
        attachmentUrl: dto.attachmentUrl ?? null,
        holidayFrom: dto.holidayFrom ?? null,
        holidayTo: dto.holidayTo ?? null,
        reopenDate: dto.reopenDate ?? null,
        requiresAck: Boolean(dto.requiresAck),
        pinned: Boolean(dto.pinned),
        audienceFilter: (dto.audienceFilter as any) ?? { all: true },
        status,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
        sentAt: isScheduled ? null : new Date(),
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        createdBy: createdByUserId,
        source: 'admin',
      },
    });

    // Resolve audience employees
    const employeeWhere: any = {
      organizationId,
      OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
    };

    if (dto.audienceFilter) {
      if (
        dto.audienceFilter.department &&
        dto.audienceFilter.department !== 'ALL'
      ) {
        employeeWhere.department = dto.audienceFilter.department;
      }
      if (
        dto.audienceFilter.location &&
        dto.audienceFilter.location !== 'ALL'
      ) {
        employeeWhere.workLocation = dto.audienceFilter.location;
      }
      if (
        Array.isArray(dto.audienceFilter.employeeIds) &&
        dto.audienceFilter.employeeIds.length > 0
      ) {
        employeeWhere.id = { in: dto.audienceFilter.employeeIds };
      }
    }

    const employees = await this.prisma.employee.findMany({
      where: employeeWhere,
      select: { id: true, userId: true },
    });

    if (employees.length === 0) {
      return {
        id: notification.id,
        totalRecipients: 0,
        deliveredCount: 0,
        status,
      };
    }

    // Step 1: Create recipient records in DB FIRST
    const recipientRecords = employees.map((emp) => ({
      id: `rcp-${randomUUID().slice(0, 8)}`,
      notificationId: notifId,
      employeeId: emp.id,
      userId: emp.userId,
      pushStatus: 'PENDING',
    }));

    await this.prisma.notificationRecipient.createMany({
      data: recipientRecords,
    });

    let deliveredCount = 0;

    // If not scheduled, dispatch push immediately
    if (!isScheduled) {
      const userIds = Array.from(
        new Set(employees.map((e) => e.userId).filter(Boolean)),
      );
      const users = await this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, fcmTokens: true },
      });

      const userTokenMap = new Map<string, string[]>();
      const allTokens: string[] = [];

      for (const u of users) {
        if (u.fcmTokens && u.fcmTokens.length > 0) {
          userTokenMap.set(u.id, u.fcmTokens);
          allTokens.push(...u.fcmTokens);
        }
      }

      if (allTokens.length > 0) {
        const pushResult = await sendPushToTokens(
          this.configService,
          allTokens,
          {
            title: dto.title,
            body: dto.body,
          },
          {
            notificationId: notifId,
            type: dto.type ?? 'ANNOUNCEMENT',
            priority: dto.priority ?? 'NORMAL',
            requiresAck: String(Boolean(dto.requiresAck)),
          },
        );

        deliveredCount = pushResult.successCount;

        // Automatically prune invalid / unregistered tokens from DB
        if (pushResult.deadTokens.length > 0) {
          await this.pruneDeadTokens(pushResult.deadTokens);
        }

        // Update recipient push status in database
        const usersWithTokens = new Set(userTokenMap.keys());
        const empWithTokenIds = employees
          .filter((e) => usersWithTokens.has(e.userId))
          .map((e) => e.id);
        const empWithoutTokenIds = employees
          .filter((e) => !usersWithTokens.has(e.userId))
          .map((e) => e.id);

        if (empWithTokenIds.length > 0) {
          await this.prisma.notificationRecipient.updateMany({
            where: {
              notificationId: notifId,
              employeeId: { in: empWithTokenIds },
            },
            data: {
              pushStatus: pushResult.successCount > 0 ? 'DELIVERED' : 'FAILED',
              deliveredAt: pushResult.successCount > 0 ? new Date() : null,
            },
          });
        }

        if (empWithoutTokenIds.length > 0) {
          await this.prisma.notificationRecipient.updateMany({
            where: {
              notificationId: notifId,
              employeeId: { in: empWithoutTokenIds },
            },
            data: { pushStatus: 'NO_TOKEN' },
          });
        }
      } else {
        await this.prisma.notificationRecipient.updateMany({
          where: { notificationId: notifId },
          data: { pushStatus: 'NO_TOKEN' },
        });
      }

      // Realtime websocket emit to active users
      for (const uid of userIds) {
        this.gateway.emitToUser(uid, toPublicNotification(notification));
      }
    }

    await writeAuditLog(this.prisma, {
      organizationId,
      userId: createdByUserId,
      action: 'CREATE',
      resource: 'Notification',
      resourceId: notifId,
      result: 'ALLOW',
      details: {
        title: dto.title,
        type: dto.type,
        recipients: employees.length,
        isScheduled,
      },
    });

    return {
      id: notification.id,
      totalRecipients: employees.length,
      deliveredCount,
      status,
    };
  }

  /**
   * Admin list of broadcasts with delivery & read & ack metrics.
   */
  async listBroadcasts(
    organizationId: string,
    options?: {
      limit?: number;
      offset?: number;
      type?: string;
      priority?: string;
    },
  ): Promise<{ broadcasts: AdminBroadcastNotification[]; total: number }> {
    const where: any = {
      organizationId,
      source: 'admin',
    };

    if (options?.type && options.type !== 'ALL') {
      where.type = options.type;
    }
    if (options?.priority && options.priority !== 'ALL') {
      where.priority = options.priority;
    }

    const limit = options?.limit ?? 50;
    const offset = options?.offset ?? 0;

    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
        take: limit,
        skip: offset,
      }),
      this.prisma.notification.count({ where }),
    ]);

    const notifIds = rows.map((r) => r.id);
    const recipients =
      notifIds.length > 0
        ? await this.prisma.notificationRecipient.findMany({
            where: { notificationId: { in: notifIds } },
            select: {
              notificationId: true,
              pushStatus: true,
              readAt: true,
              acknowledgedAt: true,
            },
          })
        : [];

    const statsMap = new Map<
      string,
      { total: number; delivered: number; read: number; ack: number }
    >();
    for (const r of recipients) {
      let s = statsMap.get(r.notificationId);
      if (!s) {
        s = { total: 0, delivered: 0, read: 0, ack: 0 };
        statsMap.set(r.notificationId, s);
      }
      s.total++;
      if (r.pushStatus === 'DELIVERED') s.delivered++;
      if (r.readAt) s.read++;
      if (r.acknowledgedAt) s.ack++;
    }

    const broadcasts: AdminBroadcastNotification[] = rows.map((n) => {
      const s = statsMap.get(n.id) ?? {
        total: 0,
        delivered: 0,
        read: 0,
        ack: 0,
      };
      return {
        id: n.id,
        title: n.title,
        body: n.body,
        type: n.type ?? 'ANNOUNCEMENT',
        priority: n.priority ?? 'NORMAL',
        icon: n.icon,
        imageUrl: n.imageUrl,
        attachmentUrl: n.attachmentUrl,
        holidayFrom: n.holidayFrom,
        holidayTo: n.holidayTo,
        reopenDate: n.reopenDate,
        requiresAck: Boolean(n.requiresAck),
        pinned: Boolean(n.pinned),
        audienceFilter: n.audienceFilter,
        status: n.status ?? 'sent',
        scheduledAt: n.scheduledAt ? n.scheduledAt.toISOString() : null,
        sentAt: n.sentAt ? n.sentAt.toISOString() : null,
        createdBy: n.createdBy,
        source: n.source ?? 'admin',
        createdAt: n.createdAt.toISOString(),
        totalRecipients: s.total,
        deliveredCount: s.delivered,
        readCount: s.read,
        acknowledgedCount: s.ack,
      };
    });

    return { broadcasts, total };
  }

  async getBroadcastById(id: string, organizationId: string): Promise<any> {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!notification || notification.organizationId !== organizationId) {
      throw new NotFoundException('Notification not found');
    }

    const recipients = await this.prisma.notificationRecipient.findMany({
      where: { notificationId: id },
      take: 200,
    });

    return {
      notification,
      recipients,
    };
  }

  async updateBroadcast(
    id: string,
    organizationId: string,
    dto: UpdateNotificationDto,
  ): Promise<any> {
    const existing = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!existing || existing.organizationId !== organizationId) {
      throw new NotFoundException('Notification not found');
    }

    const data: any = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.body !== undefined) data.body = dto.body.trim();
    if (dto.pinned !== undefined) data.pinned = Boolean(dto.pinned);
    if (dto.status !== undefined) data.status = dto.status;

    return this.prisma.notification.update({
      where: { id },
      data,
    });
  }

  async deleteBroadcast(id: string, organizationId: string): Promise<void> {
    const existing = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!existing || existing.organizationId !== organizationId) {
      throw new NotFoundException('Notification not found');
    }

    await Promise.all([
      this.prisma.notificationRecipient.deleteMany({
        where: { notificationId: id },
      }),
      this.prisma.notification.delete({ where: { id } }),
    ]);
  }

  /**
   * Resends push notification to recipients who haven't read or acknowledged yet.
   */
  async resendBroadcast(
    id: string,
    organizationId: string,
  ): Promise<{ resentCount: number }> {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!notification || notification.organizationId !== organizationId) {
      throw new NotFoundException('Notification not found');
    }

    const pendingRecipients = await this.prisma.notificationRecipient.findMany({
      where: {
        notificationId: id,
        readAt: null,
      },
      select: { id: true, userId: true },
    });

    if (pendingRecipients.length === 0) {
      return { resentCount: 0 };
    }

    const userIds = Array.from(
      new Set(
        pendingRecipients.map((r) => r.userId).filter(Boolean) as string[],
      ),
    );
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { fcmTokens: true },
    });

    const tokens = users.flatMap((u) => u.fcmTokens).filter(Boolean);
    if (tokens.length === 0) {
      return { resentCount: 0 };
    }

    const pushResult = await sendPushToTokens(
      this.configService,
      tokens,
      {
        title: `Reminder: ${notification.title}`,
        body: notification.body,
      },
      {
        notificationId: id,
        type: notification.type ?? 'ANNOUNCEMENT',
      },
    );

    if (pushResult.deadTokens.length > 0) {
      await this.pruneDeadTokens(pushResult.deadTokens);
    }

    return { resentCount: pushResult.successCount };
  }

  /**
   * Admin test push to caller's registered device.
   */
  async sendTestPush(
    userId: string,
    organizationId: string,
  ): Promise<{ sent: boolean; tokenCount: number }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { fcmTokens: true },
    });

    if (!user || !user.fcmTokens || user.fcmTokens.length === 0) {
      return { sent: false, tokenCount: 0 };
    }

    const pushResult = await sendPushToTokens(
      this.configService,
      user.fcmTokens,
      {
        title: '🔔 Keystone Test Push Notification',
        body: 'Firebase Cloud Messaging push is connected and operational!',
      },
      {
        test: 'true',
        timestamp: new Date().toISOString(),
      },
    );

    if (pushResult.deadTokens.length > 0) {
      await this.pruneDeadTokens(pushResult.deadTokens);
    }

    return {
      sent: pushResult.successCount > 0,
      tokenCount: user.fcmTokens.length,
    };
  }

  /**
   * Calculate audience count preview given targeting criteria.
   */
  async calculateAudienceCount(
    organizationId: string,
    filter?: {
      department?: string;
      location?: string;
      employeeIds?: string[];
      all?: boolean;
    },
  ): Promise<{ count: number }> {
    const where: any = {
      organizationId,
      OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
    };

    if (filter) {
      if (filter.department && filter.department !== 'ALL') {
        where.department = filter.department;
      }
      if (filter.location && filter.location !== 'ALL') {
        where.workLocation = filter.location;
      }
      if (Array.isArray(filter.employeeIds) && filter.employeeIds.length > 0) {
        where.id = { in: filter.employeeIds };
      }
    }

    const count = await this.prisma.employee.count({ where });
    return { count };
  }

  /**
   * Company automatic notification settings.
   */
  async getSettings(organizationId: string): Promise<any> {
    const existing = await this.prisma.notificationSetting.findUnique({
      where: { organizationId },
    });

    if (existing) return existing;

    // Create defaults
    return this.prisma.notificationSetting.create({
      data: {
        id: `nst-${randomUUID().slice(0, 8)}`,
        organizationId,
        clockInSuccess: true,
        clockOutSuccess: true,
        missedClockInReminder: true,
        forgotClockOutReminder: true,
        lateArrivalAlert: true,
        leaveAppliedAlert: true,
        leaveStatusAlert: true,
        payslipGeneratedAlert: true,
        timesheetReminder: true,
        birthdayAnniversaryAlert: true,
      },
    });
  }

  async updateSettings(
    organizationId: string,
    dto: UpdateNotificationSettingsDto,
  ): Promise<any> {
    return this.prisma.notificationSetting.upsert({
      where: { organizationId },
      create: {
        id: `nst-${randomUUID().slice(0, 8)}`,
        organizationId,
        clockInSuccess: dto.clockInSuccess ?? true,
        clockOutSuccess: dto.clockOutSuccess ?? true,
        missedClockInReminder: dto.missedClockInReminder ?? true,
        forgotClockOutReminder: dto.forgotClockOutReminder ?? true,
        lateArrivalAlert: dto.lateArrivalAlert ?? true,
        leaveAppliedAlert: dto.leaveAppliedAlert ?? true,
        leaveStatusAlert: dto.leaveStatusAlert ?? true,
        payslipGeneratedAlert: dto.payslipGeneratedAlert ?? true,
        timesheetReminder: dto.timesheetReminder ?? true,
        birthdayAnniversaryAlert: dto.birthdayAnniversaryAlert ?? true,
        templates: dto.templates ?? {},
      },
      update: {
        ...dto,
      },
    });
  }

  // ══════════ EMPLOYEE IN-APP NOTIFICATION CENTER ══════════

  /**
   * Returns enriched notifications for the logged-in employee:
   * Joins Notification & NotificationRecipient, supports category tabs and pagination.
   */
  async listMyNotifications(
    userId: string,
    organizationId: string,
    options?: { page?: number; limit?: number; tab?: string },
  ): Promise<{
    notifications: PublicNotification[];
    total: number;
    unreadCount: number;
  }> {
    const employee = await this.prisma.employee.findFirst({
      where: {
        userId,
        organizationId,
        OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
      },
      select: { id: true },
    });

    // Match recipients by employeeId or userId (for backward compatibility)
    const recipientWhere: any = {
      OR: [...(employee ? [{ employeeId: employee.id }] : []), { userId }],
    };

    if (options?.tab === 'unread') {
      recipientWhere.readAt = null;
    }

    const limit = options?.limit ?? 40;
    const page = options?.page ?? 1;
    const skip = (page - 1) * limit;

    const [recipientRows, unreadCount] = await Promise.all([
      this.prisma.notificationRecipient.findMany({
        where: recipientWhere,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip,
      }),
      this.prisma.notificationRecipient.count({
        where: {
          ...recipientWhere,
          readAt: null,
        },
      }),
    ]);

    const notifIds = recipientRows.map((r) => r.notificationId);

    // Also include any legacy direct user notifications
    const [directNotifications, broadcastNotifications] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          userId,
          organizationId,
          ...(options?.tab === 'unread' ? { read: false } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
      notifIds.length > 0
        ? this.prisma.notification.findMany({
            where: { id: { in: notifIds } },
          })
        : [],
    ]);

    const notifMap = new Map<string, any>();
    for (const n of broadcastNotifications) {
      notifMap.set(n.id, n);
    }

    const items: PublicNotification[] = [];

    // Map recipient rows
    for (const r of recipientRows) {
      const n = notifMap.get(r.notificationId);
      if (n) {
        items.push(toPublicNotification(n, r));
      }
    }

    // Add legacy direct notifications if not already included
    for (const d of directNotifications) {
      if (!items.some((i) => i.id === d.id)) {
        items.push(toPublicNotification(d, null));
      }
    }

    // Apply category tab filtering in-memory
    let filtered = items;
    if (options?.tab === 'announcements') {
      filtered = items.filter(
        (i) =>
          i.type === 'ANNOUNCEMENT' ||
          i.type === 'POLICY' ||
          i.type === 'URGENT',
      );
    } else if (options?.tab === 'holidays') {
      filtered = items.filter((i) => i.type === 'HOLIDAY');
    } else if (options?.tab === 'attendance' || options?.tab === 'payroll') {
      filtered = items.filter(
        (i) =>
          i.type === 'SYSTEM' ||
          i.kind === 'attendance' ||
          i.kind === 'payroll' ||
          i.kind === 'leave',
      );
    }

    // Sort: pinned first, then newest
    filtered.sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return {
      notifications: filtered,
      total: filtered.length,
      unreadCount,
    };
  }

  async getMyUnreadCount(
    userId: string,
    organizationId: string,
  ): Promise<number> {
    const employee = await this.prisma.employee.findFirst({
      where: {
        userId,
        organizationId,
        OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
      },
      select: { id: true },
    });

    const count = await this.prisma.notificationRecipient.count({
      where: {
        OR: [...(employee ? [{ employeeId: employee.id }] : []), { userId }],
        readAt: null,
      },
    });

    const legacyCount = await this.prisma.notification.count({
      where: { userId, organizationId, read: false },
    });

    return Math.max(count, legacyCount);
  }

  async markRecipientRead(
    notificationId: string,
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const employee = await this.prisma.employee.findFirst({
      where: {
        userId,
        organizationId,
        OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
      },
      select: { id: true },
    });

    await Promise.all([
      this.prisma.notificationRecipient.updateMany({
        where: {
          notificationId,
          OR: [...(employee ? [{ employeeId: employee.id }] : []), { userId }],
          readAt: null,
        },
        data: { readAt: new Date() },
      }),
      this.prisma.notification.updateMany({
        where: { id: notificationId, userId },
        data: { read: true },
      }),
    ]);
  }

  async markAllRecipientsRead(
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const employee = await this.prisma.employee.findFirst({
      where: {
        userId,
        organizationId,
        OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
      },
      select: { id: true },
    });

    await Promise.all([
      this.prisma.notificationRecipient.updateMany({
        where: {
          OR: [...(employee ? [{ employeeId: employee.id }] : []), { userId }],
          readAt: null,
        },
        data: { readAt: new Date() },
      }),
      this.prisma.notification.updateMany({
        where: { userId, organizationId, read: false },
        data: { read: true },
      }),
    ]);
  }

  async acknowledgeNotification(
    notificationId: string,
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const employee = await this.prisma.employee.findFirst({
      where: {
        userId,
        organizationId,
        OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
      },
      select: { id: true },
    });

    await this.prisma.notificationRecipient.updateMany({
      where: {
        notificationId,
        OR: [...(employee ? [{ employeeId: employee.id }] : []), { userId }],
      },
      data: {
        acknowledgedAt: new Date(),
        readAt: new Date(), // Acknowledging implies read
      },
    });
  }

  /**
   * Removes dead/unregistered FCM tokens from User documents in MongoDB.
   */
  private async pruneDeadTokens(deadTokens: string[]): Promise<void> {
    if (deadTokens.length === 0) return;
    try {
      for (const token of deadTokens) {
        const users = await this.prisma.user.findMany({
          where: { fcmTokens: { has: token } },
          select: { id: true, fcmTokens: true },
        });

        for (const u of users) {
          await this.prisma.user.update({
            where: { id: u.id },
            data: {
              fcmTokens: u.fcmTokens.filter((t) => t !== token),
            },
          });
        }
      }
      this.logger.log(
        `Pruned ${deadTokens.length} dead FCM token(s) from database.`,
      );
    } catch (err) {
      this.logger.error('Failed to prune dead tokens', err);
    }
  }

  /**
   * Preserved for backward compatibility with existing controller calls.
   */
  async list(
    userId: string,
    organizationId: string,
  ): Promise<{ notifications: PublicNotification[]; unreadCount: number }> {
    return this.listMyNotifications(userId, organizationId);
  }

  async markRead(id: string, userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { read: true },
    });
    await this.prisma.notificationRecipient.updateMany({
      where: { notificationId: id, userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(userId: string, organizationId: string): Promise<void> {
    await this.markAllRecipientsRead(userId, organizationId);
  }

  async registerToken(userId: string, token: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { fcmTokens: true },
    });
    if (!user || user.fcmTokens.includes(token)) return;

    await this.prisma.user.update({
      where: { id: userId },
      data: { fcmTokens: { push: token } },
    });
  }
}
