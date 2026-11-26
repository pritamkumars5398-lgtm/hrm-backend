import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { SuperAdminAnnouncementsService } from './superadmin-announcements.service';

@Controller('api/announcements')
export class TenantAnnouncementsController {
  constructor(
    private readonly announcementsService: SuperAdminAnnouncementsService,
  ) {}

  /**
   * Company-scoped endpoint returning all active announcements targeted to this tenant.
   */
  @Get('active')
  @UseGuards(JwtAuthGuard)
  async getActiveAnnouncements(@Req() req: any) {
    const companyId = req.user?.organizationId;
    if (!companyId) {
      return [];
    }
    return this.announcementsService.getActiveForCompany(companyId);
  }
}
