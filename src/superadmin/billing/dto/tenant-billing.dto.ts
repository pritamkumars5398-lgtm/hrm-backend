import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class RequestUpgradeDto {
  @IsNotEmpty()
  @IsString()
  targetPlan!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class RequestRenewalDto {
  @IsOptional()
  @IsString()
  notes?: string;
}
