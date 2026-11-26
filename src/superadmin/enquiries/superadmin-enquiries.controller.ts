import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Query,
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
import { SuperAdminEnquiriesService } from './superadmin-enquiries.service';
import {
  QueryEnquiriesDto,
  UpdateEnquiryDto,
} from './dto/superadmin-enquiries.dto';

@Controller('api/superadmin/enquiries')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminEnquiriesController {
  constructor(private readonly enquiriesService: SuperAdminEnquiriesService) {}

  @Get('stats')
  @RequirePlatformRole('platform_owner', 'support')
  async getStats() {
    return this.enquiriesService.getEnquiryStats();
  }

  @Get('export')
  @RequirePlatformRole('platform_owner', 'support')
  async exportCsv(@Res() res: Response) {
    const csvData = await this.enquiriesService.exportCsv();
    res.set({
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="keystone_enquiries_${Date.now()}.csv"`,
    });
    res.send(csvData);
  }

  @Get()
  @RequirePlatformRole('platform_owner', 'support')
  async getEnquiries(@Query() query: QueryEnquiriesDto) {
    return this.enquiriesService.getEnquiries(query);
  }

  @Get(':id')
  @RequirePlatformRole('platform_owner', 'support')
  async getEnquiryById(@Param('id') id: string) {
    return this.enquiriesService.getEnquiryById(id);
  }

  @Put(':id')
  @RequirePlatformRole('platform_owner', 'support')
  async updateEnquiry(
    @Param('id') id: string,
    @Body() dto: UpdateEnquiryDto,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.enquiriesService.updateEnquiry(id, dto, actor);
  }
}
