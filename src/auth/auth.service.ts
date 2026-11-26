import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { toPublicUser, type PublicUser, type User } from '../users/user.entity';
import type { JwtPayload } from '../common/jwt-payload';

@Injectable()
export class AuthService {
  private googleClient: OAuth2Client | null = null;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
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
      throw new ConflictException('An account with this email already exists.');
    }

    const user = await this.usersService.create({
      email: params.email,
      password: params.password,
      name: params.fullName,
    });

    return this.issue(user, []);
  }

  async login(params: { email: string; password: string }): Promise<{
    user: PublicUser;
    token: string;
  }> {
    const user = await this.usersService.findByEmail(params.email);

    if (!user) {
      // Check if a platform administrator is mistakenly attempting to log in here
      const platformUser = await this.prisma.platformUser.findUnique({
        where: { email: params.email.trim().toLowerCase() },
      });
      if (platformUser) {
        throw new UnauthorizedException(
          'Platform administrators cannot sign in through the tenant portal. Please use /superadmin/login.',
        );
      }
    }

    // Identical response for an unknown email and a wrong password — telling them
    // apart is an account-enumeration leak.
    const ok = user
      ? await this.usersService.verifyPassword(user, params.password)
      : false;
    if (!user || !ok) {
      throw new UnauthorizedException(
        'That email and password combination does not match an account.',
      );
    }

    const memberships = await this.usersService.getMemberships(user.id);

    if (memberships.length > 0) {
      const orgIds = memberships.map((m) => m.organizationId);
      const orgs = await this.prisma.organization.findMany({
        where: { id: { in: orgIds } },
        select: { id: true, status: true },
      });
      const allSuspended =
        orgs.length > 0 && orgs.every((o) => o.status === 'suspended');
      if (allSuspended) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          code: 'ACCOUNT_SUSPENDED',
          message:
            'Your organization account has been suspended by the platform administrator. Please contact support.',
        });
      }
    }

    return this.issue(user, memberships);
  }

  /**
   * Verifies a signed Google id_token (from the GIS SDK) against Google's
   * public JWKS. Only after the signature is valid and the audience matches our
   * client ID do we trust the email and name inside it.
   *
   * Never accept a plain email/name from the client — anyone could claim any
   * address without this proof step.
   */
  async signInWithGoogle(params: { credential: string }): Promise<{
    user: PublicUser;
    token: string;
  }> {
    let email: string;
    let name: string;

    try {
      const client = this.getGoogleClient();
      const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
      const ticket = await client.verifyIdToken({
        idToken: params.credential,
        audience: clientId,
      });

      const payload = ticket.getPayload();
      if (!payload?.email) {
        throw new Error('Token payload missing email.');
      }

      email = payload.email;
      const atParts = payload.email.split('@');
      name = payload.name ?? (atParts.length > 0 ? atParts[0] : payload.email);
    } catch (err) {
      // Re-throw NestJS HTTP exceptions (e.g. missing client ID) as-is
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException(
        'Google sign-in failed — the token could not be verified.',
      );
    }

    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      const memberships = await this.usersService.getMemberships(existing.id);
      return this.issue(existing, memberships);
    }

    const user = await this.usersService.create({
      email,
      // A Google-only account has no local password.
      password: null,
      name,
    });

    return this.issue(user, []);
  }

  /**
   * Requires the current password even though the caller is already signed in:
   * it stops someone who walked up to an unlocked laptop from silently taking
   * the account over.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user)
      throw new UnauthorizedException('Your account no longer exists.');

    // A Google-only account has no local password to verify against.
    if (!user.passwordHash) {
      throw new BadRequestException(
        'This account signs in with Google and has no password to change.',
      );
    }

    const ok = await this.usersService.verifyPassword(user, currentPassword);
    if (!ok)
      throw new UnauthorizedException('Your current password is not correct.');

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

  /** Re-issues the token after the org is created, so the JWT carries the new organizationId. */
  async issueFor(user: User): Promise<{ user: PublicUser; token: string }> {
    const memberships = await this.usersService.getMemberships(user.id);

    if (memberships.length > 0) {
      const orgIds = memberships.map((m) => m.organizationId);
      const orgs = await this.prisma.organization.findMany({
        where: { id: { in: orgIds } },
        select: { id: true, status: true },
      });
      const allSuspended =
        orgs.length > 0 && orgs.every((o) => o.status === 'suspended');
      if (allSuspended) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          code: 'ACCOUNT_SUSPENDED',
          message:
            'Your organization account has been suspended by the platform administrator. Please contact support.',
        });
      }
    }

    return this.issue(user, memberships);
  }

  private async issue(
    user: User,
    memberships: any[],
  ): Promise<{ user: PublicUser; token: string }> {
    const payload: JwtPayload = {
      sub: user.id,
    };

    return {
      user: toPublicUser(user, memberships),
      token: await this.jwtService.signAsync(payload),
    };
  }
}
