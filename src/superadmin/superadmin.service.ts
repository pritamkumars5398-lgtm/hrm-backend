import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_PLANS } from './constants/plans.constant';

@Injectable()
export class SuperAdminService implements OnModuleInit {
  private readonly logger = new Logger(SuperAdminService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    if (process.env.VERCEL) return;
    try {
      await this.seedPlans();
      await this.backfillSubscriptions();
    } catch (err) {
      this.logger.warn(
        `SuperAdmin initialization warning: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Idempotently seeds the 3 default subscription plans (Silver, Gold, Platinum).
   */
  async seedPlans(): Promise<{ created: number; updated: number }> {
    let created = 0;
    let updated = 0;

    for (const planDef of DEFAULT_PLANS) {
      try {
        const existing = await this.prisma.plan.findUnique({
          where: { key: planDef.key },
        });

        if (!existing) {
          await this.prisma.plan.create({
            data: {
              id: planDef.id,
              key: planDef.key,
              name: planDef.name,
              monthlyPrice: planDef.monthlyPrice,
              yearlyPrice: planDef.yearlyPrice,
              employeeLimit: planDef.employeeLimit,
              adminSeatLimit: planDef.adminSeatLimit,
              storageGB: planDef.storageGB,
              supportLevel: planDef.supportLevel,
              trialDays: planDef.trialDays,
              isActive: planDef.isActive,
              sortOrder: planDef.sortOrder,
              features: planDef.features,
            },
          });
          created++;
        } else {
          await this.prisma.plan.update({
            where: { key: planDef.key },
            data: {
              name: planDef.name,
              monthlyPrice: planDef.monthlyPrice,
              yearlyPrice: planDef.yearlyPrice,
              employeeLimit: planDef.employeeLimit,
              adminSeatLimit: planDef.adminSeatLimit,
              storageGB: planDef.storageGB,
              supportLevel: planDef.supportLevel,
              trialDays: planDef.trialDays,
              isActive: planDef.isActive,
              sortOrder: planDef.sortOrder,
              features: planDef.features,
            },
          });
          updated++;
        }
      } catch (err) {
        this.logger.error(
          `Failed to seed plan ${planDef.key}: ${(err as Error).message}`,
        );
      }
    }

    this.logger.log(
      `Plans seeded successfully: ${created} created, ${updated} updated.`,
    );
    return { created, updated };
  }

  /**
   * Safe, idempotent backfill script:
   * Every existing company without a subscription becomes: plan Silver, status trial, 14 days from today.
   * Safe to run multiple times without creating duplicates.
   */
  async backfillSubscriptions(): Promise<{
    updated: number;
    total: number;
    skipped: number;
  }> {
    const orgs = await this.prisma.organization.findMany();

    if (!orgs || orgs.length === 0) {
      this.logger.log('Backfill: No companies found to backfill.');
      return { updated: 0, total: 0, skipped: 0 };
    }

    let updatedCount = 0;
    let skippedCount = 0;
    const now = new Date();
    const trialEndDate = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    for (const org of orgs) {
      try {
        // Check if company already has any active/existing subscription
        const existingSub = await this.prisma.subscription.findFirst({
          where: { companyId: org.id },
        });

        if (existingSub) {
          skippedCount++;
          continue;
        }

        // Generate safe unique slug if missing
        const baseSlug = (org.name || 'company')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const slug = org.slug || `${baseSlug}-${org.id.replace('org-', '')}`;

        // Create initial Silver trial subscription
        await this.prisma.subscription.create({
          data: {
            id: `sub-${org.id}`,
            companyId: org.id,
            planKey: 'silver',
            billingCycle: 'monthly',
            startDate: now,
            endDate: trialEndDate,
            status: 'trialing',
            autoRenew: true,
            graceDays: 7,
            amount: 0,
            discount: 0,
            history: [
              {
                action: 'backfill_trial_created',
                planKey: 'silver',
                status: 'trialing',
                createdAt: now.toISOString(),
                note: 'Automatic backfill for company without active subscription',
              },
            ],
          },
        });

        // Ensure organization has plan and status attributes
        await this.prisma.organization.update({
          where: { id: org.id },
          data: {
            slug: slug,
            plan: org.plan || 'silver',
            status: org.status || 'trial',
            country: org.country || 'India',
            size: org.size || '1-25',
          },
        });

        updatedCount++;
      } catch (err) {
        this.logger.error(
          `Failed to backfill company ${org.id}: ${(err as Error).message}`,
        );
      }
    }

    this.logger.log(
      `Backfill completed: ${updatedCount} companies updated with Silver trial, ${skippedCount} already had subscriptions (Total: ${orgs.length}).`,
    );

    return { updated: updatedCount, total: orgs.length, skipped: skippedCount };
  }
}
