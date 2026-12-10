import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../common/email.service';
import { toPublicUser, type PublicUser, type User } from '../users/user.entity';
import type { JwtPayload } from '../common/jwt-payload';
import type { RegisterCompanyDto } from './dto/auth.dto';

const BCRYPT_ROUNDS = 10;
const TRIAL_DAYS = 14;
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]![0]!;
  const last = parts.length > 1 ? parts[parts.length - 1]![0]! : '';
  return (first + last).toUpperCase();
}

function validateAndSanitizeLogo(logo?: string): string | null {
  if (!logo || !logo.trim()) return null;
  const trimmed = logo.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  const match = trimmed.match(
    /^data:image\/(png|jpeg|jpg|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i,
  );
  if (!match) {
    throw new BadRequestException(
      'Company logo must be a PNG, JPG, or SVG image.',
    );
  }
  const base64Data = match[2]!;
  const byteLength = Buffer.byteLength(base64Data, 'base64');
  if (byteLength > MAX_LOGO_BYTES) {
    throw new BadRequestException('Company logo must be 2 MB or smaller.');
  }
  return trimmed;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private googleClient: OAuth2Client | null = null;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
  ) {}

  private getGoogleClient(): OAuth2Client {
    if (!this.googleClient) {
      const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
      if (!clientId) {
        throw new UnauthorizedException(
          'Google Sign-In is not configured on this server (GOOGLE_CLIENT_ID missing).',
        );
      }
      this.googleClient = new OAuth2Client(clientId);
    }
    return this.googleClient;
  }

  async signup(params: {
    fullName: string;
    email: string;
    password: string;
  }): Promise<{ user: PublicUser; token: string }> {
    if (await this.usersService.findByEmail(params.email)) {
      throw new ConflictException(
        'An account with this email already exists. Sign in instead.',
      );
    }

    const user = await this.usersService.create({
      email: params.email,
      password: params.password,
      name: params.fullName,
    });

    return this.issue(user, []);
  }

  /**
   * Atomic 6-step company registration: creates the admin User, Organization
   * (with leave policy, work week, payroll defaults, statutory details & trial
   * metadata), Owner Membership, Subscription, and AuditLog in a single
   * transaction so partial failures never leave orphan records.
   */
  async registerCompany(dto: RegisterCompanyDto): Promise<{
    user: PublicUser;
    organization: Record<string, unknown>;
    token: string;
    redirect: string;
  }> {
    if (!dto.acceptedTerms) {
      throw new BadRequestException(
        'Please accept the Terms of Service and Privacy Policy.',
      );
    }

    const email = dto.email.trim().toLowerCase();
    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictException(
        'An account with this email already exists. Sign in instead.',
      );
    }

    const otpRequired =
      this.configService.get<string>('EMAIL_OTP_REQUIRED') === 'true';
    if (otpRequired) {
      const verifiedOtp = await this.prisma.emailOtp.findFirst({
        where: {
          email,
          verifiedAt: { not: null },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!verifiedOtp) {
        throw new BadRequestException(
          'Please verify your email address with the OTP code before continuing.',
        );
      }
    }

    const sanitizedLogo = validateAndSanitizeLogo(dto.logo);
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const fullName = dto.fullName.trim();
    const designation = dto.designation.trim();
    const phone = dto.phone.trim();

    const displayName = (dto.brandName?.trim() || dto.legalName.trim()).trim();
    const legalName = dto.legalName.trim();
    const idSuffix = randomUUID().slice(0, 8);
    const orgId = `org-${idSuffix}`;
    const userId = `usr-${randomUUID().slice(0, 8)}`;
    const memId = `mem-${randomUUID().slice(0, 8)}`;
    const baseSlug = displayName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = `${baseSlug || 'company'}-${idSuffix}`;

    const now = new Date();
    const trialEndsAt = new Date(
      now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000,
    );
    const planKey = dto.planId ?? 'silver';

    const formattedAddress = [
      dto.addressLine1.trim(),
      dto.addressLine2?.trim(),
      dto.city.trim(),
      dto.state.trim(),
      dto.pinCode.trim(),
      dto.country?.trim() || 'India',
    ]
      .filter(Boolean)
      .join(', ');

    const departments = (dto.departments ?? [])
      .map((d) => d.trim())
      .filter(Boolean);
    const designations = (dto.designations ?? [])
      .map((d) => d.trim())
      .filter(Boolean);
    if (!designations.includes(designation)) {
      designations.unshift(designation);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          id: userId,
          email,
          passwordHash,
          requiresPasswordReset: false,
          name: fullName,
          avatarInitials: initialsOf(fullName),
          phone,
          designation,
        },
      });

      const createdOrg = await tx.organization.create({
        data: {
          id: orgId,
          name: displayName,
          legalName,
          brandName: dto.brandName?.trim() || null,
          slug,
          logo: sanitizedLogo,
          address: formattedAddress,
          addressLine1: dto.addressLine1.trim(),
          addressLine2: dto.addressLine2?.trim() || null,
          city: dto.city.trim(),
          state: dto.state.trim(),
          pinCode: dto.pinCode.trim(),
          country: dto.country?.trim() || 'India',
          workLocations: dto.workLocations?.length
            ? (dto.workLocations as unknown as object[])
            : [
                {
                  name: 'Headquarters',
                  addressLine1: dto.addressLine1.trim(),
                  addressLine2: dto.addressLine2?.trim() || '',
                  city: dto.city.trim(),
                  state: dto.state.trim(),
                  pinCode: dto.pinCode.trim(),
                  country: dto.country?.trim() || 'India',
                },
              ],
          industry: dto.industry.trim(),
          companyType: dto.companyType.trim(),
          size: dto.companySize.trim(),
          yearEstablished: dto.yearEstablished ?? null,
          website: dto.website?.trim() || null,
          companyEmail: dto.companyEmail.trim().toLowerCase(),
          companyPhone: dto.companyPhone.trim(),
          ownerId: userId,
          adminName: fullName,
          adminEmail: email,
          adminPhone: phone,
          panNumber: dto.panNumber?.trim().toUpperCase() || null,
          gstNumber: dto.gstNumber?.trim().toUpperCase() || null,
          cinNumber: dto.cinNumber?.trim().toUpperCase() || null,
          tanNumber: dto.tanNumber?.trim().toUpperCase() || null,
          pfNumber: dto.pfNumber?.trim() || null,
          esiNumber: dto.esiNumber?.trim() || null,
          ptNumber: dto.ptNumber?.trim() || null,
          currentEmployees: dto.currentEmployees,
          expectedEmployees12m: dto.expectedEmployees12m ?? null,
          departmentCount: dto.departmentCount ?? departments.length,
          employmentTypes: dto.employmentTypes ?? ['Full-time'],
          departments,
          designations,
          workingDays: dto.workingDays?.length
            ? dto.workingDays
            : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
          attendanceWorkingHours: dto.standardDailyHours ?? 8,
          timeZone: dto.timeZone?.trim() || 'Asia/Kolkata',
          financialYearStart: dto.financialYearStart?.trim() || 'April',
          currency: dto.currency?.trim() || 'INR',
          attendanceMethods: dto.attendanceMethods ?? ['Web check-in'],
          leaveNotificationEmail: dto.companyEmail.trim().toLowerCase(),
          leaveAnnualDays: dto.leaveAnnualDays ?? 25,
          leaveSickDays: dto.leaveSickDays ?? 10,
          leavePersonalDays: dto.leavePersonalDays ?? 5,
          payCycleType: dto.payCycleType ?? 'FIXED',
          payCycleFixedDay: dto.payCycleFixedDay ?? 1,
          pfApplicable: dto.pfApplicable ?? false,
          esiApplicable: dto.esiApplicable ?? false,
          ptApplicable: dto.ptApplicable ?? false,
          tdsApplicable: dto.tdsApplicable ?? false,
          enabledModules: dto.enabledModules ?? [
            'Core HR',
            'Attendance',
            'Leave',
            'Payroll',
          ],
          currentHrTool: dto.currentHrTool?.trim() || null,
          mainGoal: dto.mainGoal?.trim() || null,
          referralSource: dto.referralSource?.trim() || null,
          optOutEmail: dto.optInUpdates === false,
          optOutWhatsApp: dto.optInUpdates === false,
          status: 'trial',
          plan: planKey,
          planId: planKey,
          trialStartsAt: now,
          trialEndsAt,
          onboardingCompleted: false,
          onboardingChecklistDismissed: false,
          source: 'self-signup',
        },
      });

      const createdMem = await tx.membership.create({
        data: {
          id: memId,
          userId,
          organizationId: orgId,
          jobTitle: designation,
          permissions: ['*'],
        },
      });

      await tx.subscription.create({
        data: {
          id: `sub-${orgId}`,
          companyId: orgId,
          planKey,
          billingCycle: 'monthly',
          startDate: now,
          endDate: trialEndsAt,
          status: 'trialing',
          autoRenew: true,
          graceDays: 7,
          amount: 0,
          discount: 0,
        },
      });

      await tx.auditLog.create({
        data: {
          id: `aud-${randomUUID().slice(0, 8)}`,
          organizationId: orgId,
          userId,
          userEmail: email,
          action: 'CREATE',
          resource: 'Organization',
          resourceId: orgId,
          result: 'ALLOW',
          details: JSON.stringify({
            source: 'self-signup',
            plan: planKey,
            companyName: displayName,
          }),
        },
      });

      return { createdUser, createdOrg, createdMem };
    });

    const memberships = [
      {
        ...result.createdMem,
        organizationName: result.createdOrg.name,
        organizationStatus: result.createdOrg.status ?? 'trial',
        plan: result.createdOrg.plan ?? planKey,
        trialEndsAt: result.createdOrg.trialEndsAt ?? trialEndsAt,
        onboardingCompleted: result.createdOrg.onboardingCompleted ?? false,
        onboardingChecklistDismissed:
          result.createdOrg.onboardingChecklistDismissed ?? false,
      },
    ];

    const issued = await this.issue(result.createdUser as User, memberships);

    const frontendUrl =
      this.configService.get<string>('FRONTEND_URL') || 'http://localhost:5173';
    void this.emailService.sendWelcomeEmail(
      email,
      fullName,
      displayName,
      `${frontendUrl}/dashboard`,
    );

    return {
      user: issued.user,
      organization: result.createdOrg,
      token: issued.token,
      redirect: '/dashboard',
    };
  }

  async sendEmailOtp(
    emailRaw: string,
    name?: string,
  ): Promise<{ sent: boolean; otpRequired: boolean; message: string }> {
    const email = emailRaw.trim().toLowerCase();
    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictException(
        'An account with this email already exists. Sign in instead.',
      );
    }

    const code = String(randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await this.prisma.emailOtp.create({
      data: {
        id: `otp-${randomUUID().slice(0, 8)}`,
        email,
        codeHash: hashToken(code),
        expiresAt,
      },
    });

    const sent = await this.emailService.sendOtpEmail(
      email,
      name?.trim() || '',
      code,
    );
    const otpRequired =
      this.configService.get<string>('EMAIL_OTP_REQUIRED') === 'true';

    if (!sent && process.env.NODE_ENV !== 'production') {
      this.logger.log(`[DEV OTP] Verification code for ${email}: ${code}`);
    }

    return {
      sent,
      otpRequired,
      message: sent
        ? 'Verification code sent to your work email.'
        : 'Email provider is not configured on this server — you can continue without OTP verification.',
    };
  }

  async verifyEmailOtp(
    emailRaw: string,
    code: string,
  ): Promise<{ verified: boolean }> {
    const email = emailRaw.trim().toLowerCase();
    const record = await this.prisma.emailOtp.findFirst({
      where: { email },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt < new Date()) {
      throw new BadRequestException(
        'Verification code expired. Please request a new code.',
      );
    }

    if (record.attempts >= 5) {
      throw new BadRequestException(
        'Too many invalid attempts. Please request a new code.',
      );
    }

    if (record.codeHash !== hashToken(code.trim())) {
      await this.prisma.emailOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid verification code.');
    }

    await this.prisma.emailOtp.update({
      where: { id: record.id },
      data: { verifiedAt: new Date() },
    });

    return { verified: true };
  }

  async login(params: {
    email: string;
    password: string;
    rememberMe?: boolean;
  }): Promise<{
    user: PublicUser;
    token: string;
  }> {
    const user = await this.usersService.findByEmail(params.email);

    if (!user) {
      const platformUser = await this.prisma.platformUser.findUnique({
        where: { email: params.email.trim().toLowerCase() },
      });
      if (platformUser) {
        throw new UnauthorizedException(
          'Platform administrators cannot sign in through the tenant portal. Please use /superadmin/login.',
        );
      }
    }

    // Generic message for unknown email or wrong password — never reveal whether an email exists.
    const ok = user
      ? await this.usersService.verifyPassword(user, params.password)
      : false;
    if (!user || !ok) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const memberships = await this.usersService.getMemberships(user.id);

    if (memberships.length > 0) {
      const orgIds = memberships.map((m) => m.organizationId);
      const orgs = await this.prisma.organization.findMany({
        where: { id: { in: orgIds } },
        select: { id: true, status: true },
      });
      const allInactive =
        orgs.length > 0 &&
        orgs.every((o) =>
          ['suspended', 'inactive', 'deleted'].includes(o.status ?? 'active'),
        );
      if (allInactive) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          code: 'WORKSPACE_INACTIVE',
          message: 'Your workspace is inactive. Contact support.',
        });
      }
    }

    return this.issue(user, memberships, params.rememberMe ? '30d' : undefined);
  }

  async forgotPassword(
    emailRaw: string,
  ): Promise<{ ok: true; message: string }> {
    const email = emailRaw.trim().toLowerCase();
    const user = await this.usersService.findByEmail(email);

    if (user) {
      const rawToken = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await this.prisma.passwordResetToken.create({
        data: {
          id: `prt-${randomUUID().slice(0, 8)}`,
          userId: user.id,
          email,
          tokenHash: hashToken(rawToken),
          expiresAt,
        },
      });

      const frontendUrl =
        this.configService.get<string>('FRONTEND_URL') ||
        'http://localhost:5173';
      const resetUrl = `${frontendUrl}/reset-password?token=${rawToken}`;
      const sent = await this.emailService.sendPasswordResetEmail(
        email,
        user.name,
        resetUrl,
      );

      if (!sent && process.env.NODE_ENV !== 'production') {
        this.logger.log(`[DEV RESET LINK] ${email}: ${resetUrl}`);
      }
    }

    return {
      ok: true,
      message:
        'If an account exists with that email, we sent a password reset link.',
    };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ ok: true }> {
    const tokenHash = hashToken(token.trim());
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException(
        'This password reset link is invalid or has expired.',
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          requiresPasswordReset: false,
        },
      });
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });
    });

    return { ok: true };
  }

  async signInWithGoogle(params: { credential: string }): Promise<{
    user: PublicUser;
    token: string;
  }> {
    const client = this.getGoogleClient();
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');

    let payload;
    try {
      const ticket = await client.verifyIdToken({
        idToken: params.credential,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException(
        'Could not verify your Google sign-in token.',
      );
    }

    if (!payload?.email || !payload.email_verified) {
      throw new UnauthorizedException(
        'Your Google account has no verified email address.',
      );
    }

    let user = await this.usersService.findByEmail(payload.email);
    if (!user) {
      user = await this.usersService.create({
        email: payload.email,
        password: null,
        name: payload.name ?? payload.email.split('@')[0]!,
      });
    }

    const memberships = await this.usersService.getMemberships(user.id);
    return this.issue(user, memberships);
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Your account no longer exists.');
    }

    if (!user.passwordHash) {
      throw new BadRequestException(
        'This account signs in with Google and has no password to change.',
      );
    }

    const ok = await this.usersService.verifyPassword(user, currentPassword);
    if (!ok) {
      throw new UnauthorizedException('Your current password is not correct.');
    }

    await this.usersService.updatePassword(userId, newPassword);
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Your account no longer exists.');
    }
    const memberships = await this.usersService.getMemberships(user.id);
    return toPublicUser(user, memberships);
  }

  async issueFor(user: User): Promise<{ user: PublicUser; token: string }> {
    const memberships = await this.usersService.getMemberships(user.id);

    if (memberships.length > 0) {
      const orgIds = memberships.map((m) => m.organizationId);
      const orgs = await this.prisma.organization.findMany({
        where: { id: { in: orgIds } },
        select: { id: true, status: true },
      });
      const allInactive =
        orgs.length > 0 &&
        orgs.every((o) =>
          ['suspended', 'inactive', 'deleted'].includes(o.status ?? 'active'),
        );
      if (allInactive) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          code: 'WORKSPACE_INACTIVE',
          message: 'Your workspace is inactive. Contact support.',
        });
      }
    }

    return this.issue(user, memberships);
  }

  private async issue(
    user: User,
    memberships: any[],
    expiresIn?: string,
  ): Promise<{ user: PublicUser; token: string }> {
    const payload: JwtPayload = {
      sub: user.id,
    };

    return {
      user: toPublicUser(user, memberships),
      token: await this.jwtService.signAsync(
        payload,
        expiresIn ? { expiresIn: expiresIn as never } : undefined,
      ),
    };
  }
}
