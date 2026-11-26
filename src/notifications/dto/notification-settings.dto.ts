import { IsBoolean, IsObject, IsOptional } from 'class-validator';

export class UpdateNotificationSettingsDto {
  @IsOptional()
  @IsBoolean()
  clockInSuccess?: boolean;

  @IsOptional()
  @IsBoolean()
  clockOutSuccess?: boolean;

  @IsOptional()
  @IsBoolean()
  missedClockInReminder?: boolean;

  @IsOptional()
  @IsBoolean()
  forgotClockOutReminder?: boolean;

  @IsOptional()
  @IsBoolean()
  lateArrivalAlert?: boolean;

  @IsOptional()
  @IsBoolean()
  leaveAppliedAlert?: boolean;

  @IsOptional()
  @IsBoolean()
  leaveStatusAlert?: boolean;

  @IsOptional()
  @IsBoolean()
  payslipGeneratedAlert?: boolean;

  @IsOptional()
  @IsBoolean()
  timesheetReminder?: boolean;

  @IsOptional()
  @IsBoolean()
  birthdayAnniversaryAlert?: boolean;

  @IsOptional()
  @IsObject()
  templates?: Record<string, any>;
}
