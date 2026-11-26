import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';

export class CreateCompanyDto {
  // 1. Company details
  @IsString()
  @IsNotEmpty({ message: 'Company name is required.' })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: 'Workspace slug is required.' })
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Slug must contain only lowercase letters, numbers, and hyphens.',
  })
  slug!: string;

  @IsString()
  @IsOptional()
  industry?: string;

  @IsString()
  @IsOptional()
  size?: string;

  @IsString()
  @IsOptional()
  country?: string;

  @IsString()
  @IsOptional()
  state?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsString()
  @IsOptional()
  gstNumber?: string;

  @IsString()
  @IsOptional()
  website?: string;

  @IsString()
  @IsOptional()
  logo?: string;

  // 2. Admin account
  @IsString()
  @IsNotEmpty({ message: 'Administrator full name is required.' })
  adminName!: string;

  @IsEmail({}, { message: 'A valid administrator work email is required.' })
  adminEmail!: string;

  @IsString()
  @IsOptional()
  adminPhone?: string;

  @IsOptional()
  sendInviteEmail?: boolean;

  // 3. Plan & subscription
  @IsString()
  @IsNotEmpty({ message: 'Plan tier is required.' })
  planKey!: string; // silver | gold | platinum

  @IsString()
  @IsOptional()
  billingCycle?: string; // monthly | yearly

  @IsOptional()
  isTrial?: boolean;

  @IsOptional()
  trialDays?: number;

  @IsOptional()
  discount?: number;

  @IsOptional()
  amount?: number;

  @IsBoolean()
  @IsOptional()
  optOutEmail?: boolean;

  @IsBoolean()
  @IsOptional()
  optOutWhatsApp?: boolean;
}

export class UpdateCompanyDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  industry?: string;

  @IsString()
  @IsOptional()
  size?: string;

  @IsString()
  @IsOptional()
  country?: string;

  @IsString()
  @IsOptional()
  state?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsString()
  @IsOptional()
  gstNumber?: string;

  @IsString()
  @IsOptional()
  website?: string;

  @IsString()
  @IsOptional()
  logo?: string;

  @IsString()
  @IsOptional()
  adminName?: string;

  @IsString()
  @IsOptional()
  adminEmail?: string;

  @IsString()
  @IsOptional()
  adminPhone?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsOptional()
  tags?: string[];

  @IsString()
  @IsOptional()
  status?: string;

  @IsBoolean()
  @IsOptional()
  optOutEmail?: boolean;

  @IsBoolean()
  @IsOptional()
  optOutWhatsApp?: boolean;
}

export class ImpersonateCompanyDto {
  @IsString()
  @IsNotEmpty({ message: 'A valid reason for impersonation is required.' })
  @MinLength(5, { message: 'Reason must be at least 5 characters.' })
  reason!: string;
}

export class OverrideModuleDto {
  @IsString()
  @IsNotEmpty({ message: 'Module key is required.' })
  moduleKey!: string;

  @IsNotEmpty({ message: 'Enabled status or level is required.' })
  enabled!: boolean | string;

  @IsString()
  @IsNotEmpty({ message: 'Reason for manual override is required.' })
  @MinLength(3, { message: 'Reason must be at least 3 characters.' })
  reason!: string;
}
