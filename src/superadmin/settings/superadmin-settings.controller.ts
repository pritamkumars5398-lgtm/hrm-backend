import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import { PlatformRoleGuard } from '../guards/platform-role.guard';
import {
  CurrentPlatformUser,
  RequirePlatformRole,
} from '../guards/platform-roles.decorator';
import { SuperAdminSettingsService } from './superadmin-settings.service';
import {
  SendTestEmailDto,
  SendTestWhatsAppDto,
  UpdateSettingsDto,
} from './dto/superadmin-settings.dto';

@Controller('api/superadmin/settings')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminSettingsController {
  constructor(private readonly settingsService: SuperAdminSettingsService) {}

  @Get()
  @RequirePlatformRole('platform_owner')
  async getSettings() {
    return this.settingsService.getMaskedSettings();
  }

  @Patch()
  @RequirePlatformRole('platform_owner')
  async updateSettings(
    @Body() dto: UpdateSettingsDto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.settingsService.updateSettings(dto, actor, ip);
  }

  @Post('test-email')
  @RequirePlatformRole('platform_owner')
  async sendTestEmail(
    @Body() dto: SendTestEmailDto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.settingsService.sendTestEmail(dto, actor, ip);
  }

  @Post('test-whatsapp')
  @RequirePlatformRole('platform_owner')
  async sendTestWhatsApp(
    @Body() dto: SendTestWhatsAppDto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.settingsService.sendTestWhatsApp(dto, actor, ip);
  }

  @Get('export-all-data')
  @RequirePlatformRole('platform_owner')
  async exportAllData(@Res() res: Response) {
    const csv = await this.settingsService.exportAllCompaniesCsv();
    const filename = `keystone_all_companies_${new Date().toISOString().split('T')[0]}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csv);
  }
}
