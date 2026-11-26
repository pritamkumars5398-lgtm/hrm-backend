import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import { PlatformRoleGuard } from '../guards/platform-role.guard';
import {
  CurrentPlatformUser,
  RequirePlatformRole,
} from '../guards/platform-roles.decorator';
import type { SuperAdminJwtPayload } from '../auth/superadmin-jwt.payload';
import { SuperAdminCommunicationService } from './superadmin-communication.service';
import {
  BulkSendReminderDto,
  MessageLogsQueryDto,
  SendManualReminderDto,
  SendTestMessageDto,
  UpdateReminderRuleDto,
  UpdateTemplateDto,
} from './dto/superadmin-communication.dto';

function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

@Controller(['api/superadmin/communication', 'superadmin/communication'])
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminCommunicationController {
  constructor(
    private readonly communicationService: SuperAdminCommunicationService,
  ) {}

  @Get('rules')
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async getRules() {
    return this.communicationService.getReminderRules();
  }

  @Put('rules/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async updateRule(
    @Param('id') id: string,
    @Body() dto: UpdateReminderRuleDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.communicationService.updateReminderRule(id, dto, actor, ip);
  }

  @Get('templates')
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async getTemplates() {
    return this.communicationService.getTemplates();
  }

  @Put('templates/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async updateTemplate(
    @Param('id') id: string,
    @Body() dto: UpdateTemplateDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.communicationService.updateTemplate(id, dto, actor, ip);
  }

  @Post('send-test')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async sendTestMessage(
    @Body() dto: SendTestMessageDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.communicationService.sendTestMessage(dto, actor, ip);
  }

  @Post('send-reminder')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async sendManualReminder(
    @Body() dto: SendManualReminderDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.communicationService.sendManualReminder(dto, actor, ip);
  }

  @Post('bulk-send-reminder')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async bulkSendReminders(
    @Body() dto: BulkSendReminderDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.communicationService.bulkSendReminders(dto, actor, ip);
  }

  @Get('logs')
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async getLogs(@Query() query: MessageLogsQueryDto) {
    return this.communicationService.getMessageLogs(query);
  }

  @Post('logs/:id/retry')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async retryMessage(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.communicationService.retryMessage(id, actor, ip);
  }
}
