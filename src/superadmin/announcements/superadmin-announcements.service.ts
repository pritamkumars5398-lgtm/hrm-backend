import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformAuditService } from '../services/platform-audit.service';
import { PlatformEmailProvider } from '../communication/providers/email.provider';
import {
  AnnouncementQueryDto,
  CreateAnnouncementDto,
  UpdateAnnouncementDto,
} from './dto/superadmin-announcements.dto';

@Injectable()
export class SuperAdminAnnouncementsService {
  private readonly logger = new Logger(SuperAdminAnnouncementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
    private readonly emailService: PlatformEmailProvider,
  ) {}

  /**
   * Evaluates date-driven state transitions (scheduled -> live, live -> ended).
   */
  async syncAnnouncementStatuses(): Promise<void> {
    const now = new Date();

    // 1. Scheduled announcements whose startDate <= now become live
    const scheduled = await this.prisma.platformAnnouncement.findMany({
      where: { status: 'scheduled' },
    });
    const toLive = scheduled.filter(
      (item) => !item.startDate || new Date(item.startDate) <= now,
    );

    for (const item of toLive) {
      await this.prisma.platformAnnouncement.update({
        where: { id: item.id },
        data: {
          status: 'live',
          publishedAt: now,
          isActive: true,
        },
      });
      this.logger.log(`[Announcement] Auto-promoted "${item.title}" to LIVE`);

      // If delivery includes email and not yet sent, dispatch
      if (
        (item.delivery === 'email' || item.delivery === 'both') &&
        !item.emailSent
      ) {
        await this.dispatchAnnouncementEmails(item.id);
      }
    }

    // 2. Live announcements whose endDate is set and <= now become ended
    const liveItems = await this.prisma.platformAnnouncement.findMany({
      where: { status: 'live' },
    });
    const toEnd = liveItems.filter(
      (item) => item.endDate && new Date(item.endDate) <= now,
    );

    for (const item of toEnd) {
      await this.prisma.platformAnnouncement.update({
        where: { id: item.id },
        data: {
          status: 'ended',
          isActive: false,
          expiresAt: now,
        },
      });
      this.logger.log(`[Announcement] Auto-ended "${item.title}"`);
    }
  }

  async listAnnouncements(query: AnnouncementQueryDto) {
    await this.syncAnnouncementStatuses();

    const where: any = {};
    if (query.status && query.status !== 'all') {
      where.status = query.status;
    }
    if (query.severity && query.severity !== 'all') {
      where.severity = query.severity;
    }
    if (query.audience && query.audience !== 'all') {
      where.audience = query.audience;
    }
    if (query.search?.trim()) {
      where.OR = [
        { title: { contains: query.search.trim(), mode: 'insensitive' } },
        { body: { contains: query.search.trim(), mode: 'insensitive' } },
      ];
    }

    const announcements = await this.prisma.platformAnnouncement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    const stats = {
      total: announcements.length,
      live: announcements.filter((a) => a.status === 'live').length,
      scheduled: announcements.filter((a) => a.status === 'scheduled').length,
      draft: announcements.filter((a) => a.status === 'draft').length,
      ended: announcements.filter((a) => a.status === 'ended').length,
    };

    return { announcements, stats };
  }

  async getAnnouncementById(id: string) {
    const announcement = await this.prisma.platformAnnouncement.findUnique({
      where: { id },
    });
    if (!announcement) {
      throw new NotFoundException(`Announcement ${id} not found.`);
    }
    return announcement;
  }

  async createAnnouncement(
    dto: CreateAnnouncementDto,
    actor: any,
    ip?: string,
  ) {
    const id = `ann_${randomUUID()}`;
    const now = new Date();

    let startDate: Date | null = dto.startDate ? new Date(dto.startDate) : null;
    const endDate: Date | null = dto.endDate ? new Date(dto.endDate) : null;

    if (startDate && endDate && endDate <= startDate) {
      throw new BadRequestException(
        'End date must be strictly after start date.',
      );
    }

    // Determine initial status
    let status = dto.status || 'draft';
    if (status === 'scheduled' && (!startDate || startDate <= now)) {
      status = 'live';
      if (!startDate) startDate = now;
    }

    const created = await this.prisma.platformAnnouncement.create({
      data: {
        id,
        title: dto.title.trim(),
        body: dto.body,
        content: dto.body,
        audience: dto.audience || 'all',
        targetPlans: dto.targetPlans || [],
        targetCompanyIds: dto.targetCompanyIds || [],
        delivery: dto.delivery || 'banner',
        severity: dto.severity || 'info',
        status,
        priority:
          dto.severity === 'warning'
            ? 'critical'
            : dto.severity === 'maintenance'
              ? 'high'
              : 'normal',
        startDate,
        endDate,
        publishedAt: status === 'live' ? now : null,
        isActive: status === 'live',
        createdBy: actor?.email || 'Platform Owner',
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'announcement.create',
      ip,
      after: created,
    });

    // If live and email delivery requested, dispatch immediately
    if (
      (created.delivery === 'email' || created.delivery === 'both') &&
      created.status === 'live'
    ) {
      await this.dispatchAnnouncementEmails(created.id);
    }

    return created;
  }

  async updateAnnouncement(
    id: string,
    dto: UpdateAnnouncementDto,
    actor: any,
    ip?: string,
  ) {
    const existing = await this.getAnnouncementById(id);
    const now = new Date();

    const startDate =
      dto.startDate !== undefined
        ? dto.startDate
          ? new Date(dto.startDate)
          : null
        : existing.startDate;
    const endDate =
      dto.endDate !== undefined
        ? dto.endDate
          ? new Date(dto.endDate)
          : null
        : existing.endDate;

    if (startDate && endDate && endDate <= startDate) {
      throw new BadRequestException(
        'End date must be strictly after start date.',
      );
    }

    let status = dto.status || existing.status;
    if (status === 'scheduled' && startDate && startDate <= now) {
      status = 'live';
    }

    const updated = await this.prisma.platformAnnouncement.update({
      where: { id },
      data: {
        title: dto.title ? dto.title.trim() : undefined,
        body: dto.body !== undefined ? dto.body : undefined,
        content: dto.body !== undefined ? dto.body : undefined,
        audience: dto.audience !== undefined ? dto.audience : undefined,
        targetPlans:
          dto.targetPlans !== undefined ? dto.targetPlans : undefined,
        targetCompanyIds:
          dto.targetCompanyIds !== undefined ? dto.targetCompanyIds : undefined,
        delivery: dto.delivery !== undefined ? dto.delivery : undefined,
        severity: dto.severity !== undefined ? dto.severity : undefined,
        status,
        startDate,
        endDate,
        isActive: status === 'live',
        publishedAt:
          status === 'live' && !existing.publishedAt
            ? now
            : existing.publishedAt,
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'announcement.update',
      ip,
      before: existing,
      after: updated,
    });

    return updated;
  }

  async duplicateAnnouncement(id: string, actor: any, ip?: string) {
    const existing = await this.getAnnouncementById(id);
    const newId = `ann_${randomUUID()}`;

    const duplicated = await this.prisma.platformAnnouncement.create({
      data: {
        id: newId,
        title: `Copy of ${existing.title}`,
        body: existing.body,
        content: existing.body,
        audience: existing.audience,
        targetPlans: existing.targetPlans,
        targetCompanyIds: existing.targetCompanyIds,
        delivery: existing.delivery,
        severity: existing.severity,
        status: 'draft',
        startDate: null,
        endDate: null,
        isActive: false,
        createdBy: actor?.email || 'Platform Owner',
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'announcement.duplicate',
      ip,
      after: duplicated,
    });

    return duplicated;
  }

  async endAnnouncement(id: string, actor: any, ip?: string) {
    const existing = await this.getAnnouncementById(id);
    const now = new Date();

    const updated = await this.prisma.platformAnnouncement.update({
      where: { id },
      data: {
        status: 'ended',
        isActive: false,
        endDate: now,
        expiresAt: now,
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'announcement.end',
      ip,
      before: existing,
      after: updated,
    });

    return updated;
  }

  async deleteAnnouncement(id: string, actor: any, ip?: string) {
    const existing = await this.getAnnouncementById(id);

    await this.prisma.platformAnnouncement.delete({
      where: { id },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'announcement.delete',
      ip,
      before: existing,
    });

    return { success: true, message: 'Announcement deleted.' };
  }

  /**
   * Returns active live announcements visible to a tenant company based on audience targeting.
   */
  async getActiveForCompany(companyId: string) {
    await this.syncAnnouncementStatuses();

    const company = await this.prisma.organization.findUnique({
      where: { id: companyId },
      select: { id: true, plan: true, name: true },
    });

    const now = new Date();

    // Query live active announcements
    const liveAnnouncements = await this.prisma.platformAnnouncement.findMany({
      where: {
        status: 'live',
        isActive: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const validByDate = liveAnnouncements.filter((a) => {
      if (a.startDate && new Date(a.startDate) > now) return false;
      if (a.endDate && new Date(a.endDate) < now) return false;
      return true;
    });

    if (!company) {
      // If company not found, return only public 'all' announcements
      return validByDate.filter((a) => a.audience === 'all');
    }

    const companyPlan = (company.plan || 'silver').toLowerCase();

    // Filter by audience rules
    return validByDate.filter((a) => {
      if (a.audience === 'all') return true;
      if (a.audience === 'plan') {
        const plans = (a.targetPlans || []).map((p) => p.toLowerCase());
        return plans.includes(companyPlan);
      }
      if (a.audience === 'selected') {
        return (a.targetCompanyIds || []).includes(company.id);
      }
      return false;
    });
  }

  private async dispatchAnnouncementEmails(announcementId: string) {
    try {
      const announcement = await this.getAnnouncementById(announcementId);
      // Fetch target companies
      const companies = await this.prisma.organization.findMany({
        where: { status: 'active' },
        select: { id: true, name: true, adminEmail: true, plan: true },
      });

      const targets = companies.filter((c) => {
        if (!c.adminEmail) return false;
        if (announcement.audience === 'all') return true;
        if (announcement.audience === 'plan') {
          return announcement.targetPlans
            .map((p) => p.toLowerCase())
            .includes((c.plan || 'silver').toLowerCase());
        }
        if (announcement.audience === 'selected') {
          return announcement.targetCompanyIds.includes(c.id);
        }
        return false;
      });

      this.logger.log(
        `[Announcement] Dispatching email notice for "${announcement.title}" to ${targets.length} companies`,
      );

      for (const target of targets) {
        if (!target.adminEmail) continue;
        await this.emailService.sendEmail({
          to: target.adminEmail,
          subject: `[Notice] ${announcement.title}`,
          html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
              <h2 style="color: #16403A;">${announcement.title}</h2>
              <div style="background: #F8F9F7; border-left: 4px solid #52B183; padding: 16px; margin: 16px 0;">
                <p style="white-space: pre-wrap; margin: 0;">${announcement.body}</p>
              </div>
              <p style="color: #6B7770; font-size: 13px;">Keystone HRM Platform Notification for ${target.name}</p>
            </div>
          `,
        });
      }

      await this.prisma.platformAnnouncement.update({
        where: { id: announcementId },
        data: { emailSent: true },
      });
    } catch (err: any) {
      this.logger.error(
        `Failed to dispatch announcement emails: ${err.message}`,
      );
    }
  }
}
