import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class ExtendSubscriptionDto {
  @IsInt()
  @Min(1, { message: 'Extension days must be at least 1 day' })
  days: number;

  @IsString()
  @IsNotEmpty({ message: 'A reason for subscription extension is required' })
  reason: string;
}

export class ChangePlanDto {
  @IsString()
  @IsNotEmpty({ message: 'New plan key is required' })
  newPlanKey: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class CancelSubscriptionDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class RecordPaymentDto {
  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'Payment amount cannot be negative' })
  amount?: number;

  @IsOptional()
  @IsString()
  method?: string; // UPI | CARD | NETBANKING | MANUAL

  @IsOptional()
  @IsString()
  reference?: string;
}

export class SubscriptionQueryDto {
  @IsOptional()
  @IsString()
  tab?: string; // all | active | trial | expiring | grace | expired | cancelled

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  plan?: string;

  @IsOptional()
  @IsString()
  planKey?: string;

  @IsOptional()
  @IsString()
  cycle?: string;

  @IsOptional()
  @IsString()
  billingCycle?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  page?: number;

  @IsOptional()
  limit?: number;
}
