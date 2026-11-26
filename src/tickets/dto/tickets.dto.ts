import { IsArray, IsIn, IsNumber, IsOptional, IsString } from 'class-validator';

export class TenantTicketAttachmentDto {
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

export class TenantCreateTicketDto {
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
  attachments?: TenantTicketAttachmentDto[];
}

export class TenantReplyTicketDto {
  @IsString()
  text: string;

  @IsOptional()
  @IsArray()
  attachments?: TenantTicketAttachmentDto[];
}
