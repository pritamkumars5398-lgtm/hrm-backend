import {
  hasFeature,
  withinLimit,
  daysLeft,
  getSubscriptionState,
  resolvePlan,
} from './subscription-helpers';

describe('Subscription Helpers', () => {
  describe('resolvePlan', () => {
    it('returns default Silver plan when company or key is empty', () => {
      expect(resolvePlan(null).key).toBe('silver');
      expect(resolvePlan(undefined).key).toBe('silver');
      expect(resolvePlan('').key).toBe('silver');
    });

    it('resolves plans by string key case-insensitively', () => {
      expect(resolvePlan('gold').name).toBe('Gold');
      expect(resolvePlan('PLATINUM').name).toBe('Platinum');
      expect(resolvePlan('silver').name).toBe('Silver');
    });

    it('resolves plan from company object with plan property', () => {
      expect(resolvePlan({ plan: 'gold' }).employeeLimit).toBe(100);
      expect(resolvePlan({ planKey: 'platinum' }).employeeLimit).toBe(500);
    });
  });

  describe('hasFeature', () => {
    it('checks features for Silver plan correctly', () => {
      const company = { plan: 'silver' };
      expect(hasFeature(company, 'dashboard')).toBe(true);
      expect(hasFeature(company, 'payroll')).toBe('basic');
      expect(hasFeature(company, 'performance')).toBe(false);
      expect(hasFeature(company, 'chat_whatsapp')).toBe(false); // 'none' translates to false
      expect(hasFeature(company, 'mobile_app')).toBe(true);
      expect(hasFeature(company, 'api_access')).toBe(false);
    });

    it('checks features for Gold plan correctly', () => {
      const company = { plan: 'gold' };
      expect(hasFeature(company, 'payroll')).toBe('full');
      expect(hasFeature(company, 'performance')).toBe(true);
      expect(hasFeature(company, 'form_builder')).toBe(true);
      expect(hasFeature(company, 'chat_whatsapp')).toBe('limited');
      expect(hasFeature(company, 'reports')).toBe('advanced');
      expect(hasFeature(company, 'ai_copilot')).toBe('limited');
      expect(hasFeature(company, 'custom_branding')).toBe(false);
    });

    it('checks features for Platinum plan correctly', () => {
      const company = { plan: 'platinum' };
      expect(hasFeature(company, 'payroll')).toBe('full');
      expect(hasFeature(company, 'chat_whatsapp')).toBe('full');
      expect(hasFeature(company, 'reports')).toBe('custom');
      expect(hasFeature(company, 'ai_copilot')).toBe('full');
      expect(hasFeature(company, 'lms_academy')).toBe(true);
      expect(hasFeature(company, 'workflow_engine')).toBe(true);
      expect(hasFeature(company, 'custom_branding')).toBe(true);
      expect(hasFeature(company, 'api_access')).toBe(true);
    });

    it('allows company custom feature overrides', () => {
      const company = {
        plan: 'silver',
        features: {
          performance: true,
          chat_whatsapp: 'limited',
          mobile_app: false,
        },
      };
      expect(hasFeature(company, 'performance')).toBe(true);
      expect(hasFeature(company, 'chat_whatsapp')).toBe('limited');
      expect(hasFeature(company, 'mobile_app')).toBe(false);
    });
  });

  describe('withinLimit', () => {
    it('checks employee limit on Silver plan (limit: 25)', () => {
      const company = { plan: 'silver' };

      // Under limit
      const under = withinLimit(company, 'employeeLimit', 24);
      expect(under.allowed).toBe(true);
      expect(under.limit).toBe(25);
      expect(under.used).toBe(24);

      // Edge case: employees exactly at limit (25)
      const exact = withinLimit(company, 'employeeLimit', 25);
      expect(exact.allowed).toBe(false); // cannot add more
      expect(exact.limit).toBe(25);
      expect(exact.used).toBe(25);

      // Exceeded limit
      const exceeded = withinLimit(company, 'employeeLimit', 26);
      expect(exceeded.allowed).toBe(false);
    });

    it('handles unlimited limits (-1) on Platinum admin seats', () => {
      const company = { plan: 'platinum' };
      const res = withinLimit(company, 'adminSeatLimit', 100);
      expect(res.allowed).toBe(true);
      expect(res.limit).toBe(-1);
      expect(res.used).toBe(100);
    });

    it('checks storage limits on Gold plan (25 GB)', () => {
      const company = { plan: 'gold' };
      expect(withinLimit(company, 'storageGB', 20).allowed).toBe(true);
      expect(withinLimit(company, 'storageGB', 25).allowed).toBe(false);
    });
  });

  describe('daysLeft (normalized to IST)', () => {
    it('calculates 0 days left when dates match calendar day in IST', () => {
      const now = new Date('2026-11-23T10:00:00.000Z'); // 15:30 IST on 23 Nov
      const end = new Date('2026-11-23T18:00:00.000Z'); // 23:30 IST on 23 Nov
      expect(daysLeft(end, now)).toBe(0);
    });

    it('calculates positive days left correctly', () => {
      const now = new Date('2026-11-23T00:00:00.000Z');
      const end = new Date('2026-12-07T00:00:00.000Z'); // exactly 14 days later
      expect(daysLeft(end, now)).toBe(14);
    });

    it('calculates negative days left for past dates (expired yesterday)', () => {
      const now = new Date('2026-11-24T00:00:00.000Z');
      const end = new Date('2026-11-23T00:00:00.000Z'); // yesterday
      expect(daysLeft(end, now)).toBe(-1);
    });
  });

  describe('getSubscriptionState', () => {
    const baseDate = new Date('2026-11-23T00:00:00.000Z');

    it('returns cancelled when subscription status is cancelled', () => {
      const sub = {
        status: 'cancelled',
        endDate: new Date('2026-12-23T00:00:00.000Z'),
      };
      expect(getSubscriptionState(sub, baseDate)).toBe('cancelled');
    });

    it('edge case: exactly 15 days left returns expiring', () => {
      // 23 Nov + 15 days = 8 Dec
      const sub = {
        status: 'active',
        endDate: new Date('2026-12-08T00:00:00.000Z'),
      };
      expect(getSubscriptionState(sub, baseDate)).toBe('expiring');
    });

    it('returns active when > 15 days left for active subscription', () => {
      // 23 Nov + 20 days = 13 Dec
      const sub = {
        status: 'active',
        endDate: new Date('2026-12-13T00:00:00.000Z'),
      };
      expect(getSubscriptionState(sub, baseDate)).toBe('active');
    });

    it('returns trialing when > 15 days left for trialing subscription', () => {
      // 23 Nov + 30 days = 23 Dec
      const sub = {
        status: 'trialing',
        endDate: new Date('2026-12-23T00:00:00.000Z'),
      };
      expect(getSubscriptionState(sub, baseDate)).toBe('trialing');
    });

    it('edge case: expired yesterday (-1 day) returns grace when within grace period', () => {
      // Expired on 22 Nov, tested on 23 Nov (-1 day, graceDays = 7)
      const sub = {
        status: 'active',
        endDate: new Date('2026-11-22T00:00:00.000Z'),
        graceDays: 7,
      };
      expect(getSubscriptionState(sub, baseDate)).toBe('grace');
    });

    it('edge case: exactly on last day of grace period returns grace', () => {
      // Expired 7 days ago, graceDays = 7
      const sub = {
        status: 'active',
        endDate: new Date('2026-11-16T00:00:00.000Z'),
        graceDays: 7,
      };
      expect(getSubscriptionState(sub, baseDate)).toBe('grace');
    });

    it('returns expired when beyond grace period', () => {
      // Expired 8 days ago, graceDays = 7
      const sub = {
        status: 'active',
        endDate: new Date('2026-11-15T00:00:00.000Z'),
        graceDays: 7,
      };
      expect(getSubscriptionState(sub, baseDate)).toBe('expired');
    });
  });
});
