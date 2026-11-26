import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';

export class TicketAttachmentDto {
  @IsString()
  name: string;

  @IsString()
  url: string;

  @IsNumber()
  size: number;

  @IsOptional()
  @IsString()
  mimeType?: string;
}

export class CreateTicketDto {
  @IsString()
  subject: string;

  @IsString()
  description: string;

  @IsOptional()
  @IsIn(['Billing', 'Technical', 'Account', 'Feature request', 'Other'])
  category?: string;

  @IsOptional()
  @IsIn(['low', 'medium', 'high', 'urgent'])
  priority?: string;

  @IsOptional()
  @IsArray()
  attachments?: TicketAttachmentDto[];
}

export class ReplyTicketDto {
  @IsString()
  text: string;

  @IsOptional()
  @IsBoolean()
  isInternalNote?: boolean;

  @IsOptional()
  @IsArray()
  attachments?: TicketAttachmentDto[];

  @IsOptional()
  @IsIn(['open', 'in_progress', 'waiting', 'resolved', 'closed'])
  status?: string;
}

export class UpdateTicketDto {
  @IsOptional()
  @IsIn(['open', 'in_progress', 'waiting', 'resolved', 'closed'])
  status?: string;

  @IsOptional()
  @IsIn(['low', 'medium', 'high', 'urgent'])
  priority?: string;

  @IsOptional()
  @IsIn(['Billing', 'Technical', 'Account', 'Feature request', 'Other'])
  category?: string;

  @IsOptional()
  @IsString()
  assigneeId?: string;

  @IsOptional()
  @IsString()
  assigneeName?: string;

  @IsOptional()
  @IsString()
  slaDue?: string;
}

export class QueryTicketsDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  priority?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  companyId?: string;

  @IsOptional()
  @IsString()
  assigneeId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number;
}
