import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateNotificationDto {
  @IsString()
  @MinLength(1, { message: 'Title is required' })
  title!: string;

  @IsString()
  @MinLength(1, { message: 'Body message is required' })
  body!: string;

  @IsOptional()
  @IsIn(['ANNOUNCEMENT', 'HOLIDAY', 'URGENT', 'POLICY', 'SYSTEM'])
  type?: 'ANNOUNCEMENT' | 'HOLIDAY' | 'URGENT' | 'POLICY' | 'SYSTEM';

  @IsOptional()
  @IsIn(['LOW', 'NORMAL', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

  @IsOptional()
  @IsString()
  icon?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  attachmentUrl?: string;

  @IsOptional()
  @IsString()
  holidayFrom?: string;

  @IsOptional()
  @IsString()
  holidayTo?: string;

  @IsOptional()
  @IsString()
  reopenDate?: string;

  @IsOptional()
  @IsBoolean()
  requiresAck?: boolean;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @IsOptional()
  @IsObject()
  audienceFilter?: {
    all?: boolean;
    department?: string;
    location?: string;
    employeeIds?: string[];
  };

  @IsOptional()
  @IsString()
  scheduledAt?: string;

  @IsOptional()
  @IsString()
  expiresAt?: string;
}
