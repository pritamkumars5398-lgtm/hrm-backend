import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class UpdatePlanDto {
  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'Monthly price cannot be negative' })
  monthlyPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'Yearly price cannot be negative' })
  yearlyPrice?: number;

  @IsOptional()
  @IsInt()
  employeeLimit?: number;

  @IsOptional()
  @IsInt()
  adminSeatLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(1, { message: 'Storage limit must be at least 1 GB' })
  storageGB?: number;

  @IsOptional()
  @IsString()
  supportLevel?: string;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Trial days cannot be negative' })
  trialDays?: number;

  @IsOptional()
  @IsObject()
  features?: Record<string, boolean | string>;

  @IsOptional()
  @IsBoolean()
  applyToExisting?: boolean;
}
