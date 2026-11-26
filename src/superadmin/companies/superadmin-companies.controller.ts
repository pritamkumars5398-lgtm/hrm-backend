import {
  Body,
  Controller,
  Delete,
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
import type { CompanyListQuery } from './superadmin-companies.service';
import { SuperAdminCompaniesService } from './superadmin-companies.service';
import {
  CreateCompanyDto,
  ImpersonateCompanyDto,
  OverrideModuleDto,
  UpdateCompanyDto,
} from './dto/superadmin-companies.dto';

function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

@Controller(['api/superadmin/companies', 'superadmin/companies'])
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminCompaniesController {
  constructor(private readonly companiesService: SuperAdminCompaniesService) {}

  @Get()
  @RequirePlatformRole('platform_owner', 'billing')
  async listCompanies(@Query() query: CompanyListQuery) {
    return this.companiesService.listCompanies(query);
  }

  @Get('stats')
  @RequirePlatformRole('platform_owner', 'billing')
  async getStats() {
    return this.companiesService.getStats();
  }

  @Get('check-slug')
  async checkSlug(@Query('slug') slug: string) {
    return this.companiesService.checkSlugAvailability(slug || '');
  }

  @Get('check-email')
  async checkEmail(@Query('email') email: string) {
    return this.companiesService.checkEmailAvailability(email || '');
  }

  @Get('archived/list')
  @RequirePlatformRole('platform_owner')
  async listArchived() {
    return this.companiesService.listArchivedCompanies();
  }

  @Get(':id')
  @RequirePlatformRole('platform_owner', 'billing')
  async getCompanyDetail(@Param('id') id: string) {
    return this.companiesService.getCompanyDetail(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePlatformRole('platform_owner')
  async createCompany(
    @Body() dto: CreateCompanyDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.companiesService.createCompany(dto, actor, ip);
  }

  @Put(':id')
  @RequirePlatformRole('platform_owner')
  async updateCompany(
    @Param('id') id: string,
    @Body() dto: UpdateCompanyDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.companiesService.updateCompany(id, dto, actor, ip);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async toggleSuspend(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.companiesService.toggleSuspend(id, actor, ip);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async softDeleteCompany(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.companiesService.softDeleteCompany(id, actor, ip);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async restoreCompany(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.companiesService.restoreCompany(id, actor, ip);
  }

  @Delete(':id/permanent')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async permanentDeleteCompany(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.companiesService.permanentDeleteCompany(id, actor, ip);
  }

  @Post(':id/impersonate')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async impersonateCompanyAdmin(
    @Param('id') id: string,
    @Body() dto: ImpersonateCompanyDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.companiesService.impersonateCompanyAdmin(id, dto, actor, ip);
  }

  @Get(':id/modules')
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async getCompanyModules(@Param('id') id: string) {
    return this.companiesService.getCompanyModules(id);
  }

  @Post(':id/modules/override')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformRole('platform_owner')
  async overrideCompanyModule(
    @Param('id') id: string,
    @Body() dto: OverrideModuleDto,
    @CurrentPlatformUser() actor: SuperAdminJwtPayload,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.companiesService.overrideCompanyModule(id, dto, actor, ip);
  }
}
