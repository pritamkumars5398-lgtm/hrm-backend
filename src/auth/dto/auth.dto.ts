import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN_REGEX = /^[0-3][0-9][A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const CIN_REGEX = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/;
export const PIN_REGEX = /^[1-9][0-9]{5}$/;
export const INDIA_MOBILE_REGEX = /^[6-9][0-9]{9}$/;

export class SignupDto {
  @IsString()
  @MinLength(2, { message: 'That name looks too short.' })
  fullName!: string;

  @IsEmail({}, { message: 'That does not look like an email.' })
  email!: string;

  @MinLength(8, { message: 'Use at least 8 characters.' })
  password!: string;
}

export class LoginDto {
  @IsEmail({}, { message: 'That does not look like an email.' })
  email!: string;

  @IsString()
  password!: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class ChangePasswordDto {
  @IsString()
  currentPassword!: string;

  @MinLength(8, { message: 'Use at least 8 characters.' })
  newPassword!: string;
}

export class GoogleSignInDto {
  @IsString()
  credential!: string;
}

export class SendOtpDto {
  @IsEmail({}, { message: 'Enter a valid work email.' })
  email!: string;

  @IsOptional()
  @IsString()
  name?: string;
}

export class VerifyOtpDto {
  @IsEmail({}, { message: 'Enter a valid work email.' })
  email!: string;

  @IsString()
  @Matches(/^[0-9]{6}$/, { message: 'Enter the 6-digit verification code.' })
  code!: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Enter a valid work email.' })
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(10, { message: 'Invalid or missing reset token.' })
  token!: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters.' })
  newPassword!: string;
}

export class WorkLocationDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsString()
  @MinLength(2)
  addressLine1!: string;

  @IsOptional()
  @IsString()
  addressLine2?: string;

  @IsString()
  @MinLength(2)
  city!: string;

  @IsString()
  @MinLength(2)
  state!: string;

  @IsString()
  @Matches(PIN_REGEX, { message: 'Enter a valid 6-digit PIN code.' })
  pinCode!: string;

  @IsOptional()
  @IsString()
  country?: string;
}

export class RegisterCompanyDto {
  // Step 1 — Account (Company Super Admin)
  @IsString()
  @MinLength(2, { message: 'Full name must be at least 2 characters.' })
  fullName!: string;

  @IsEmail({}, { message: 'Enter a valid work email address.' })
  email!: string;

  @IsString()
  @Matches(INDIA_MOBILE_REGEX, {
    message: 'Enter a valid 10-digit Indian mobile number.',
  })
  phone!: string;

  @IsString()
  @MinLength(2, { message: 'Designation is required.' })
  designation!: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters.' })
  password!: string;

  @IsOptional()
  @IsString()
  otpCode?: string;

  // Step 2 — Company profile
  @IsString()
  @MinLength(2, { message: 'Company legal name is required.' })
  legalName!: string;

  @IsOptional()
  @IsString()
  brandName?: string;

  @IsOptional()
  @IsString()
  logo?: string;

  @IsString()
  @MinLength(2, { message: 'Select an industry.' })
  industry!: string;

  @IsString()
  @MinLength(2, { message: 'Select a company type.' })
  companyType!: string;

  @IsString()
  @MinLength(1, { message: 'Select company size.' })
  companySize!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1800)
  @Max(2100)
  yearEstablished?: number;

  @IsOptional()
  @IsString()
  website?: string;

  @IsEmail({}, { message: 'Enter a valid company email.' })
  companyEmail!: string;

  @IsString()
  @MinLength(7, { message: 'Enter a valid company phone number.' })
  companyPhone!: string;

  // Step 3 — Address & statutory
  @IsString()
  @MinLength(3, { message: 'Address line 1 is required.' })
  addressLine1!: string;

  @IsOptional()
  @IsString()
  addressLine2?: string;

  @IsString()
  @MinLength(2, { message: 'City is required.' })
  city!: string;

  @IsString()
  @MinLength(2, { message: 'State is required.' })
  state!: string;

  @IsString()
  @Matches(PIN_REGEX, { message: 'PIN code must be 6 digits starting 1-9.' })
  pinCode!: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsBoolean()
  workLocationSameAsRegistered?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkLocationDto)
  workLocations?: WorkLocationDto[];

  @IsOptional()
  @IsString()
  @Matches(PAN_REGEX, { message: 'PAN must match format AAAAA9999A.' })
  panNumber?: string;

  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, { message: 'Enter a valid 15-character GSTIN.' })
  gstNumber?: string;

  @IsOptional()
  @IsString()
  @Matches(CIN_REGEX, { message: 'Enter a valid 21-character CIN/LLPIN.' })
  cinNumber?: string;

  @IsOptional()
  @IsString()
  tanNumber?: string;

  @IsOptional()
  @IsString()
  pfNumber?: string;

  @IsOptional()
  @IsString()
  esiNumber?: string;

  @IsOptional()
  @IsString()
  ptNumber?: string;

  // Step 4 — Workforce & HR setup
  @Type(() => Number)
  @IsInt()
  @Min(0)
  currentEmployees!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedEmployees12m?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  departmentCount?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  employmentTypes?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  departments?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  designations?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  workingDays?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(24)
  standardDailyHours?: number;

  @IsOptional()
  @IsString()
  timeZone?: string;

  @IsOptional()
  @IsString()
  financialYearStart?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  attendanceMethods?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  leaveAnnualDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  leaveSickDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  leavePersonalDays?: number;

  @IsOptional()
  @IsIn(['FIXED', 'RANGE'])
  payCycleType?: 'FIXED' | 'RANGE';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  payCycleFixedDay?: number;

  @IsOptional()
  @IsBoolean()
  pfApplicable?: boolean;

  @IsOptional()
  @IsBoolean()
  esiApplicable?: boolean;

  @IsOptional()
  @IsBoolean()
  ptApplicable?: boolean;

  @IsOptional()
  @IsBoolean()
  tdsApplicable?: boolean;

  // Step 5 — Needs & plan
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledModules?: string[];

  @IsOptional()
  @IsString()
  currentHrTool?: string;

  @IsOptional()
  @IsString()
  mainGoal?: string;

  @IsOptional()
  @IsIn(['silver', 'gold', 'platinum'])
  planId?: 'silver' | 'gold' | 'platinum';

  @IsOptional()
  @IsString()
  referralSource?: string;

  // Step 6 — Confirmation
  @IsBoolean()
  acceptedTerms!: boolean;

  @IsOptional()
  @IsBoolean()
  optInUpdates?: boolean;
}
