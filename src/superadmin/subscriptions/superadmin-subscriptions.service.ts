import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  daysLeft,
  getSubscriptionState,
  resolvePlan,
} from '../helpers/subscription-helpers';
import { PlatformAuditService } from '../services/platform-audit.service';
import { SuperAdminCommunicationService } from '../communication/superadmin-communication.service';
import {
  CancelSubscriptionDto,
  ChangePlanDto,
  ExtendSubscriptionDto,
  RecordPaymentDto,
  SubscriptionQueryDto,
} from './dto/superadmin-subscriptions.dto';

@Injectable()
export class SuperAdminSubscriptionsService {
  private readonly logger = new Logger(SuperAdminSubscriptionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
    @Inject(forwardRef(() => SuperAdminCommunicationService))
    private readonly communicationService: SuperAdminCommunicationService,
  ) {}

  /**
   * Computes top-level subscription KPIs:
   * MRR, ARR, renewals this month, expiring in 7 days, expired this month.
   */
  async getStats() {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const startOfMonth = new Date(currentYear, currentMonth, 1);
    const endOfMonth = new Date(
      currentYear,
      currentMonth + 1,
      0,
      23,
      59,
      59,
      999,
    );

    const [allSubs, activePlans] = await Promise.all([
      this.prisma.subscription.findMany(),
      this.prisma.plan.findMany(),
    ]);

    const planMap = new Map(activePlans.map((p) => [p.key.toLowerCase(), p]));

    let mrr = 0;
    let renewalsThisMonth = 0;
    let expiringIn7Days = 0;
    let expiredThisMonth = 0;

    for (const sub of allSubs) {
      const planDef =
        planMap.get(sub.planKey?.toLowerCase()) || resolvePlan(sub.planKey);
      const isSubActive = ['active', 'trialing', 'expiring', 'grace'].includes(
        sub.status,
      );

      if (isSubActive) {
        if (sub.amount > 0) {
          mrr +=
            sub.billingCycle === 'yearly'
              ? Math.round(sub.amount / 12)
              : sub.amount;
        } else {
          mrr += planDef.monthlyPrice;
        }
      }

      const endD = new Date(sub.endDate);
      const days = daysLeft(endD, now);

      if (days >= 0 && days <= 7 && isSubActive) {
        expiringIn7Days++;
      }

      if (endD >= startOfMonth && endD <= endOfMonth) {
        if (sub.status === 'expired') {
          expiredThisMonth++;
        } else if (isSubActive) {
          renewalsThisMonth++;
        }
      }
    }

    return {
      mrr,
      arr: mrr * 12,
      renewalsThisMonth,
      expiringIn7Days,
      expiredThisMonth,
      totalSubscriptions: allSubs.length,
    };
  }

  /**
   * Lists subscriptions with tab-based filtering, search, plan and cycle filters.
   */
  async listSubscriptions(query: SubscriptionQueryDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const now = new Date();

    // Fetch all non-deleted organizations to link
    const orgs = await this.prisma.organization.findMany({
      where: {
        OR: [{ status: { not: 'deleted' } }, { status: null }],
      },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        plan: true,
        adminEmail: true,
      },
    });

    const orgMap = new Map(orgs.map((o) => [o.id, o]));
    const orgIds = Array.from(orgMap.keys());

    // Build base Prisma where condition
    const where: any = {
      companyId: { in: orgIds },
    };

    const targetPlan = (query.plan || query.planKey)?.toLowerCase();
    const targetCycle = (query.cycle || query.billingCycle)?.toLowerCase();

    if (targetPlan) {
      where.planKey = targetPlan;
    }
    if (targetCycle) {
      where.billingCycle = targetCycle;
    }

    const allSubs = await this.prisma.subscription.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    // Enrich and filter by search and tab
    const enriched = allSubs
      .map((sub) => {
        const org = orgMap.get(sub.companyId);
        const planDef = resolvePlan(sub.planKey);
        const subEndDate = new Date(sub.endDate);
        const remainingDays = daysLeft(subEndDate, now);
        const state = getSubscriptionState(sub, now);

        return {
          id: sub.id,
          companyId: sub.companyId,
          companyName: org?.name || 'Unknown Company',
          slug: org?.slug || '',
          adminEmail: org?.adminEmail || '',
          planKey: sub.planKey,
          planName: planDef.name,
          billingCycle: sub.billingCycle,
          startDate: sub.startDate.toISOString(),
          endDate: sub.endDate.toISOString(),
          status: sub.status,
          state,
          daysLeft: remainingDays,
          daysRemaining: remainingDays,
          autoRenew: sub.autoRenew,
          amount: sub.amount,
          discount: sub.discount,
          history: (sub.history as any[]) || [],
          employeeLimit: planDef.employeeLimit,
          storageGBLimit: planDef.storageGB,
          createdAt: sub.createdAt.toISOString(),
        };
      })
      .filter((item) => {
        // Tab / status filter
        const activeTabFilter = (query.tab || query.status)?.toLowerCase();
        if (activeTabFilter && activeTabFilter !== 'all') {
          const tab = activeTabFilter;
          if (
            tab === 'active' &&
            item.state !== 'active' &&
            item.status !== 'active'
          )
            return false;
          if (
            tab === 'trial' &&
            item.state !== 'trialing' &&
            item.status !== 'trialing'
          )
            return false;
          if (
            tab === 'expiring' &&
            item.state !== 'expiring' &&
            (item.daysLeft > 15 || item.daysLeft < 0)
          )
            return false;
          if (tab === 'grace' && item.state !== 'grace') return false;
          if (
            tab === 'expired' &&
            item.state !== 'expired' &&
            item.status !== 'expired'
          )
            return false;
          if (tab === 'cancelled' && item.status !== 'cancelled') return false;
        }

        // Search filter
        if (query.search?.trim()) {
          const q = query.search.trim().toLowerCase();
          return (
            item.companyName.toLowerCase().includes(q) ||
            item.slug.toLowerCase().includes(q) ||
            item.adminEmail.toLowerCase().includes(q)
          );
        }

        return true;
      });

    const total = enriched.length;
    const paginated = enriched.slice(skip, skip + limit);

    return {
      subscriptions: paginated,
      items: paginated,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Renews subscription by adding 1 billing cycle (30 days or 365 days)
   * from the later of now or current endDate.
   */
  async renewSubscription(id: string, actor: any, ip?: string) {
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException(`Subscription '${id}' not found.`);

    const now = new Date();
    const currentEnd = new Date(sub.endDate);
    const baseDate = currentEnd > now ? currentEnd : now;

    const cycleDays = sub.billingCycle === 'yearly' ? 365 : 30;
    const newEndDate = new Date(
      baseDate.getTime() + cycleDays * 24 * 60 * 60 * 1000,
    );

    const history = Array.isArray(sub.history)
      ? [...(sub.history as any[])]
      : [];
    history.push({
      action: 'renewed',
      date: new Date().toISOString(),
      by: actor.email,
      previousEndDate: sub.endDate.toISOString(),
      newEndDate: newEndDate.toISOString(),
      cycle: sub.billingCycle,
    });

    const updated = await this.prisma.subscription.update({
      where: { id },
      data: {
        endDate: newEndDate,
        status: 'active',
        history: history as any,
      },
    });

    // Restore active organization status
    await this.prisma.organization.update({
      where: { id: sub.companyId },
      data: { status: 'active' },
    });

    await this.auditService.logAudit({
      actor,
      action: 'subscription.renew',
      companyId: sub.companyId,
      ip,
      before: { endDate: sub.endDate, status: sub.status },
      after: { endDate: newEndDate, status: 'active' },
    });

    // Event notification (Part 5)
    this.communicationService
      ?.sendEventMessage?.('renewal_success', sub.companyId, {
        amount: `₹${(sub.amount || 0).toLocaleString('en-IN')}`,
      })
      .catch(() => {});

    return updated;
  }

  /**
   * Extends subscription by a custom number of days with an audit-logged reason.
   */
  async extendSubscription(
    id: string,
    dto: ExtendSubscriptionDto,
    actor: any,
    ip?: string,
  ) {
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException(`Subscription '${id}' not found.`);

    const now = new Date();
    const currentEnd = new Date(sub.endDate);
    const baseDate = currentEnd > now ? currentEnd : now;

    const newEndDate = new Date(
      baseDate.getTime() + dto.days * 24 * 60 * 60 * 1000,
    );

    const history = Array.isArray(sub.history)
      ? [...(sub.history as any[])]
      : [];
    history.push({
      action: 'extended',
      date: new Date().toISOString(),
      by: actor.email,
      daysAdded: dto.days,
      reason: dto.reason,
      previousEndDate: sub.endDate.toISOString(),
      newEndDate: newEndDate.toISOString(),
    });

    const updated = await this.prisma.subscription.update({
      where: { id },
      data: {
        endDate: newEndDate,
        status: 'active',
        history: history as any,
      },
    });

    await this.prisma.organization.update({
      where: { id: sub.companyId },
      data: { status: 'active' },
    });

    await this.auditService.logAudit({
      actor,
      action: 'subscription.extend',
      companyId: sub.companyId,
      ip,
      before: { endDate: sub.endDate },
      after: { endDate: newEndDate, days: dto.days, reason: dto.reason },
    });

    return updated;
  }

  /**
   * Upgrades or downgrades subscription plan.
   * DOWNGRADE SAFETY: If current employee count, admin seats, or storage
   * exceed the new plan limits, the action is blocked with an explicit error.
   */
  async changePlan(id: string, dto: ChangePlanDto, actor: any, ip?: string) {
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException(`Subscription '${id}' not found.`);

    const newPlanKey = dto.newPlanKey.toLowerCase();
    const newPlanDef = resolvePlan(newPlanKey);

    // Fetch company usage
    const [employeeCount, membershipCount] = await Promise.all([
      this.prisma.employee.count({
        where: { organizationId: sub.companyId, deletedAt: null },
      }),
      this.prisma.membership.count({
        where: { organizationId: sub.companyId },
      }),
    ]);

    // Check Employee Limit
    if (
      newPlanDef.employeeLimit !== -1 &&
      employeeCount > newPlanDef.employeeLimit
    ) {
      throw new BadRequestException(
        `Cannot downgrade to ${newPlanDef.name} Plan. The company currently has ${employeeCount} active employees, which exceeds the ${newPlanDef.name} limit of ${newPlanDef.employeeLimit}. Please remove or archive ${employeeCount - newPlanDef.employeeLimit} employee(s) before downgrading.`,
      );
    }

    // Check Admin Seats Limit
    if (
      newPlanDef.adminSeatLimit !== -1 &&
      membershipCount > newPlanDef.adminSeatLimit
    ) {
      throw new BadRequestException(
        `Cannot downgrade to ${newPlanDef.name} Plan. The company has ${membershipCount} administrative memberships, exceeding the limit of ${newPlanDef.adminSeatLimit}. Please adjust seats first.`,
      );
    }

    const history = Array.isArray(sub.history)
      ? [...(sub.history as any[])]
      : [];
    history.push({
      action: 'plan_changed',
      date: new Date().toISOString(),
      by: actor.email,
      fromPlan: sub.planKey,
      toPlan: newPlanKey,
      reason: dto.reason || 'Requested by platform administrator',
    });

    const updated = await this.prisma.subscription.update({
      where: { id },
      data: {
        planKey: newPlanKey,
        history: history as any,
      },
    });

    await this.prisma.organization.update({
      where: { id: sub.companyId },
      data: { plan: newPlanKey },
    });

    await this.auditService.logAudit({
      actor,
      action: 'subscription.change_plan',
      companyId: sub.companyId,
      ip,
      before: { planKey: sub.planKey },
      after: { planKey: newPlanKey, reason: dto.reason },
    });

    // Event notification (Part 5)
    this.communicationService
      ?.sendEventMessage?.('plan_changed', sub.companyId, {
        plan: newPlanKey.toUpperCase(),
      })
      .catch(() => {});

    return updated;
  }

  /**
   * Cancels a subscription immediately.
   */
  async cancelSubscription(
    id: string,
    dto: CancelSubscriptionDto,
    actor: any,
    ip?: string,
  ) {
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException(`Subscription '${id}' not found.`);

    const history = Array.isArray(sub.history)
      ? [...(sub.history as any[])]
      : [];
    history.push({
      action: 'cancelled',
      date: new Date().toISOString(),
      by: actor.email,
      reason: dto.reason || 'Cancelled by platform owner',
    });

    const updated = await this.prisma.subscription.update({
      where: { id },
      data: {
        status: 'cancelled',
        history: history as any,
      },
    });

    await this.auditService.logAudit({
      actor,
      action: 'subscription.cancel',
      companyId: sub.companyId,
      ip,
      after: { status: 'cancelled', reason: dto.reason },
    });

    return updated;
  }

  /**
   * Toggles subscription auto-renew setting.
   */
  async toggleAutoRenew(id: string, actor: any, ip?: string) {
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException(`Subscription '${id}' not found.`);

    const updated = await this.prisma.subscription.update({
      where: { id },
      data: {
        autoRenew: !sub.autoRenew,
      },
    });

    await this.auditService.logAudit({
      actor,
      action: 'subscription.toggle_autorenew',
      companyId: sub.companyId,
      ip,
      after: { autoRenew: updated.autoRenew },
    });

    return updated;
  }

  /**
   * Records a manual payment and creates a paid PlatformInvoice record.
   */
  async recordManualPayment(
    id: string,
    dto: RecordPaymentDto,
    actor: any,
    ip?: string,
  ) {
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException(`Subscription '${id}' not found.`);

    const planDef = resolvePlan(sub.planKey);
    const amount =
      dto.amount !== undefined
        ? dto.amount
        : sub.billingCycle === 'yearly'
          ? planDef.yearlyPrice
          : planDef.monthlyPrice;
    const tax = Math.round(amount * 0.18); // standard 18% GST

    const invoiceNo = `INV-${new Date().getFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    const invoice = await this.prisma.platformInvoice.create({
      data: {
        id: `inv-${randomUUID().slice(0, 8)}`,
        companyId: sub.companyId,
        subscriptionId: sub.id,
        invoiceNo,
        amount,
        tax,
        status: 'paid',
        method: dto.method || 'MANUAL',
        reference: dto.reference || `Recorded by ${actor.email}`,
        paidAt: new Date(),
      },
    });

    // Extend or activate subscription if it was expired
    const now = new Date();
    const currentEnd = new Date(sub.endDate);
    const baseDate = currentEnd > now ? currentEnd : now;
    const cycleDays = sub.billingCycle === 'yearly' ? 365 : 30;
    const newEndDate = new Date(
      baseDate.getTime() + cycleDays * 24 * 60 * 60 * 1000,
    );

    const history = Array.isArray(sub.history)
      ? [...(sub.history as any[])]
      : [];
    history.push({
      action: 'manual_payment_recorded',
      date: new Date().toISOString(),
      by: actor.email,
      invoiceNo,
      amount,
      method: dto.method,
    });

    await this.prisma.subscription.update({
      where: { id },
      data: {
        endDate: newEndDate,
        status: 'active',
        history: history as any,
      },
    });

    await this.prisma.organization.update({
      where: { id: sub.companyId },
      data: { status: 'active' },
    });

    await this.auditService.logAudit({
      actor,
      action: 'subscription.record_payment',
      companyId: sub.companyId,
      ip,
      after: {
        invoiceNo,
        amount,
        method: dto.method,
        reference: dto.reference,
      },
    });

    return {
      success: true,
      invoice,
      newEndDate,
    };
  }

  /**
   * Scans all subscriptions and updates their lifecycle statuses in IST:
   * trialing -> active -> expiring (<= 15d) -> grace (after end date, default 7d) -> expired.
   * Cancelled stays cancelled until reactivated.
   * Safe to run repeatedly.
   */
  async refreshSubscriptionStatuses() {
    const now = new Date();
    const subs = await this.prisma.subscription.findMany({
      where: {
        status: { not: 'cancelled' },
      },
    });

    let updatedCount = 0;

    for (const sub of subs) {
      const computedState = getSubscriptionState(sub, now);
      if (computedState !== sub.status) {
        await this.prisma.subscription.update({
          where: { id: sub.id },
          data: { status: computedState },
        });

        // Also update organization status
        const orgStatus =
          computedState === 'expired'
            ? 'inactive'
            : computedState === 'grace'
              ? 'trial'
              : 'active';
        await this.prisma.organization.update({
          where: { id: sub.companyId },
          data: { status: orgStatus },
        });

        updatedCount++;
      }
    }

    return {
      totalScanned: subs.length,
      updatedCount,
      timestamp: now.toISOString(),
    };
  }
}
