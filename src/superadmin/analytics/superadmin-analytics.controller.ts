import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import { PlatformRoleGuard } from '../guards/platform-role.guard';
import { RequirePlatformRole } from '../guards/platform-roles.decorator';
import { SuperAdminAnalyticsService } from './superadmin-analytics.service';
import { AnalyticsQueryDto } from './dto/superadmin-analytics.dto';

@Controller('api/superadmin/analytics')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminAnalyticsController {
  constructor(private readonly analyticsService: SuperAdminAnalyticsService) {}

  @Get()
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async getAnalytics(@Query() query: AnalyticsQueryDto) {
    return this.analyticsService.getAnalyticsData(query);
  }

  @Get('export/csv')
  @RequirePlatformRole('platform_owner', 'billing')
  async exportCsv(@Query() query: AnalyticsQueryDto, @Res() res: Response) {
    const csv = await this.analyticsService.exportCsv(query);
    const filename = `keystone_analytics_${new Date().toISOString().split('T')[0]}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csv);
  }

  @Get('export/pdf')
  @RequirePlatformRole('platform_owner', 'billing')
  async exportPdf(@Query() query: AnalyticsQueryDto, @Res() res: Response) {
    const pdfBuffer = await this.analyticsService.exportPdf(query);
    const filename = `keystone_analytics_report_${new Date().toISOString().split('T')[0]}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(pdfBuffer);
  }
}
