import { IsEnum, IsOptional, IsString } from 'class-validator';

export class AnalyticsQueryDto {
  @IsOptional()
  @IsEnum(['7d', '30d', '90d', '12m', 'custom'])
  range?: '7d' | '30d' | '90d' | '12m' | 'custom' = '30d';

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;
}
