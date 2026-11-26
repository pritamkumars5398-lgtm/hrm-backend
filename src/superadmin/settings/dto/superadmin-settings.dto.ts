import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class UpdateSettingsDto {
  // Platform
  @IsOptional()
  @IsString()
  platformName?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string;

  @IsOptional()
  @IsEmail()
  supportEmail?: string;

  @IsOptional()
  @IsString()
  supportPhone?: string;

  @IsOptional()
  @IsString()
  websiteUrl?: string;

  // Billing
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  defaultTrialDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  graceDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  gstRate?: number;

  @IsOptional()
  @IsString()
  invoicePrefix?: string;

  @IsOptional()
  @IsString()
  companyGst?: string;

  @IsOptional()
  @IsString()
  companyAddress?: string;

  // Email
  @IsOptional()
  @IsString()
  emailProvider?: string;

  @IsOptional()
  @IsString()
  emailApiKey?: string;

  @IsOptional()
  @IsString()
  smtpHost?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  smtpPort?: number;

  @IsOptional()
  @IsString()
  smtpUser?: string;

  @IsOptional()
  @IsString()
  smtpPass?: string;

  @IsOptional()
  @IsString()
  emailFrom?: string;

  // WhatsApp
  @IsOptional()
  @IsString()
  whatsAppProvider?: string;

  @IsOptional()
  @IsString()
  whatsAppApiKey?: string;

  @IsOptional()
  @IsString()
  whatsAppPhoneId?: string;

  @IsOptional()
  @IsString()
  whatsAppAccountSid?: string;

  // Security
  @IsOptional()
  @IsBoolean()
  require2FAForAllStaff?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  sessionTimeoutMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3)
  allowedLoginAttempts?: number;

  // Data
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  restoreWindowDays?: number;
}

export class SendTestEmailDto {
  @IsEmail()
  to!: string;
}

export class SendTestWhatsAppDto {
  @IsString()
  phone!: string;
}
