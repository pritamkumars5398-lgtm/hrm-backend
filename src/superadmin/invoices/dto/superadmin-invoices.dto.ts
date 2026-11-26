import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class InvoiceItemDto {
  @IsString()
  description: string;

  @IsNumber()
  quantity: number;

  @IsNumber()
  unitPrice: number;

  @IsNumber()
  amount: number;
}

export class CreateInvoiceDto {
  @IsString()
  companyId: string;

  @IsOptional()
  @IsString()
  subscriptionId?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items: InvoiceItemDto[];

  @IsNumber()
  subtotal: number;

  @IsOptional()
  @IsNumber()
  tax?: number; // 18% GST (auto-calculated if omitted)

  @IsOptional()
  @IsString()
  dueDate?: string; // ISO date string

  @IsOptional()
  @IsString()
  notes?: string;
}

export class MarkInvoicePaidDto {
  @IsIn(['UPI', 'CARD', 'BANK_TRANSFER', 'CASH', 'RAZORPAY', 'MANUAL'])
  method: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @IsString()
  paidAt?: string;

  @IsOptional()
  @IsBoolean()
  renewSubscription?: boolean;
}

export class RefundInvoiceDto {
  @IsNumber()
  amount: number;

  @IsString()
  reason: string;
}

export class QueryInvoicesDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  companyId?: string;

  @IsOptional()
  @IsString()
  method?: string;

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
  @Type(() => Number)
  @IsNumber()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number;
}
