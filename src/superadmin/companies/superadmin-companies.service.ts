import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_PLANS } from '../constants/plans.constant';
import {
  daysLeft,
  getSubscriptionState,
  resolvePlan,
} from '../helpers/subscription-helpers';
import { PlatformAuditService } from '../services/platform-audit.service';
import { SuperAdminCommunicationService } from '../communication/superadmin-communication.service';
import {
  CreateCompanyDto,
  ImpersonateCompanyDto,
  OverrideModuleDto,
  UpdateCompanyDto,
} from './dto/superadmin-companies.dto';
import { hasFeature } from '../helpers/subscription-helpers';

const BCRYPT_ROUNDS = 10;

export interface CompanyListQuery {
  search?: string;
  status?: string;
  plan?: string;
  industry?: string;
  subscriptionState?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

@Injectable()
export class SuperAdminCompaniesService {
  private readonly logger = new Logger(SuperAdminCompaniesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: PlatformAuditService,
    @Inject(forwardRef(() => SuperAdminCommunicationService))
    private readonly communicationService: SuperAdminCommunicationService,
  ) {}

  async listCompanies(query: CompanyListQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const where: any = {
      OR: [{ status: { not: 'deleted' } }, { status: null }],
    };

    if (query.status && query.status !== 'all') {
      where.status = query.status.toLowerCase();
    }

    if (query.plan && query.plan !== 'all') {
      where.plan = query.plan.toLowerCase();
    }

    if (query.industry && query.industry !== 'all') {
      where.industry = { contains: query.industry, mode: 'insensitive' };
    }

    if (query.search && query.search.trim()) {
      const term = query.search.trim();
      where.AND = [
        {
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { slug: { contains: term, mode: 'insensitive' } },
            { adminEmail: { contains: term, mode: 'insensitive' } },
            { gstNumber: { contains: term, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const [total, orgs] = await Promise.all([
      this.prisma.organization.count({ where }),
      this.prisma.organization.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const orgIds = orgs.map((o) => o.id);

    // Fetch subscriptions and employee counts
    const [subscriptions, employeeCounts] = await Promise.all([
      this.prisma.subscription.findMany({
        where: { companyId: { in: orgIds } },
      }),
      this.prisma.employee.groupBy({
        by: ['organizationId'],
        where: {
          organizationId: { in: orgIds },
          deletedAt: null,
        },
        _count: { _all: true },
      }),
    ]);

    const subMap = new Map(subscriptions.map((s) => [s.companyId, s]));
    const empCountMap = new Map(
      employeeCounts.map((ec) => [ec.organizationId, ec._count?._all || 0]),
    );

    const now = new Date();

    const companies = orgs.map((org) => {
      const sub = subMap.get(org.id);
      const planDef = resolvePlan(sub?.planKey || org.plan || 'silver');
      const employeeCount = empCountMap.get(org.id) || 0;
      const subEndDate = sub ? new Date(sub.endDate) : null;
      const daysRemaining = subEndDate ? daysLeft(subEndDate, now) : 0;
      const subState = sub
        ? getSubscriptionState(sub, now)
        : org.status || 'trial';

      return {
        id: org.id,
        name: org.name,
        slug: org.slug || org.id,
        logo: org.logo || null,
        industry: org.industry || 'Technology',
        size: org.size || '1-25',
        status: org.status || 'trial',
        plan: (sub?.planKey || org.plan || 'silver').toLowerCase(),
        adminName: org.adminName || 'Admin',
        adminEmail: org.adminEmail || 'admin@demo.com',
        adminPhone: org.adminPhone || null,
        employeeCount,
        employeeLimit: planDef.employeeLimit,
        subscriptionEndDate: subEndDate ? subEndDate.toISOString() : null,
        daysLeft: daysRemaining,
        subscriptionState: subState,
        lastActiveAt: org.lastActiveAt
          ? org.lastActiveAt.toISOString()
          : org.createdAt.toISOString(),
        createdAt: org.createdAt.toISOString(),
      };
    });

    return {
      companies,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async getStats() {
    const [total, active, trial, suspended, deleted] = await Promise.all([
      this.prisma.organization.count({
        where: { OR: [{ status: { not: 'deleted' } }, { status: null }] },
      }),
      this.prisma.organization.count({ where: { status: 'active' } }),
      this.prisma.organization.count({ where: { status: 'trial' } }),
      this.prisma.organization.count({
        where: { status: { in: ['suspended', 'inactive'] } },
      }),
      this.prisma.organization.count({ where: { status: 'deleted' } }),
    ]);

    return { total, active, trial, suspended, deleted };
  }

  async checkSlugAvailability(slug: string) {
    const cleanSlug = slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-');
    const existing = await this.prisma.organization.findUnique({
      where: { slug: cleanSlug },
    });
    return { available: !existing, slug: cleanSlug };
  }

  async checkEmailAvailability(email: string) {
    const cleanEmail = email.trim().toLowerCase();
    const [user, platformUser] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: cleanEmail } }),
      this.prisma.platformUser.findUnique({ where: { email: cleanEmail } }),
    ]);
    return { available: !user && !platformUser };
  }

  async createCompany(dto: CreateCompanyDto, actor: any, ip?: string) {
    const cleanSlug = dto.slug.trim().toLowerCase();
    const cleanEmail = dto.adminEmail.trim().toLowerCase();

    // Check slug uniqueness
    const existingSlug = await this.prisma.organization.findUnique({
      where: { slug: cleanSlug },
    });
    if (existingSlug) {
      throw new ConflictException(
        `Workspace slug '${cleanSlug}' is already taken.`,
      );
    }

    // Check email uniqueness
    const existingUser = await this.prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existingUser) {
      throw new ConflictException(
        `User with email '${cleanEmail}' already exists.`,
      );
    }

    const orgId = `org-${randomUUID().slice(0, 8)}`;
    const userId = `usr-${randomUUID().slice(0, 8)}`;
    const employeeId = `emp-${randomUUID().slice(0, 8)}`;
    const subId = `sub-${orgId}`;

    const tempPassword = randomBytes(12).toString('hex');
    const passwordHash = await bcrypt.hash(tempPassword, BCRYPT_ROUNDS);

    const now = new Date();
    const trialDays = dto.isTrial !== false ? dto.trialDays || 14 : 0;
    const durationDays =
      dto.isTrial !== false
        ? trialDays
        : dto.billingCycle === 'yearly'
          ? 365
          : 30;
    const endDate = new Date(
      now.getTime() + durationDays * 24 * 60 * 60 * 1000,
    );

    const planKey = (dto.planKey || 'silver').toLowerCase();
    const planDef =
      DEFAULT_PLANS.find((p) => p.key === planKey) || DEFAULT_PLANS[0];
    const amount =
      dto.amount !== undefined
        ? dto.amount
        : dto.billingCycle === 'yearly'
          ? planDef.yearlyPrice
          : planDef.monthlyPrice;

    const nameParts = dto.adminName.trim().split(/\s+/);
    const firstName = nameParts[0] || 'Admin';
    const lastName = nameParts.slice(1).join(' ') || 'User';

    // Atomic creation
    const [createdOrg, createdUser, createdSub] =
      await this.prisma.$transaction([
        this.prisma.organization.create({
          data: {
            id: orgId,
            name: dto.name.trim(),
            slug: cleanSlug,
            industry: dto.industry || 'Technology',
            size: dto.size || '1-25',
            country: dto.country || 'India',
            state: dto.state || 'Maharashtra',
            city: dto.city || 'Mumbai',
            address: dto.city
              ? `${dto.city}, ${dto.state || 'India'}`
              : 'Headquarters',
            ownerId: userId,
            gstNumber: dto.gstNumber || null,
            website: dto.website || null,
            logo: dto.logo || null,
            adminName: dto.adminName.trim(),
            adminEmail: cleanEmail,
            adminPhone: dto.adminPhone || null,
            plan: planKey,
            status: dto.isTrial !== false ? 'trial' : 'active',
            optOutEmail: dto.optOutEmail ?? false,
            optOutWhatsApp: dto.optOutWhatsApp ?? false,
            lastActiveAt: now,
          },
        }),
        this.prisma.user.create({
          data: {
            id: userId,
            email: cleanEmail,
            passwordHash,
            name: dto.adminName.trim(),
            avatarInitials:
              dto.adminName
                .split(' ')
                .map((p) => p[0])
                .slice(0, 2)
                .join('')
                .toUpperCase() || 'AD',
            requiresPasswordReset: true,
          },
        }),
        this.prisma.subscription.create({
          data: {
            id: subId,
            companyId: orgId,
            planKey,
            billingCycle: dto.billingCycle || 'monthly',
            startDate: now,
            endDate,
            status: dto.isTrial !== false ? 'trialing' : 'active',
            autoRenew: true,
            graceDays: 7,
            amount,
            discount: dto.discount || 0,
            history: [
              {
                action: 'created_by_platform_owner',
                planKey,
                actor: actor.email,
                createdAt: now.toISOString(),
              },
            ],
          },
        }),
        this.prisma.membership.create({
          data: {
            id: `mem-${randomUUID().slice(0, 8)}`,
            userId,
            organizationId: orgId,
            jobTitle: 'Company Administrator',
            permissions: ['*'],
          },
        }),
        this.prisma.employee.create({
          data: {
            id: employeeId,
            organizationId: orgId,
            userId,
            firstName,
            lastName,
            jobTitle: 'Company Administrator',
            department: 'Executive',
            employmentType: 'FULL_TIME',
            startDate: now,
            workLocation: 'Headquarters',
          },
        }),
      ]);

    // Audit log
    await this.auditService.logAudit({
      actor,
      action: 'company.create',
      companyId: orgId,
      ip,
      after: {
        orgId,
        name: dto.name,
        slug: cleanSlug,
        plan: planKey,
        adminEmail: cleanEmail,
      },
    });

    if (dto.sendInviteEmail) {
      this.logger.log(
        `[MOCK EMAIL DISPATCH] Admin Welcome & Invite sent to ${cleanEmail}:\n` +
          `Company: ${dto.name} (${cleanSlug})\n` +
          `Temporary Password: ${tempPassword}\n` +
          `Set-Password Link: https://hrm-smoky.vercel.app/reset-password`,
      );
    }

    // Dispatch welcome notification (Part 5)
    this.communicationService
      ?.sendEventMessage?.('welcome', orgId)
      .catch(() => {});

    return {
      organization: createdOrg,
      admin: {
        id: createdUser.id,
        email: createdUser.email,
        name: createdUser.name,
      },
      subscription: createdSub,
    };
  }

  async getCompanyDetail(id: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id },
    });

    if (!org) {
      throw new NotFoundException(`Company with ID '${id}' not found.`);
    }

    const [subscription, employeeCount, members, auditLogs] = await Promise.all(
      [
        this.prisma.subscription.findFirst({
          where: { companyId: id },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.employee.count({
          where: { organizationId: id, deletedAt: null },
        }),
        this.prisma.membership.findMany({
          where: { organizationId: id },
          take: 20,
        }),
        this.prisma.platformAuditLog.findMany({
          where: { companyId: id },
          orderBy: { createdAt: 'desc' },
          take: 15,
        }),
      ],
    );

    // Fetch users for members
    const userIds = members.map((m) => m.userId);
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, name: true, createdAt: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));

    const planDef = resolvePlan(subscription?.planKey || org.plan || 'silver');
    const now = new Date();
    const subEndDate = subscription ? new Date(subscription.endDate) : null;
    const daysRemaining = subEndDate ? daysLeft(subEndDate, now) : 0;
    const subState = subscription
      ? getSubscriptionState(subscription, now)
      : org.status || 'trial';

    return {
      organization: org,
      subscription: subscription
        ? {
            ...subscription,
            planName: planDef.name,
            features: planDef.features,
            employeeLimit: planDef.employeeLimit,
            storageGBLimit: planDef.storageGB,
            daysLeft: daysRemaining,
            state: subState,
          }
        : null,
      usage: {
        employeesUsed: employeeCount,
        employeeLimit: planDef.employeeLimit,
        employeeUsagePercent:
          planDef.employeeLimit > 0
            ? Math.round((employeeCount / planDef.employeeLimit) * 100)
            : 0,
        storageUsedGB: 0.8, // estimated mock storage usage
        storageLimitGB: planDef.storageGB,
        storageUsagePercent: Math.round((0.8 / planDef.storageGB) * 100),
      },
      users: members.map((m) => {
        const u = userMap.get(m.userId);
        return {
          id: m.userId,
          membershipId: m.id,
          name: u?.name || 'User',
          email: u?.email || '',
          jobTitle: m.jobTitle,
          permissions: m.permissions,
          joinedAt: u?.createdAt,
        };
      }),
      attendanceRate: 94.5,
      auditLogs: auditLogs.map((a) => ({
        id: a.id,
        action: a.action,
        actor: a.actor as any,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  async updateCompany(
    id: string,
    dto: UpdateCompanyDto,
    actor: any,
    ip?: string,
  ) {
    const existing = await this.prisma.organization.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Company '${id}' not found.`);
    }

    const updated = await this.prisma.organization.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        industry: dto.industry,
        size: dto.size,
        country: dto.country,
        state: dto.state,
        city: dto.city,
        gstNumber: dto.gstNumber,
        website: dto.website,
        logo: dto.logo,
        adminName: dto.adminName?.trim(),
        adminEmail: dto.adminEmail?.trim().toLowerCase(),
        adminPhone: dto.adminPhone,
        notes: dto.notes,
        tags: dto.tags,
        status: dto.status,
        optOutEmail:
          dto.optOutEmail !== undefined
            ? dto.optOutEmail
            : existing.optOutEmail,
        optOutWhatsApp:
          dto.optOutWhatsApp !== undefined
            ? dto.optOutWhatsApp
            : existing.optOutWhatsApp,
      },
    });

    if (dto.status === 'suspended' && existing.status !== 'suspended') {
      this.communicationService
        ?.sendEventMessage?.('account_suspended', id)
        .catch(() => {});
    }

    await this.auditService.logAudit({
      actor,
      action: 'company.update',
      companyId: id,
      ip,
      before: existing,
      after: updated,
    });

    return updated;
  }

  async toggleSuspend(id: string, actor: any, ip?: string) {
    const existing = await this.prisma.organization.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Company '${id}' not found.`);
    }

    const newStatus = existing.status === 'suspended' ? 'active' : 'suspended';

    const updated = await this.prisma.organization.update({
      where: { id },
      data: { status: newStatus },
    });

    await this.auditService.logAudit({
      actor,
      action:
        newStatus === 'suspended' ? 'company.suspend' : 'company.activate',
      companyId: id,
      ip,
      after: { status: newStatus },
    });

    if (newStatus === 'suspended') {
      this.communicationService
        ?.sendEventMessage?.('account_suspended', id)
        .catch(() => {});
    }

    return updated;
  }

  async softDeleteCompany(id: string, actor: any, ip?: string) {
    const existing = await this.prisma.organization.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Company '${id}' not found.`);
    }

    const now = new Date();
    const updated = await this.prisma.organization.update({
      where: { id },
      data: {
        status: 'deleted',
        deletedAt: now,
      },
    });

    await this.auditService.logAudit({
      actor,
      action: 'company.delete_soft',
      companyId: id,
      ip,
      after: { status: 'deleted', deletedAt: now },
    });

    return updated;
  }

  async listArchivedCompanies() {
    const deletedOrgs = await this.prisma.organization.findMany({
      where: { status: 'deleted' },
      orderBy: { deletedAt: 'desc' },
    });

    const now = new Date();

    return deletedOrgs.map((org) => {
      const deletedDate = org.deletedAt
        ? new Date(org.deletedAt)
        : new Date(org.createdAt);
      const purgeDate = new Date(
        deletedDate.getTime() + 30 * 24 * 60 * 60 * 1000,
      );
      const daysUntilPurge = Math.max(
        0,
        Math.ceil(
          (purgeDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000),
        ),
      );

      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        adminEmail: org.adminEmail,
        deletedAt: deletedDate.toISOString(),
        daysUntilPurge,
      };
    });
  }

  async restoreCompany(id: string, actor: any, ip?: string) {
    const existing = await this.prisma.organization.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Company '${id}' not found.`);
    }

    const updated = await this.prisma.organization.update({
      where: { id },
      data: {
        status: 'active',
        deletedAt: null,
      },
    });

    await this.auditService.logAudit({
      actor,
      action: 'company.restore',
      companyId: id,
      ip,
      after: { status: 'active', deletedAt: null },
    });

    return updated;
  }

  async permanentDeleteCompany(id: string, actor: any, ip?: string) {
    const existing = await this.prisma.organization.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Company '${id}' not found.`);
    }

    // Cascade delete related records
    await this.prisma.$transaction([
      this.prisma.subscription.deleteMany({ where: { companyId: id } }),
      this.prisma.membership.deleteMany({ where: { organizationId: id } }),
      this.prisma.employee.deleteMany({ where: { organizationId: id } }),
      this.prisma.organization.delete({ where: { id } }),
    ]);

    await this.auditService.logAudit({
      actor,
      action: 'company.delete_permanent',
      companyId: id,
      ip,
      before: existing,
    });

    return { success: true };
  }

  async impersonateCompanyAdmin(
    id: string,
    dto: ImpersonateCompanyDto,
    actor: any,
    ip?: string,
  ) {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) {
      throw new NotFoundException(`Company '${id}' not found.`);
    }

    // Find company admin membership
    const membership = await this.prisma.membership.findFirst({
      where: { organizationId: id },
      orderBy: { createdAt: 'asc' },
    });

    if (!membership) {
      throw new BadRequestException(
        'No admin or membership found for this company to impersonate.',
      );
    }

    const adminUser = await this.prisma.user.findUnique({
      where: { id: membership.userId },
    });

    if (!adminUser) {
      throw new NotFoundException('Company admin user record not found.');
    }

    // Issue short-lived impersonation token (1 hour)
    const secret = this.configService.getOrThrow<string>('JWT_SECRET');
    const token = await this.jwtService.signAsync(
      {
        sub: adminUser.id,
        isImpersonating: true,
        impersonatedBy: actor.email,
        companyName: org.name,
        companyId: org.id,
      },
      {
        secret,
        expiresIn: '1h',
      },
    );

    await this.auditService.logAudit({
      actor,
      action: 'company.impersonate',
      companyId: id,
      ip,
      after: { reason: dto.reason, impersonatedAdmin: adminUser.email },
    });

    return {
      token,
      adminUser: {
        id: adminUser.id,
        email: adminUser.email,
        name: adminUser.name,
      },
      company: { id: org.id, name: org.name, slug: org.slug },
      redirectUrl: `/dashboard?impersonate=true&company=${encodeURIComponent(org.name)}&orgId=${org.id}`,
    };
  }

  async getCompanyModules(id: string) {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) throw new NotFoundException(`Company '${id}' not found.`);

    const subscription = await this.prisma.subscription.findFirst({
      where: { companyId: id },
      orderBy: { createdAt: 'desc' },
    });

    const planDef = resolvePlan(subscription?.planKey || org.plan || 'silver');
    const overrides = (org.moduleOverrides as Record<string, any>) || {};

    const modules = Object.entries(DEFAULT_PLANS[0].features).map(([key]) => {
      const planVal = (planDef.features as Record<string, any>)[key];
      const hasOverride = overrides[key] !== undefined;
      const overrideVal = overrides[key];
      const effectiveVal = hasFeature(org, key);
      const isAllowed = effectiveVal !== false && effectiveVal !== 'none';

      return {
        key,
        planDefault: planVal,
        hasOverride,
        overrideValue: hasOverride ? overrideVal : null,
        effectiveValue: effectiveVal,
        isAllowed,
      };
    });

    return {
      companyId: id,
      companyName: org.name,
      planKey: planDef.key,
      planName: planDef.name,
      modules,
    };
  }

  async overrideCompanyModule(
    id: string,
    dto: OverrideModuleDto,
    actor: any,
    ip?: string,
  ) {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) throw new NotFoundException(`Company '${id}' not found.`);

    const currentOverrides = (org.moduleOverrides as Record<string, any>) || {};
    const updatedOverrides = {
      ...currentOverrides,
      [dto.moduleKey]: dto.enabled,
    };

    const updated = await this.prisma.organization.update({
      where: { id },
      data: {
        moduleOverrides: updatedOverrides as any,
      },
    });

    await this.auditService.logAudit({
      actor,
      action: 'company.module_override',
      companyId: id,
      ip,
      after: {
        moduleKey: dto.moduleKey,
        enabled: dto.enabled,
        reason: dto.reason,
      },
    });

    return {
      success: true,
      moduleKey: dto.moduleKey,
      enabled: dto.enabled,
      reason: dto.reason,
      overrides: updated.moduleOverrides,
    };
  }
}
