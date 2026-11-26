import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditLogQueryDto } from './dto/superadmin-audit-logs.dto';

@Injectable()
export class SuperAdminAuditLogsService {
  private readonly logger = new Logger(SuperAdminAuditLogsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listAuditLogs(query: AuditLogQueryDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
    const skip = (page - 1) * limit;

    const where: any = {};

    if (query.action && query.action !== 'all') {
      where.action = query.action;
    }

    if (query.companyId && query.companyId !== 'all') {
      where.companyId = query.companyId;
    }

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        where.createdAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.createdAt.lte = new Date(query.endDate);
      }
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { action: { contains: term, mode: 'insensitive' } },
        { ip: { contains: term, mode: 'insensitive' } },
        { companyId: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [logs, total, actionsDistinct] = await Promise.all([
      this.prisma.platformAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.platformAuditLog.count({ where }),
      this.prisma.platformAuditLog.findMany({
        distinct: ['action'],
        select: { action: true },
        take: 50,
      }),
    ]);

    // Format logs with target company names if available
    const companyIds = logs
      .map((l) => l.companyId)
      .filter((id): id is string => Boolean(id));

    const companies =
      companyIds.length > 0
        ? await this.prisma.organization.findMany({
            where: { id: { in: companyIds } },
            select: { id: true, name: true, slug: true },
          })
        : [];

    const companyMap = new Map(companies.map((c) => [c.id, c.name]));

    const enrichedLogs = logs.map((log) => ({
      ...log,
      companyName: log.companyId ? companyMap.get(log.companyId) || null : null,
    }));

    return {
      logs: enrichedLogs,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      availableActions: actionsDistinct.map((a) => a.action),
    };
  }

  async exportCsv(query: AuditLogQueryDto): Promise<string> {
    const { logs } = await this.listAuditLogs({
      ...query,
      page: 1,
      limit: 1000,
    });

    const header = [
      'Log ID',
      'Timestamp',
      'Action',
      'Actor Name',
      'Actor Email',
      'Actor Role',
      'Target Company ID',
      'Target Company Name',
      'IP Address',
    ].join(',');

    const rows = logs.map((log: any) => {
      const actor =
        typeof log.actor === 'object' && log.actor !== null ? log.actor : {};
      return [
        `"${log.id}"`,
        `"${new Date(log.createdAt).toISOString()}"`,
        `"${log.action}"`,
        `"${actor.name || 'System'}"`,
        `"${actor.email || 'system'}"`,
        `"${actor.role || 'platform_owner'}"`,
        `"${log.companyId || ''}"`,
        `"${log.companyName || ''}"`,
        `"${log.ip || ''}"`,
      ].join(',');
    });

    return [header, ...rows].join('\n');
  }
}
