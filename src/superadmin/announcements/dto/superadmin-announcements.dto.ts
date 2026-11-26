import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateAnnouncementDto {
  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsOptional()
  @IsEnum(['all', 'plan', 'selected'])
  audience?: 'all' | 'plan' | 'selected';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetPlans?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetCompanyIds?: string[];

  @IsOptional()
  @IsEnum(['banner', 'email', 'both'])
  delivery?: 'banner' | 'email' | 'both';

  @IsOptional()
  @IsEnum(['info', 'maintenance', 'new_feature', 'warning'])
  severity?: 'info' | 'maintenance' | 'new_feature' | 'warning';

  @IsOptional()
  @IsEnum(['draft', 'scheduled', 'live'])
  status?: 'draft' | 'scheduled' | 'live';

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;
}

export class UpdateAnnouncementDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsEnum(['all', 'plan', 'selected'])
  audience?: 'all' | 'plan' | 'selected';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetPlans?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetCompanyIds?: string[];

  @IsOptional()
  @IsEnum(['banner', 'email', 'both'])
  delivery?: 'banner' | 'email' | 'both';

  @IsOptional()
  @IsEnum(['info', 'maintenance', 'new_feature', 'warning'])
  severity?: 'info' | 'maintenance' | 'new_feature' | 'warning';

  @IsOptional()
  @IsEnum(['draft', 'scheduled', 'live', 'ended'])
  status?: 'draft' | 'scheduled' | 'live' | 'ended';

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;
}

export class AnnouncementQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  severity?: string;

  @IsOptional()
  @IsString()
  audience?: string;
}
