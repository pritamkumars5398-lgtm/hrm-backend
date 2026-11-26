import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_PLANS } from '../constants/plans.constant';
import { PlatformAuditService } from '../services/platform-audit.service';
import { UpdatePlanDto } from './dto/superadmin-plans.dto';

@Injectable()
export class SuperAdminPlansService {
  private readonly logger = new Logger(SuperAdminPlansService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
  ) {}

  /**
   * Ensures default plans exist in DB, then returns all plans enriched with
   * the count of companies currently subscribed to each plan.
   */
  async getAllPlans() {
    let dbPlans = await this.prisma.plan.findMany({
      orderBy: { sortOrder: 'asc' },
    });

    if (dbPlans.length === 0) {
      // Seed plans
      this.logger.log('Seeding default platform plans into database...');
      for (const p of DEFAULT_PLANS) {
        await this.prisma.plan.upsert({
          where: { key: p.key },
          update: {},
          create: {
            id: p.id,
            key: p.key,
            name: p.name,
            monthlyPrice: p.monthlyPrice,
            yearlyPrice: p.yearlyPrice,
            employeeLimit: p.employeeLimit,
            adminSeatLimit: p.adminSeatLimit,
            storageGB: p.storageGB,
            supportLevel: p.supportLevel,
            trialDays: p.trialDays,
            isActive: p.isActive,
            sortOrder: p.sortOrder,
            features: p.features as any,
          },
        });
      }
      dbPlans = await this.prisma.plan.findMany({
        orderBy: { sortOrder: 'asc' },
      });
    }

    // Enrich with company counts
    const plansWithCounts = await Promise.all(
      dbPlans.map(async (plan) => {
        const companyCount = await this.prisma.organization.count({
          where: {
            plan: plan.key,
            OR: [{ status: { not: 'deleted' } }, { status: null }],
          },
        });

        return {
          ...plan,
          features: (plan.features as Record<string, boolean | string>) || {},
          companyCount,
        };
      }),
    );

    return plansWithCounts;
  }

  /**
   * Returns how many companies are currently subscribed to this plan key.
   */
  async getAffectedCompaniesCount(key: string) {
    const cleanKey = key.toLowerCase();
    const count = await this.prisma.organization.count({
      where: {
        plan: cleanKey,
        OR: [{ status: { not: 'deleted' } }, { status: null }],
      },
    });

    return { planKey: cleanKey, count };
  }

  /**
   * Updates plan specifications (pricing, limits, support, features).
   * Validates values and optionally cascades changes to all existing companies on this plan.
   */
  async updatePlan(key: string, dto: UpdatePlanDto, actor: any, ip?: string) {
    const cleanKey = key.toLowerCase();
    const existing = await this.prisma.plan.findUnique({
      where: { key: cleanKey },
    });

    if (!existing) {
      throw new NotFoundException(`Plan with key '${cleanKey}' not found.`);
    }

    // Validation checks
    if (
      dto.employeeLimit !== undefined &&
      dto.employeeLimit !== -1 &&
      dto.employeeLimit <= 0
    ) {
      throw new BadRequestException(
        'Employee limit must be greater than 0 or -1 for unlimited.',
      );
    }
    if (
      dto.adminSeatLimit !== undefined &&
      dto.adminSeatLimit !== -1 &&
      dto.adminSeatLimit <= 0
    ) {
      throw new BadRequestException(
        'Admin seat limit must be greater than 0 or -1 for unlimited.',
      );
    }
    if (dto.storageGB !== undefined && dto.storageGB <= 0) {
      throw new BadRequestException('Storage limit must be at least 1 GB.');
    }

    const updated = await this.prisma.plan.update({
      where: { key: cleanKey },
      data: {
        monthlyPrice:
          dto.monthlyPrice !== undefined
            ? dto.monthlyPrice
            : existing.monthlyPrice,
        yearlyPrice:
          dto.yearlyPrice !== undefined
            ? dto.yearlyPrice
            : existing.yearlyPrice,
        employeeLimit:
          dto.employeeLimit !== undefined
            ? dto.employeeLimit
            : existing.employeeLimit,
        adminSeatLimit:
          dto.adminSeatLimit !== undefined
            ? dto.adminSeatLimit
            : existing.adminSeatLimit,
        storageGB:
          dto.storageGB !== undefined ? dto.storageGB : existing.storageGB,
        supportLevel: dto.supportLevel || existing.supportLevel,
        trialDays:
          dto.trialDays !== undefined ? dto.trialDays : existing.trialDays,
        features: dto.features ? (dto.features as any) : existing.features,
      },
    });

    // Cascade to existing companies if requested
    let affectedCount = 0;
    if (dto.applyToExisting) {
      const subs = await this.prisma.subscription.findMany({
        where: { planKey: cleanKey },
      });
      affectedCount = subs.length;

      // Update active subscriptions
      for (const sub of subs) {
        const history = Array.isArray(sub.history)
          ? [...(sub.history as any[])]
          : [];
        history.push({
          action: 'plan_policy_updated',
          date: new Date().toISOString(),
          by: actor.email,
          changes: {
            features: dto.features,
            employeeLimit: dto.employeeLimit,
            storageGB: dto.storageGB,
          },
        });

        await this.prisma.subscription.update({
          where: { id: sub.id },
          data: {
            history: history as any,
          },
        });
      }

      await this.auditService.logAudit({
        actor,
        action: 'plan.bulk_applied',
        ip,
        after: { planKey: cleanKey, affectedCompanies: affectedCount },
      });
    }

    await this.auditService.logAudit({
      actor,
      action: 'plan.update',
      ip,
      before: existing,
      after: {
        ...updated,
        appliedToExisting: Boolean(dto.applyToExisting),
        affectedCount,
      },
    });

    return {
      plan: updated,
      affectedCompanies: affectedCount,
      appliedToExisting: Boolean(dto.applyToExisting),
    };
  }
}
