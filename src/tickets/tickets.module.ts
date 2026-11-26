import { Module } from '@nestjs/common';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { SuperAdminModule } from '../superadmin/superadmin.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule, SuperAdminModule],
  controllers: [TicketsController],
  providers: [TicketsService],
  exports: [TicketsService],
})
export class TicketsModule {}
