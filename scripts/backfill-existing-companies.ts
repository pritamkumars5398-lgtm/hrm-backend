import { PrismaClient } from '@prisma/client';

/**
 * Idempotent migration script: backfills optional registration/profile fields
 * on existing companies (e.g. Alderway Labs, Anu Atelier) with safe defaults
 * and sets status = 'active' and onboardingCompleted = true so existing admins
 * are never shown the new-user onboarding checklist or trial banner by mistake.
 */
async function main() {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const allOrgs = await prisma.organization.findMany();
  const orgs = allOrgs.filter((org) => org.source !== 'self-signup');

  let updated = 0;
  for (const org of orgs) {
    await prisma.organization.update({
      where: { id: org.id },
      data: {
        status: 'active',
        onboardingCompleted: true,
        onboardingChecklistDismissed: true,
        plan: org.plan || 'silver',
        planId: org.planId || org.plan || 'silver',
        leaveAnnualDays: org.leaveAnnualDays ?? 25,
        leaveSickDays: org.leaveSickDays ?? 10,
        leavePersonalDays: org.leavePersonalDays ?? 5,
        workingDays:
          org.workingDays && org.workingDays.length > 0
            ? org.workingDays
            : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        timeZone: org.timeZone || 'Asia/Kolkata',
        financialYearStart: org.financialYearStart || 'April',
        currency: org.currency || 'INR',
        departments:
          org.departments && org.departments.length > 0
            ? org.departments
            : ['Engineering', 'HR', 'Operations'],
      },
    });
    updated++;
    console.log(`Backfilled ${org.id} (${org.name}) -> active, onboardingCompleted=true`);
  }

  console.log(`Done. Updated ${updated} existing organization(s).`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
