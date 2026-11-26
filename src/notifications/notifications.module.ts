import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { MyNotificationsController } from './my-notifications.controller';
import { NotificationSettingsController } from './notification-settings.controller';
import { NotificationsService } from './notifications.service';
import { NotificationsGateway } from './notifications.gateway';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [
    NotificationsController,
    MyNotificationsController,
    NotificationSettingsController,
  ],
  providers: [NotificationsService, NotificationsGateway],
  exports: [NotificationsService],
})
export class NotificationsModule {}
