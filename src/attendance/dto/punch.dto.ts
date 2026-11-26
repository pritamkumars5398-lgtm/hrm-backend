import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const PUNCH_METHODS = [
  'MOBILE',
  'WEB',
  'SELFIE',
  'BIOMETRIC',
  'FIELD',
] as const;
export type PunchMethod = (typeof PUNCH_METHODS)[number];

export class PunchDto {
  @IsOptional()
  @IsIn(PUNCH_METHODS)
  method?: PunchMethod;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  accuracy?: number;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5_000_000)
  selfieDataUrl?: string;

  @IsOptional()
  @IsBoolean()
  biometricVerified?: boolean;
}

export class UpdateAttendanceSettingsDto {
  @IsBoolean()
  geofenceEnabled!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  officeName?: string;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  officeLatitude?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  officeLongitude?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(25)
  @Max(50000)
  geofenceRadiusMeters?: number | null;
}

export class CreateFieldVisitDto {
  @IsString()
  @MaxLength(160)
  clientName!: string;

  @IsString()
  @MaxLength(200)
  purpose!: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  address?: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  accuracy?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5_000_000)
  selfieDataUrl?: string;

  @IsOptional()
  @IsBoolean()
  biometricVerified?: boolean;
}

export class CompleteFieldVisitDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
