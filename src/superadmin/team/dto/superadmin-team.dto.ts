import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class InviteStaffDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEnum(['support', 'billing', 'platform_owner'])
  role!: 'support' | 'billing' | 'platform_owner';
}

export class UpdateStaffDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEnum(['support', 'billing', 'platform_owner'])
  role?: 'support' | 'billing' | 'platform_owner';

  @IsOptional()
  isActive?: boolean;
}

export class Verify2FADto {
  @IsString()
  @IsNotEmpty()
  code!: string;
}

export class Login2FADto {
  @IsString()
  @IsNotEmpty()
  tempToken!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;
}
