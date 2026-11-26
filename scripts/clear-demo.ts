import { PrismaClient } from '@prisma/client';

async function clearDemo() {
  const prisma = new PrismaClient();
  await prisma.$connect();
  console.log('Connecting to database to remove demo seeded data (isDemo: true)...');

  const [delAnn, delLogs, delEnq, delTickets, delInvoices, delSubs, delOrgs] =
    await Promise.all([
      prisma.platformAnnouncement.deleteMany({ where: { isDemo: true } }),
      prisma.messageLog.deleteMany({ where: { isDemo: true } }),
      prisma.platformEnquiry.deleteMany({ where: { isDemo: true } }),
      prisma.platformSupportTicket.deleteMany({ where: { isDemo: true } }),
      prisma.platformInvoice.deleteMany({ where: { isDemo: true } }),
      // Keep primary tenant org-alderway intact, remove others
      prisma.subscription.deleteMany({
        where: { isDemo: true, companyId: { not: 'org-alderway' } },
      }),
      prisma.organization.deleteMany({
        where: { isDemo: true, id: { not: 'org-alderway' } },
      }),
    ]);

  // Clean Alderway demo flag
  await prisma.organization.updateMany({
    where: { id: 'org-alderway' },
    data: { isDemo: false },
  });
  await prisma.subscription.updateMany({
    where: { companyId: 'org-alderway' },
    data: { isDemo: false },
  });

  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🧹 DEMO DATA PURGED CLEANLY:');
  console.log(`- Announcements deleted: ${delAnn.count}`);
  console.log(`- Message logs deleted:  ${delLogs.count}`);
  console.log(`- Enquiries deleted:     ${delEnq.count}`);
  console.log(`- Tickets deleted:       ${delTickets.count}`);
  console.log(`- Invoices deleted:      ${delInvoices.count}`);
  console.log(`- Subscriptions deleted: ${delSubs.count}`);
  console.log(`- Organizations deleted: ${delOrgs.count}`);
  console.log('✓ Alderway Labs primary tenant organization preserved.');
  console.log('═══════════════════════════════════════════════════════════════');

  await prisma.$disconnect();
}

clearDemo().catch((e) => {
  console.error('❌ Demo clearing failed:', e);
  process.exit(1);
});

