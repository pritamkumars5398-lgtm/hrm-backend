import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
  IsNumber,
  IsArray,
} from 'class-validator';
import { INDUSTRIES } from '../organization.entity';

export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'That name looks too short.' })
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'Enter your company address.' })
  address?: string;

  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Choose an industry.' })
  industry?: string;

  // '' clears it (no notification email configured). Validated as a real email
  // only when non-empty.
  @IsOptional()
  @ValidateIf((o) => o.leaveNotificationEmail !== '')
  @IsEmail({}, { message: 'That does not look like an email.' })
  leaveNotificationEmail?: string;

  @IsOptional()
  @IsString()
  attendanceLateThreshold?: string;

  @IsOptional()
  @IsNumber()
  attendanceHalfDayThreshold?: number;

  @IsOptional()
  @IsNumber()
  attendanceWorkingHours?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  attendanceHolidays?: string[];

  @IsOptional() @IsString() legalName?: string;
  @IsOptional() @IsString() brandName?: string;
  @IsOptional() @IsString() logo?: string;
  @IsOptional() @IsString() companyType?: string;
  @IsOptional() @IsString() size?: string;
  @IsOptional() @IsString() website?: string;
  @IsOptional() @IsString() companyEmail?: string;
  @IsOptional() @IsString() companyPhone?: string;
  @IsOptional() @IsString() addressLine1?: string;
  @IsOptional() @IsString() addressLine2?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() state?: string;
  @IsOptional() @IsString() pinCode?: string;
  @IsOptional() @IsString() country?: string;
  @IsOptional() @IsString() panNumber?: string;
  @IsOptional() @IsString() gstNumber?: string;
  @IsOptional() @IsString() cinNumber?: string;
  @IsOptional() @IsString() tanNumber?: string;
  @IsOptional() @IsString() pfNumber?: string;
  @IsOptional() @IsString() esiNumber?: string;
  @IsOptional() @IsString() ptNumber?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) departments?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) designations?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) workingDays?: string[];
  @IsOptional() @IsString() timeZone?: string;
  @IsOptional() @IsString() financialYearStart?: string;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) enabledModules?: string[];
}

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2, { message: 'That name looks too short.' })
  name!: string;

  @IsString()
  @MinLength(3, { message: 'Enter your company address.' })
  address!: string;

  @IsIn(INDUSTRIES, { message: 'Choose an industry.' })
  industry!: string;

  /** Carried over from the wizard's Personal Details step. */
  @IsOptional()
  @IsString()
  jobTitle?: string;
}
