import { PrismaClient } from '@prisma/client';
import { SuperAdminService } from '../src/superadmin/superadmin.service';
import { DEFAULT_PLANS } from '../src/superadmin/constants/plans.constant';

async function main() {
  const prisma = new PrismaClient();
  await prisma.$connect();
  console.log('Connected to MongoDB via Prisma.');

  const service = new SuperAdminService(prisma as any);

  console.log('\n--- FIRST RUN: SEED PLANS & BACKFILL SUBSCRIPTIONS ---');
  const seed1 = await service.seedPlans();
  console.log('Seed Run 1 Result:', seed1);

  const backfill1 = await service.backfillSubscriptions();
  console.log('Backfill Run 1 Result:', backfill1);

  console.log('\n--- SECOND RUN: VERIFY IDEMPOTENCY (NO DUPLICATES) ---');
  const seed2 = await service.seedPlans();
  console.log('Seed Run 2 Result:', seed2);

  const backfill2 = await service.backfillSubscriptions();
  console.log('Backfill Run 2 Result:', backfill2);

  console.log('\n--- INSPECTING SEEDED PLANS IN DB ---');
  const plans = await prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } });
  console.log(`Total plans in DB: ${plans.length}`);
  for (const p of plans) {
    console.log(`- Plan [${p.key.toUpperCase()}]:`);
    console.log(`  Name: ${p.name}`);
    console.log(`  Monthly: ₹${p.monthlyPrice}, Yearly: ₹${p.yearlyPrice}`);
    console.log(`  Employees: ${p.employeeLimit}, Admin seats: ${p.adminSeatLimit}, Storage: ${p.storageGB}GB`);
    console.log(`  Support: ${p.supportLevel}, Trial: ${p.trialDays} days, Active: ${p.isActive}`);
    console.log(`  Feature keys count: ${Object.keys(p.features as object).length}`);
  }

  console.log('\n--- INSPECTING SUBSCRIPTIONS IN DB ---');
  const subs = await prisma.subscription.findMany();
  console.log(`Total subscriptions in DB: ${subs.length}`);
  for (const s of subs) {
    console.log(`- Sub ${s.id} for Company ${s.companyId}: Plan=${s.planKey}, Status=${s.status}, EndDate=${s.endDate.toISOString()}`);
  }

  console.log('\n--- INSPECTING ORGANIZATIONS IN DB ---');
  const orgs = await prisma.organization.findMany();
  console.log(`Total organizations in DB: ${orgs.length}`);
  for (const o of orgs) {
    console.log(`- Org ${o.id} (${o.name}): slug=${o.slug}, plan=${o.plan}, status=${o.status}`);
  }

  // Assertions
  if (plans.length !== 3) {
    throw new Error(`Expected exactly 3 plans, found ${plans.length}`);
  }
  if (backfill2.updated !== 0) {
    throw new Error(`Expected 0 updates on second backfill run, got ${backfill2.updated}`);
  }
  if (backfill2.skipped !== orgs.length) {
    throw new Error(`Expected all ${orgs.length} orgs to be skipped on second run, got ${backfill2.skipped}`);
  }

  console.log('\n✅ Verification PASSED: Plans seeded and Backfill is 100% idempotent!');
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('❌ Verification failed:', e);
  process.exit(1);
});

