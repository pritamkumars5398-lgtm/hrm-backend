import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class UpdateReminderRuleDto {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsNumber()
  daysBefore?: number;

  @IsOptional()
  @IsArray()
  channels?: string[]; // ['email', 'whatsapp']

  @IsOptional()
  @IsString()
  templateId?: string;
}

export class UpdateTemplateDto {
  @IsOptional()
  @IsString()
  subject?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsString()
  whatsappTemplateName?: string;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsArray()
  variableMapping?: string[];

  @IsOptional()
  @IsString()
  @IsIn(['DRAFT', 'PENDING', 'APPROVED'])
  approvalStatus?: string;
}

export class SendTestMessageDto {
  @IsString()
  templateName: string;

  @IsString()
  @IsIn(['email', 'whatsapp'])
  channel: 'email' | 'whatsapp';

  @IsString()
  to: string; // email address or phone number

  @IsOptional()
  customVariables?: Record<string, string>;
}

export class SendManualReminderDto {
  @IsString()
  companyId: string;

  @IsString()
  @IsIn(['email', 'whatsapp', 'both'])
  channel: 'email' | 'whatsapp' | 'both';

  @IsString()
  templateName: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class BulkSendReminderDto {
  @IsArray()
  @IsString({ each: true })
  companyIds: string[];

  @IsString()
  @IsIn(['email', 'whatsapp', 'both'])
  channel: 'email' | 'whatsapp' | 'both';

  @IsString()
  templateName: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class MessageLogsQueryDto {
  @IsOptional()
  @IsString()
  channel?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  companyId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  page?: number | string;

  @IsOptional()
  limit?: number | string;
}
