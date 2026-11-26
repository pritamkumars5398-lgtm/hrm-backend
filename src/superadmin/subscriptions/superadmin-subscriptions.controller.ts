import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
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
import { SuperAdminSubscriptionsService } from './superadmin-subscriptions.service';
import {
  CancelSubscriptionDto,
  ChangePlanDto,
  ExtendSubscriptionDto,
  RecordPaymentDto,
  SubscriptionQueryDto,
} from './dto/superadmin-subscriptions.dto';

function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

@Controller('api/superadmin/subscriptions')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminSubscriptionsController {
  constructor(
    private readonly subscriptionsService: SuperAdminSubscriptionsService,
  ) {}

  @Get('stats')
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async getStats() {
    return this.subscriptionsService.getStats();
  }

  @Get()
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async listSubscriptions(@Query() query: SubscriptionQueryDto) {
    return this.subscriptionsService.listSubscriptions(query);
  }

  @Post('refresh-status')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async refreshStatuses() {
    return this.subscriptionsService.refreshSubscriptionStatuses();
  }

  @Post(':id/renew')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async renew(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.subscriptionsService.renewSubscription(id, actor, ip);
  }

  @Post(':id/extend')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async extend(
    @Param('id') id: string,
    @Body() dto: ExtendSubscriptionDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.subscriptionsService.extendSubscription(id, dto, actor, ip);
  }

  @Post(':id/change-plan')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async changePlan(
    @Param('id') id: string,
    @Body() dto: ChangePlanDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.subscriptionsService.changePlan(id, dto, actor, ip);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async cancel(
    @Param('id') id: string,
    @Body() dto: CancelSubscriptionDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.subscriptionsService.cancelSubscription(id, dto, actor, ip);
  }

  @Post(':id/auto-renew')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async toggleAutoRenew(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.subscriptionsService.toggleAutoRenew(id, actor, ip);
  }

  @Post(':id/manual-payment')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner', 'billing')
  async recordPayment(
    @Param('id') id: string,
    @Body() dto: RecordPaymentDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.subscriptionsService.recordManualPayment(id, dto, actor, ip);
  }
}
