import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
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
import { SuperAdminPlansService } from './superadmin-plans.service';
import { UpdatePlanDto } from './dto/superadmin-plans.dto';

function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

@Controller('api/superadmin/plans')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminPlansController {
  constructor(private readonly plansService: SuperAdminPlansService) {}

  @Get()
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async getAllPlans() {
    return this.plansService.getAllPlans();
  }

  @Get(':key/affected-companies')
  @RequirePlatformRole('platform_owner', 'billing')
  async getAffectedCompaniesCount(@Param('key') key: string) {
    return this.plansService.getAffectedCompaniesCount(key);
  }

  @Put(':key')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async updatePlan(
    @Param('key') key: string,
    @Body() dto: UpdatePlanDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.plansService.updatePlan(key, dto, actor, ip);
  }
}
