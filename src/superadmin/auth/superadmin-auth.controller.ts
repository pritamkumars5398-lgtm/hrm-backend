import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SuperAdminAuthService } from './superadmin-auth.service';
import {
  SuperAdminForgotPasswordDto,
  SuperAdminLoginDto,
  SuperAdminResetPasswordDto,
} from './dto/superadmin-auth.dto';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import type { SuperAdminRequest } from '../guards/platform-auth.guard';
import { CurrentPlatformUser } from '../guards/platform-roles.decorator';
import type { SuperAdminJwtPayload } from './superadmin-jwt.payload';

function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

@Controller(['api/superadmin/auth', 'superadmin/auth'])
export class SuperAdminAuthController {
  constructor(private readonly authService: SuperAdminAuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: SuperAdminLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = extractClientIp(req);
    return this.authService.login(dto, res, ip);
  }

  @Post('verify-2fa')
  @HttpCode(HttpStatus.OK)
  async verify2FA(
    @Body() dto: { tempToken: string; code: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = extractClientIp(req);
    return this.authService.verify2FALogin(dto.tempToken, dto.code, res, ip);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() req: SuperAdminRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = extractClientIp(req);
    return this.authService.logout(res, req.platformUser, ip);
  }

  @Get('me')
  @UseGuards(PlatformAuthGuard)
  async me(@CurrentPlatformUser() user: SuperAdminJwtPayload) {
    return this.authService.me(user.sub);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(
    @Body() dto: SuperAdminForgotPasswordDto,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.authService.forgotPassword(dto, ip);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Body() dto: SuperAdminResetPasswordDto,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    return this.authService.resetPassword(dto, ip);
  }
}
