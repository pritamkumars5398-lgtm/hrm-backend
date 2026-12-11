import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { Role, User } from './user.entity';

const BCRYPT_ROUNDS = 10;

/** Matches the frontend's seeded demo accounts so both halves demo identically (§9). */
const DEMO_PASSWORD = 'demo1234';
const SEED_USERS = [
  {
    id: 'usr-1',
    email: 'hr@demo.com',
    name: 'Marta Lindqvist',
    avatarInitials: 'ML',
  },
  {
    id: 'usr-2',
    email: 'owner@demo.com',
    name: 'Priya Nair',
    avatarInitials: 'PN',
  },
  {
    id: 'usr-3',
    email: 'manager@demo.com',
    name: 'Samuel Okafor',
    avatarInitials: 'SO',
  },
  {
    id: 'usr-4',
    email: 'employee@demo.com',
    name: 'Amit Patel',
    avatarInitials: 'AP',
  },
] as const;

const SEED_MEMBERSHIPS = [
  {
    id: 'mem-1',
    userId: 'usr-1',
    organizationId: 'org-alderway',
    jobTitle: 'HR Manager',
    permissions: [
      'employees.*',
      'attendance.*',
      'leave.*',
      'documents.*',
      'reports.view',
      'team.invite',
    ],
  },
  {
    id: 'mem-2',
    userId: 'usr-2',
    organizationId: 'org-alderway',
    jobTitle: 'Founder & CEO',
    permissions: ['*'],
  },
  {
    id: 'mem-3',
    userId: 'usr-3',
    organizationId: 'org-alderway',
    jobTitle: 'Engineering Manager',
    permissions: [
      'attendance.view',
      'leave.approve',
      'performance.view',
      'documents.view',
    ],
  },
  {
    id: 'mem-4',
    userId: 'usr-4',
    organizationId: 'org-alderway',
    jobTitle: 'Software Engineer',
    permissions: ['documents.view'],
  },
] as const;

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Idempotent seeding on a fixed id: restarting the server re-asserts the demo
   * accounts without duplicating them or clobbering real data.
   *
   * Uses findUnique + create/update rather than `upsert`: Prisma implements
   * `upsert` on MongoDB with a transaction, which requires the deployment to be
   * a replica set. A standalone mongod (a common local/dev setup) would throw
   * "Transactions are not supported by this deployment" and abort app startup.
   */
  async onModuleInit(): Promise<void> {
    if (process.env.VERCEL) return;
    // Seeding must never take the whole app down: if the database is briefly
    // unreachable at boot (e.g. a DNS/Atlas blip), log and carry on so the
    // server still binds its port. Prisma reconnects per-request afterwards, and
    // a later restart re-asserts the seed. Aborting here is what previously
    // turned a transient DB hiccup into a hard ERR_CONNECTION_REFUSED.
    try {
      const passwordHash = await bcrypt.hash(DEMO_PASSWORD, BCRYPT_ROUNDS);

      for (const seed of SEED_USERS) {
        const existing = await this.prisma.user
          .findUnique({ where: { id: seed.id } })
          .catch(() => null);
        if (!existing) {
          await this.prisma.user
            .create({ data: { ...seed, passwordHash } })
            .catch((err) => {
              if (
                !String(err).includes('replica set') &&
                !String(err).includes('P2031')
              ) {
                throw err;
              }
            });
        }
      }

      for (const mem of SEED_MEMBERSHIPS) {
        const existing = await this.prisma.membership
          .findUnique({ where: { id: mem.id } })
          .catch(() => null);
        if (existing) {
          // Re-assert permissions so preset changes land on restart.
          await this.prisma.membership
            .update({
              where: { id: mem.id },
              data: { permissions: [...mem.permissions] },
            })
            .catch((err) => {
              if (
                !String(err).includes('replica set') &&
                !String(err).includes('P2031')
              ) {
                throw err;
              }
            });
        } else {
          await this.prisma.membership
            .create({
              data: { ...mem, permissions: [...mem.permissions] },
            })
            .catch((err) => {
              if (
                !String(err).includes('replica set') &&
                !String(err).includes('P2031')
              ) {
                throw err;
              }
            });
        }
      }

      const existingEmp4 = await this.prisma.employee
        .findFirst({
          where: { userId: 'usr-4', organizationId: 'org-alderway' },
        })
        .catch(() => null);
      if (!existingEmp4) {
        await this.prisma.employee
          .create({
            data: {
              id: 'emp-4',
              organizationId: 'org-alderway',
              userId: 'usr-4',
              firstName: 'Amit',
              lastName: 'Patel',
              employeeId: 'EMP-004',
              department: 'Engineering',
              jobTitle: 'Software Engineer',
              employmentType: 'Full-time',
              workLocation: 'Andheri East, Mumbai',
              contactNumber: '+91 98204 51120',
              startDate: new Date('2024-04-08T00:00:00Z'),
            },
          })
          .catch((err) => {
            if (
              !String(err).includes('replica set') &&
              !String(err).includes('P2031')
            ) {
              throw err;
            }
          });
      }

      this.logger.log(
        `Seeded ${SEED_USERS.length} demo accounts and memberships`,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes('replica set') && !msg.includes('P2031')) {
        this.logger.error(
          'Skipped demo seeding — check MONGO_URI / network.',
          msg,
        );
      }
    }
  }

  async findById(id: string): Promise<User | null> {
    try {
      return await this.prisma.user.findUnique({
        where: { id },
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    try {
      return await this.prisma.user.findUnique({
        where: { email: this.normaliseEmail(email) },
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  /** Everyone belonging to one company. Never returns users from another org. */
  async findAllByOrganization(organizationId: string): Promise<any[]> {
    try {
      const memberships = await this.prisma.membership.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'asc' },
      });

      const userIds = memberships.map((m) => m.userId);
      const users = await this.prisma.user.findMany({
        where: { id: { in: userIds } },
      });

      return memberships.map((m) => {
        const u = users.find((user) => user.id === m.userId)!;
        return {
          ...u,
          jobTitle: m.jobTitle,
          permissions: m.permissions,
          membershipId: m.id,
          organizationId: m.organizationId,
        };
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  async create(params: {
    email: string;
    password: string | null;
    name: string;
    requiresPasswordReset?: boolean;
  }): Promise<User> {
    try {
      return await this.prisma.user.create({
        data: {
          id: `usr-${randomUUID().slice(0, 8)}`,
          email: this.normaliseEmail(params.email),
          passwordHash: params.password
            ? await bcrypt.hash(params.password, BCRYPT_ROUNDS)
            : '',
          requiresPasswordReset: params.requiresPasswordReset ?? false,
          name: params.name.trim(),
          avatarInitials: this.initialsOf(params.name),
        },
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  async verifyPassword(user: User, password: string): Promise<boolean> {
    // A Google-only account has no local password — it can never be matched by one.
    if (!user.passwordHash) return false;
    return bcrypt.compare(password, user.passwordHash);
  }

  /** Called when Company Details creates the org and makes this user its Owner. */
  async attachOrganization(
    userId: string,
    organizationId: string,
    jobTitle?: string,
  ): Promise<any> {
    try {
      return await this.prisma.membership.create({
        data: {
          id: `mem-${randomUUID().slice(0, 8)}`,
          userId,
          organizationId,
          jobTitle: jobTitle?.trim() || '',
          permissions: ['*'], // The Owner always holds every permission
        },
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  async getMemberships(userId: string) {
    try {
      const memberships = await this.prisma.membership.findMany({
        where: { userId },
      });

      if (memberships.length === 0) return [];

      const orgIds = memberships.map((m) => m.organizationId);
      const orgs = await this.prisma.organization.findMany({
        where: { id: { in: orgIds } },
        select: {
          id: true,
          name: true,
          status: true,
          plan: true,
          trialEndsAt: true,
          onboardingCompleted: true,
          onboardingChecklistDismissed: true,
        },
      });

      return memberships.map((m) => {
        const org = orgs.find((o) => o.id === m.organizationId);
        return {
          ...m,
          organizationName: org?.name ?? 'Unknown Company',
          organizationStatus: org?.status ?? 'active',
          plan: org?.plan ?? 'silver',
          trialEndsAt: org?.trialEndsAt ?? null,
          onboardingCompleted: org?.onboardingCompleted ?? false,
          onboardingChecklistDismissed: org?.onboardingChecklistDismissed ?? false,
        };
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  async updatePassword(userId: string, newPassword: string): Promise<void> {
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS),
          requiresPasswordReset: false,
        },
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  /**
   * Removes a person's access to ONE company only. In a multi-org world,
   * deleting the `User` (the old behaviour) would kill their login for every
   * other company they belong to — this deletes just the `Membership` row.
   */
  async removeMembership(
    userId: string,
    organizationId: string,
  ): Promise<void> {
    try {
      await this.prisma.membership.delete({
        where: { userId_organizationId: { userId, organizationId } },
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  /** Overwrites a membership's granular permission list wholesale — a revision,
   *  not a merge, matching how the invite form's role preset already works
   *  (pick a starting point, adjust individual keys, save the whole list). */
  async updateMembershipPermissions(
    membershipId: string,
    permissions: string[],
  ): Promise<void> {
    try {
      await this.prisma.membership.update({
        where: { id: membershipId },
        data: { permissions },
      });
    } catch (err) {
      PrismaService.rethrowDbError(err);
    }
  }

  private normaliseEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private initialsOf(fullName: string): string {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    const first = parts[0][0];
    const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
    return (first + last).toUpperCase();
  }
}
