import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SuperAdminCommunicationService } from '../communication/superadmin-communication.service';
import { SuperAdminAnnouncementsService } from '../announcements/superadmin-announcements.service';

@Controller('api/cron')
export class CronController {
  private readonly logger = new Logger(CronController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly communicationService: SuperAdminCommunicationService,
    private readonly announcementsService: SuperAdminAnnouncementsService,
  ) {}

  @Get('subscription-reminders')
  @HttpCode(HttpStatus.OK)
  async handleSubscriptionReminders(
    @Headers('authorization') authHeader?: string,
    @Headers('x-cron-secret') cronHeader?: string,
  ) {
    const configuredSecret = this.config.get<string>('CRON_SECRET');

    // Secure by CRON_SECRET if configured (or required)
    if (configuredSecret) {
      let providedSecret = cronHeader;
      if (!providedSecret && authHeader && authHeader.startsWith('Bearer ')) {
        providedSecret = authHeader.replace('Bearer ', '').trim();
      }

      if (!providedSecret || providedSecret !== configuredSecret) {
        this.logger.warn(
          'Unauthorized invocation of /api/cron/subscription-reminders',
        );
        throw new UnauthorizedException({
          statusCode: HttpStatus.UNAUTHORIZED,
          error: 'Unauthorized',
          message: 'Invalid or missing CRON_SECRET header',
        });
      }
    }

    this.logger.log('Executing authorized cron: subscription-reminders');
    const result = await this.communicationService.runDailyRemindersCron();
    await this.announcementsService.syncAnnouncementStatuses();

    return {
      status: 'success',
      timestamp: new Date().toISOString(),
      ...result,
    };
  }

  @Get('announcements-sync')
  @HttpCode(HttpStatus.OK)
  async handleAnnouncementsSync() {
    await this.announcementsService.syncAnnouncementStatuses();
    return { status: 'success', timestamp: new Date().toISOString() };
  }
}
