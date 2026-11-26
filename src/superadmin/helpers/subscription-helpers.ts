import {
  DEFAULT_PLANS,
  PlanDefinition,
  PlanFeatures,
} from '../constants/plans.constant';

export type FeatureKey = keyof PlanFeatures;

export interface CompanyLike {
  id?: string;
  plan?: string | null;
  planKey?: string | null;
  features?: any;
  moduleOverrides?: any;
  [key: string]: unknown;
}

export interface SubscriptionLike {
  id?: string;
  companyId?: string;
  planKey?: string;
  status?: string;
  startDate?: Date | string;
  endDate: Date | string;
  graceDays?: number;
  autoRenew?: boolean;
  [key: string]: unknown;
}

export interface LimitResult {
  allowed: boolean;
  limit: number;
  used: number;
}

/**
 * Resolves a plan definition from a company object, plan key string, or plan object.
 */
export function resolvePlan(
  companyOrPlan: CompanyLike | PlanDefinition | string | null | undefined,
): PlanDefinition {
  if (!companyOrPlan) {
    return DEFAULT_PLANS[0]; // fallback to Silver
  }

  if (typeof companyOrPlan === 'string') {
    const found = DEFAULT_PLANS.find(
      (p) => p.key.toLowerCase() === companyOrPlan.toLowerCase(),
    );
    return found || DEFAULT_PLANS[0];
  }

  if (typeof companyOrPlan === 'object') {
    const record = companyOrPlan as Record<string, unknown>;
    const candidate =
      typeof record.key === 'string'
        ? record.key
        : typeof record.plan === 'string'
          ? record.plan
          : typeof record.planKey === 'string'
            ? record.planKey
            : null;

    if (candidate) {
      const found = DEFAULT_PLANS.find(
        (p) => p.key.toLowerCase() === candidate.toLowerCase(),
      );
      if (found) return found;
    }
  }

  return DEFAULT_PLANS[0];
}

/**
 * Checks whether a company or plan has access to a specific feature key.
 * Returns the feature level ('basic', 'full', 'limited', true) or false if disabled/'none'.
 */
export function hasFeature(
  companyOrPlan: CompanyLike | PlanDefinition | string | null | undefined,
  featureKey: string,
): boolean | string {
  const plan = resolvePlan(companyOrPlan);

  // If company has custom feature overrides, check them first
  if (typeof companyOrPlan === 'object' && companyOrPlan !== null) {
    const record = companyOrPlan as Record<string, any>;
    const customFeatures = (record.moduleOverrides || record.features) as
      Record<string, unknown> | undefined;
    if (customFeatures && typeof customFeatures === 'object') {
      const customVal = customFeatures[featureKey];
      if (customVal !== undefined && customVal !== null) {
        if (customVal === 'none' || customVal === false) return false;
        if (typeof customVal === 'string' || typeof customVal === 'boolean') {
          return customVal;
        }
      }
    }
  }

  const featuresRecord = plan.features as Record<string, boolean | string>;
  const val = featuresRecord[featureKey];
  if (val === undefined || val === false || val === 'none') {
    return false;
  }
  return val;
}

/**
 * Checks whether current resource usage is strictly within the plan's limit.
 * If currentUsage >= limit, allowed is false (cannot add more).
 * Unlimited is indicated by -1.
 */
export function withinLimit(
  companyOrPlan: CompanyLike | PlanDefinition | string | null | undefined,
  limitKey: 'employeeLimit' | 'adminSeatLimit' | 'storageGB',
  currentUsage: number,
): LimitResult {
  const plan = resolvePlan(companyOrPlan);
  const limit: number = plan[limitKey] ?? 0;

  if (limit === -1) {
    return {
      allowed: true,
      limit: -1,
      used: currentUsage,
    };
  }

  return {
    allowed: currentUsage < limit,
    limit,
    used: currentUsage,
  };
}

/**
 * Converts a Date or ISO date string into midnight of that calendar day in IST (UTC+5:30).
 */
function toMidnightIST(d: Date | string): number {
  const date = typeof d === 'string' ? new Date(d) : d;
  // IST offset: UTC + 5 hours 30 minutes = +330 minutes
  const utcMillis = date.getTime();
  const istMillis = utcMillis + 330 * 60 * 1000;
  const istDate = new Date(istMillis);

  // Format as YYYY-MM-DD in UTC relative to the IST shifted millis
  const y = istDate.getUTCFullYear();
  const m = istDate.getUTCMonth();
  const day = istDate.getUTCDate();

  return Date.UTC(y, m, day);
}

/**
 * Calculates days remaining until endDate relative to now, normalized to India Standard Time (IST).
 * Positive = future days remaining, 0 = expires today, Negative = overdue days.
 */
export function daysLeft(
  endDate: Date | string,
  now: Date | string = new Date(),
): number {
  const targetMidnight = toMidnightIST(endDate);
  const nowMidnight = toMidnightIST(now);

  const diffMillis = targetMidnight - nowMidnight;
  return Math.round(diffMillis / (1000 * 60 * 60 * 24));
}

/**
 * Computes the lifecycle state of a subscription:
 * - 'cancelled': subscription explicitly marked cancelled
 * - 'expiring': <= 15 days left and >= 0 days
 * - 'trialing': in active trial with > 15 days left
 * - 'active': active subscription with > 15 days left
 * - 'grace': expired within grace period (default 7 days)
 * - 'expired': past grace period
 */
export function getSubscriptionState(
  subscription: SubscriptionLike,
  now: Date | string = new Date(),
): 'trialing' | 'active' | 'expiring' | 'grace' | 'expired' | 'cancelled' {
  if (subscription.status === 'cancelled') {
    return 'cancelled';
  }

  const days = daysLeft(subscription.endDate, now);
  const graceDays = subscription.graceDays ?? 7;

  if (days < 0) {
    if (Math.abs(days) <= graceDays) {
      return 'grace';
    }
    return 'expired';
  }

  if (days <= 15) {
    return 'expiring';
  }

  if (subscription.status === 'trialing') {
    return 'trialing';
  }

  return 'active';
}
