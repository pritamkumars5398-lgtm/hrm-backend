import { Controller, Get, UseGuards } from '@nestjs/common';
import { SuperAdminDashboardService } from './superadmin-dashboard.service';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';

@Controller(['api/superadmin/dashboard', 'superadmin/dashboard'])
@UseGuards(PlatformAuthGuard)
export class SuperAdminDashboardController {
  constructor(private readonly dashboardService: SuperAdminDashboardService) {}

  @Get('stats')
  async getDashboardStats() {
    return this.dashboardService.getDashboardStats();
  }

  @Get('badges')
  async getSidebarBadges() {
    return this.dashboardService.getSidebarBadges();
  }
}
