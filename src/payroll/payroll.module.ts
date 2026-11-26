import { Module } from '@nestjs/common';
import { SalaryController } from './salary.controller';
import { SalaryService } from './salary.service';
import { PayslipController } from './payslip.controller';
import { PayslipService } from './payslip.service';
import { PayslipPdfService } from './payslip-pdf.service';
import { PayCycleController } from './pay-cycle.controller';
import { PayCycleService } from './pay-cycle.service';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [SalaryController, PayslipController, PayCycleController],
  providers: [
    SalaryService,
    PayslipService,
    PayslipPdfService,
    PayCycleService,
  ],
  exports: [PayslipPdfService, PayslipService],
})
export class PayrollModule {}
