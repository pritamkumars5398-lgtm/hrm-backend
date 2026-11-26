import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import { PlatformRoleGuard } from '../guards/platform-role.guard';
import { RequirePlatformRole } from '../guards/platform-roles.decorator';
import { SuperAdminAuditLogsService } from './superadmin-audit-logs.service';
import { AuditLogQueryDto } from './dto/superadmin-audit-logs.dto';

/**
 * Audit Logs Controller.
 * STRICTLY READ-ONLY: No POST, PUT, PATCH, DELETE endpoints.
 */
@Controller('api/superadmin/audit-logs')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminAuditLogsController {
  constructor(private readonly auditLogsService: SuperAdminAuditLogsService) {}

  @Get()
  @RequirePlatformRole('platform_owner')
  async list(@Query() query: AuditLogQueryDto) {
    return this.auditLogsService.listAuditLogs(query);
  }

  @Get('export')
  @RequirePlatformRole('platform_owner')
  async exportCsv(@Query() query: AuditLogQueryDto, @Res() res: Response) {
    const csv = await this.auditLogsService.exportCsv(query);
    const filename = `keystone_audit_trail_${new Date().toISOString().split('T')[0]}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csv);
  }
}
