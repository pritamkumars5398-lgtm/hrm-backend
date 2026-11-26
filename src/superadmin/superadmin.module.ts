import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module';
import { SuperAdminService } from './superadmin.service';
import { SuperAdminAuthService } from './auth/superadmin-auth.service';
import { SuperAdminAuthController } from './auth/superadmin-auth.controller';
import { SuperAdminDashboardService } from './dashboard/superadmin-dashboard.service';
import { SuperAdminDashboardController } from './dashboard/superadmin-dashboard.controller';
import { SuperAdminCompaniesService } from './companies/superadmin-companies.service';
import { SuperAdminCompaniesController } from './companies/superadmin-companies.controller';
import { SuperAdminPlansService } from './plans/superadmin-plans.service';
import { SuperAdminPlansController } from './plans/superadmin-plans.controller';
import { SuperAdminSubscriptionsService } from './subscriptions/superadmin-subscriptions.service';
import { SuperAdminSubscriptionsController } from './subscriptions/superadmin-subscriptions.controller';
import { SuperAdminCommunicationService } from './communication/superadmin-communication.service';
import { SuperAdminCommunicationController } from './communication/superadmin-communication.controller';
import { CronController } from './cron/cron.controller';
import { WebhooksController } from './webhooks/webhooks.controller';
import { PlatformEmailProvider } from './communication/providers/email.provider';
import { PlatformWhatsAppProvider } from './communication/providers/whatsapp.provider';
import { PlatformAuditService } from './services/platform-audit.service';
import { PlatformAuthGuard } from './guards/platform-auth.guard';
import { PlatformRoleGuard } from './guards/platform-role.guard';
import { SequenceService } from './services/sequence.service';
import { InvoicePdfService } from './invoices/services/invoice-pdf.service';
import { SuperAdminInvoicesService } from './invoices/superadmin-invoices.service';
import { SuperAdminInvoicesController } from './invoices/superadmin-invoices.controller';
import { SuperAdminSupportService } from './support/superadmin-support.service';
import { SuperAdminSupportController } from './support/superadmin-support.controller';
import { SuperAdminEnquiriesService } from './enquiries/superadmin-enquiries.service';
import { SuperAdminEnquiriesController } from './enquiries/superadmin-enquiries.controller';
import { PublicEnquiriesController } from './enquiries/public-enquiries.controller';

// Part 7 Modules
import { SuperAdminAnnouncementsService } from './announcements/superadmin-announcements.service';
import { SuperAdminAnnouncementsController } from './announcements/superadmin-announcements.controller';
import { TenantAnnouncementsController } from './announcements/tenant-announcements.controller';
import { SuperAdminAnalyticsService } from './analytics/superadmin-analytics.service';
import { AnalyticsPdfService } from './analytics/services/analytics-pdf.service';
import { SuperAdminAnalyticsController } from './analytics/superadmin-analytics.controller';
import { SuperAdminAuditLogsService } from './audit-logs/superadmin-audit-logs.service';
import { SuperAdminAuditLogsController } from './audit-logs/superadmin-audit-logs.controller';
import { TotpService } from './team/services/totp.service';
import { SuperAdminTeamService } from './team/superadmin-team.service';
import { SuperAdminTeamController } from './team/superadmin-team.controller';
import { SuperAdminSettingsService } from './settings/superadmin-settings.service';
import { SuperAdminSettingsController } from './settings/superadmin-settings.controller';

// Part 8 Tenant Billing
import { TenantBillingService } from './billing/tenant-billing.service';
import { TenantBillingController } from './billing/tenant-billing.controller';

@Module({
  imports: [PrismaModule, ConfigModule, JwtModule.register({})],
  controllers: [
    SuperAdminAuthController,
    SuperAdminDashboardController,
    SuperAdminCompaniesController,
    SuperAdminPlansController,
    SuperAdminSubscriptionsController,
    SuperAdminCommunicationController,
    SuperAdminInvoicesController,
    SuperAdminSupportController,
    SuperAdminEnquiriesController,
    PublicEnquiriesController,
    CronController,
    WebhooksController,
    // Part 7 Controllers
    SuperAdminAnnouncementsController,
    TenantAnnouncementsController,
    SuperAdminAnalyticsController,
    SuperAdminAuditLogsController,
    SuperAdminTeamController,
    SuperAdminSettingsController,
    TenantBillingController,
  ],
  providers: [
    SuperAdminService,
    SuperAdminAuthService,
    SuperAdminDashboardService,
    SuperAdminCompaniesService,
    SuperAdminPlansService,
    SuperAdminSubscriptionsService,
    SuperAdminCommunicationService,
    SuperAdminInvoicesService,
    SuperAdminSupportService,
    SuperAdminEnquiriesService,
    SequenceService,
    InvoicePdfService,
    PlatformEmailProvider,
    PlatformWhatsAppProvider,
    PlatformAuditService,
    PlatformAuthGuard,
    PlatformRoleGuard,
    // Part 7 Providers
    SuperAdminAnnouncementsService,
    AnalyticsPdfService,
    SuperAdminAnalyticsService,
    SuperAdminAuditLogsService,
    TotpService,
    SuperAdminTeamService,
    SuperAdminSettingsService,
    TenantBillingService,
  ],
  exports: [
    SuperAdminService,
    SuperAdminAuthService,
    SuperAdminDashboardService,
    SuperAdminCompaniesService,
    SuperAdminPlansService,
    SuperAdminSubscriptionsService,
    SuperAdminCommunicationService,
    SuperAdminInvoicesService,
    SuperAdminSupportService,
    SuperAdminEnquiriesService,
    SequenceService,
    InvoicePdfService,
    PlatformEmailProvider,
    PlatformWhatsAppProvider,
    PlatformAuditService,
    PlatformAuthGuard,
    PlatformRoleGuard,
    // Part 7 Exports
    SuperAdminAnnouncementsService,
    SuperAdminAnalyticsService,
    SuperAdminAuditLogsService,
    TotpService,
    SuperAdminTeamService,
    SuperAdminSettingsService,
    TenantBillingService,
  ],
})
export class SuperAdminModule {}
