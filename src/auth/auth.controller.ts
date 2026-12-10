import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  GoogleSignInDto,
  LoginDto,
  RegisterCompanyDto,
  ResetPasswordDto,
  SendOtpDto,
  SignupDto,
  VerifyOtpDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { clearAuthCookie, setAuthCookie } from '../common/auth-cookie';
import { enforceRateLimit } from '../common/rate-limiter';
import type { JwtPayload } from '../common/jwt-payload';
import type { PublicUser } from '../users/user.entity';

function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0]!.trim();
  }
  return req.ip || 'unknown';
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('signup')
  async signup(
    @Body() dto: SignupDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicUser> {
    enforceRateLimit(`signup:${clientIp(req)}`, 10, 10 * 60 * 1000);
    const { user, token } = await this.authService.signup(dto);
    setAuthCookie(res, token, this.isProduction);
    res.setHeader('X-Auth-Token', token);
    return user;
  }

  @Post('register')
  async register(
    @Body() dto: RegisterCompanyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    enforceRateLimit(`register:${clientIp(req)}`, 8, 10 * 60 * 1000);
    const { user, organization, token, redirect } =
      await this.authService.registerCompany(dto);
    setAuthCookie(res, token, this.isProduction);
    res.setHeader('X-Auth-Token', token);
    return { user, organization, redirect };
  }

  @Post('send-otp')
  @HttpCode(200)
  sendOtp(@Body() dto: SendOtpDto, @Req() req: Request) {
    enforceRateLimit(
      `otp-send:${clientIp(req)}:${dto.email.trim().toLowerCase()}`,
      5,
      10 * 60 * 1000,
    );
    return this.authService.sendEmailOtp(dto.email, dto.name);
  }

  @Post('verify-otp')
  @HttpCode(200)
  verifyOtp(@Body() dto: VerifyOtpDto, @Req() req: Request) {
    enforceRateLimit(
      `otp-verify:${clientIp(req)}:${dto.email.trim().toLowerCase()}`,
      10,
      10 * 60 * 1000,
    );
    return this.authService.verifyEmailOtp(dto.email, dto.code);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicUser> {
    enforceRateLimit(
      `login:${clientIp(req)}:${dto.email.trim().toLowerCase()}`,
      15,
      5 * 60 * 1000,
    );
    const { user, token } = await this.authService.login(dto);
    setAuthCookie(res, token, this.isProduction);
    res.setHeader('X-Auth-Token', token);
    return user;
  }

  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    enforceRateLimit(
      `forgot:${clientIp(req)}:${dto.email.trim().toLowerCase()}`,
      5,
      10 * 60 * 1000,
    );
    return this.authService.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @HttpCode(200)
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    enforceRateLimit(`reset:${clientIp(req)}`, 10, 10 * 60 * 1000);
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  @Post('google')
  @HttpCode(200)
  async google(
    @Body() dto: GoogleSignInDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicUser> {
    const { user, token } = await this.authService.signInWithGoogle({
      credential: dto.credential,
    });
    setAuthCookie(res, token, this.isProduction);
    res.setHeader('X-Auth-Token', token);
    return user;
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response): { ok: true } {
    clearAuthCookie(res, this.isProduction);
    return { ok: true };
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async changePassword(
    @CurrentUser() payload: JwtPayload,
    @Body() dto: ChangePasswordDto,
  ): Promise<{ ok: true }> {
    await this.authService.changePassword(
      payload.sub,
      dto.currentPassword,
      dto.newPassword,
    );
    return { ok: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() payload: JwtPayload): Promise<PublicUser> {
    return this.authService.me(payload.sub);
  }

  private get isProduction(): boolean {
    return this.configService.get<string>('NODE_ENV') === 'production';
  }
}
