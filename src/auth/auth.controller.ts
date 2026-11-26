import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  GoogleSignInDto,
  LoginDto,
  SignupDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { clearAuthCookie, setAuthCookie } from '../common/auth-cookie';
import type { JwtPayload } from '../common/jwt-payload';
import type { PublicUser } from '../users/user.entity';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('signup')
  async signup(
    @Body() dto: SignupDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicUser> {
    const { user, token } = await this.authService.signup(dto);
    setAuthCookie(res, token, this.isProduction);
    res.setHeader('X-Auth-Token', token);
    return user;
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicUser> {
    const { user, token } = await this.authService.login(dto);
    setAuthCookie(res, token, this.isProduction);
    res.setHeader('X-Auth-Token', token);
    return user;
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
