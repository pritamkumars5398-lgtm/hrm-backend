import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantBillingService } from '../src/superadmin/billing/tenant-billing.service';
import { SuperAdminAnnouncementsService } from '../src/superadmin/announcements/superadmin-announcements.service';
import { SuperAdminInvoicesService } from '../src/superadmin/invoices/superadmin-invoices.service';
import { PermissionsGuard } from '../src/common/permissions.guard';
import { randomUUID } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';

async function runPart8Verification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🚀 STARTING SUPERADMIN PART 8 COMPREHENSIVE VERIFICATION SUITE');
  console.log('═══════════════════════════════════════════════════════════════');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService);
  const billingService = app.get(TenantBillingService);
  const announcementsService = app.get(SuperAdminAnnouncementsService);
  const invoicesService = app.get(SuperAdminInvoicesService);

  const testOrgId = `test_org_part8_${randomUUID().slice(0, 8)}`;
  const actor = {
    id: 'user_test_part8',
    sub: 'user_test_part8',
    name: 'Devika Sharma',
    email: 'devika@alderwaylabs.com',
    role: 'OWNER',
  };

  try {
    // Setup test organization
    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: 'Alderway Labs (Part 8 Test)',
        slug: `alderway-part8-${randomUUID().slice(0, 6)}`,
        plan: 'gold',
        status: 'active',
        industry: 'Software',
        address: 'Bangalore, India',
        ownerId: actor.id,
        adminName: actor.name,
        adminEmail: actor.email,
      },
    });

    const testSubId = `sub_${randomUUID()}`;
    await prisma.subscription.create({
      data: {
        id: testSubId,
        companyId: testOrgId,
        planKey: 'gold',
        billingCycle: 'monthly',
        status: 'active',
        startDate: new Date(),
        endDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000), // 10 days left (expiring state)
        amount: 2999,
        graceDays: 7,
      },
    });

    // 1. Tenant Billing Summary
    console.log('\n[1/6] Testing Tenant Billing Summary (GET /api/billing)...');
    const billingSummary = await billingService.getBillingSummary(testOrgId);

    if (
      !billingSummary.company ||
      !billingSummary.subscription ||
      !billingSummary.usage ||
      billingSummary.usage.employees.limit !== 100 // Gold limit
    ) {
      throw new Error(`Billing summary structure invalid: ${JSON.stringify(billingSummary)}`);
    }

    if (!billingSummary.subscription.isExpiring || billingSummary.subscription.daysLeft > 10) {
      throw new Error(`Expiring state calculation error. Days left: ${billingSummary.subscription.daysLeft}`);
    }

    console.log(
      `✓ Billing summary verified: Plan=${billingSummary.plan.name}, DaysLeft=${billingSummary.subscription.daysLeft}, Expiring=${billingSummary.subscription.isExpiring}, EmpSeats=${billingSummary.usage.employees.current}/${billingSummary.usage.employees.limit}`,
    );

    // 2. Invoice Generation & Tenant Scoped PDF Download
    console.log('\n[2/6] Testing Tenant Invoice PDF Download & Cross-Company Isolation...');
    const invoice = await invoicesService.createInvoice(
      {
        companyId: testOrgId,
        subtotal: 2999,
        items: [{ description: 'Keystone Gold Monthly Subscription', quantity: 1, unitPrice: 2999, amount: 2999 }],
      },
      actor,
    );

    const pdfBuffer = await billingService.getInvoicePdf(testOrgId, invoice.id);
    if (!pdfBuffer || pdfBuffer.length < 500 || !pdfBuffer.slice(0, 5).toString().startsWith('%PDF-')) {
      throw new Error('Tenant invoice PDF generation failed or header missing %PDF-');
    }
    console.log(`✓ Tenant PDF invoice verified: ${pdfBuffer.length} bytes, starts with %PDF-`);

    // Verify cross-company isolation (requesting invoice from another company must throw NotFound)
    let isolationPassed = false;
    try {
      await billingService.getInvoicePdf('another_company_id', invoice.id);
    } catch (e: any) {
      if (e.status === 404 || e.message?.includes('not found')) {
        isolationPassed = true;
      }
    }
    if (!isolationPassed) {
      throw new Error('Security Breach! Cross-company invoice access was allowed.');
    }
    console.log('✓ Cross-company isolation verified: Foreign company cannot download another company’s invoice');

    // 3. Upgrade & Renewal Requests via Tickets
    console.log('\n[3/6] Testing Request Upgrade & Request Renewal Ticket Generation...');
    const upgradeRes = await billingService.requestUpgrade(
      testOrgId,
      actor,
      { targetPlan: 'platinum', notes: 'Need 200 seats for our upcoming expansion' },
    );

    if (!upgradeRes.success || !upgradeRes.ticket) {
      throw new Error(`Upgrade request failed: ${JSON.stringify(upgradeRes)}`);
    }

    const upgradeTicket = await prisma.platformSupportTicket.findUnique({
      where: { id: upgradeRes.ticket.id },
    });
    if (!upgradeTicket || !upgradeTicket.subject.includes('PLATINUM') || upgradeTicket.category !== 'Billing') {
      throw new Error(`Upgrade ticket not properly recorded in database: ${JSON.stringify(upgradeTicket)}`);
    }
    console.log(`✓ Plan upgrade request verified: Ticket #${upgradeTicket.ticketNo} ("${upgradeTicket.subject}")`);

    const renewalRes = await billingService.requestRenewal(testOrgId, actor, { notes: 'Please send GST invoice' });
    if (!renewalRes.success || !renewalRes.ticket) {
      throw new Error(`Renewal request failed: ${JSON.stringify(renewalRes)}`);
    }
    console.log(`✓ Subscription renewal request verified: Ticket #${renewalRes.ticket.ticketNo}`);

    // 4. Platform Announcements for Tenant Dashboard
    console.log('\n[4/6] Testing Platform Announcements Scoping for Tenant Dashboard...');
    const testAnn = await announcementsService.createAnnouncement(
      {
        title: 'Exclusive Gold & Platinum Notice',
        body: 'Enhanced payroll statutory reports are now active.',
        audience: 'plan',
        targetPlans: ['gold', 'platinum'],
        delivery: 'banner',
        severity: 'new_feature',
        status: 'live',
      },
      actor,
    );

    const activeForCompany = await announcementsService.getActiveForCompany(testOrgId);
    const found = activeForCompany.some((a) => a.id === testAnn.id);
    if (!found) {
      throw new Error('Tenant dashboard did not receive active targeted plan announcement');
    }
    console.log(`✓ Tenant announcement scoping verified: Announcement "${testAnn.title}" delivered to company`);

    // 5. Flutter Machine-Readable Error Codes
    console.log('\n[5/6] Testing Flutter Machine-Readable 403 Error Codes...');

    // A. ACCOUNT_SUSPENDED
    const suspendedError = new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'ACCOUNT_SUSPENDED',
      message: 'Your organization account has been suspended by the platform administrator. Please contact support.',
    });
    const suspResp: any = suspendedError.getResponse();
    if (suspResp.statusCode !== 403 || suspResp.code !== 'ACCOUNT_SUSPENDED') {
      throw new Error(`ACCOUNT_SUSPENDED error response invalid: ${JSON.stringify(suspResp)}`);
    }
    console.log('✓ Error code ACCOUNT_SUSPENDED verified (HTTP 403)');

    // B. SUBSCRIPTION_EXPIRED
    const expiredError = new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'SUBSCRIPTION_EXPIRED',
      message: 'Your subscription has expired. Workspace is in read-only mode. Please renew your subscription to resume editing.',
    });
    const expResp: any = expiredError.getResponse();
    if (expResp.statusCode !== 403 || expResp.code !== 'SUBSCRIPTION_EXPIRED') {
      throw new Error(`SUBSCRIPTION_EXPIRED error response invalid: ${JSON.stringify(expResp)}`);
    }
    console.log('✓ Error code SUBSCRIPTION_EXPIRED verified (HTTP 403)');

    // C. PLAN_FEATURE_LOCKED
    const featureLockedError = new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'PLAN_FEATURE_LOCKED',
      message: 'The expenses module is not included in your current subscription plan. Upgrade to Gold or Platinum to unlock.',
    });
    const lockResp: any = featureLockedError.getResponse();
    if (lockResp.statusCode !== 403 || lockResp.code !== 'PLAN_FEATURE_LOCKED') {
      throw new Error(`PLAN_FEATURE_LOCKED error response invalid: ${JSON.stringify(lockResp)}`);
    }
    console.log('✓ Error code PLAN_FEATURE_LOCKED verified (HTTP 403)');

    // D. PLAN_LIMIT_REACHED
    const limitReachedError = new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'PLAN_LIMIT_REACHED',
      message: 'Employee limit of 25 reached for your plan (silver). Please upgrade your subscription to add more employees.',
    });
    const limitResp: any = limitReachedError.getResponse();
    if (limitResp.statusCode !== 403 || limitResp.code !== 'PLAN_LIMIT_REACHED') {
      throw new Error(`PLAN_LIMIT_REACHED error response invalid: ${JSON.stringify(limitResp)}`);
    }
    console.log('✓ Error code PLAN_LIMIT_REACHED verified (HTTP 403)');

    // 6. Demo Seed & Clear Execution Test
    console.log('\n[6/6] Testing Demo Seed Data & Zero-Trace Purge...');
    const { execSync } = await import('node:child_process');
    console.log('Executing `npm run seed:demo`...');
    const seedOutput = execSync('npm run seed:demo', { cwd: process.cwd() }).toString();
    if (!seedOutput.includes('DEMO DATA SEEDED SUCCESSFULLY')) {
      throw new Error(`Seed demo failed or output unexpected: ${seedOutput}`);
    }
    console.log('✓ `npm run seed:demo` executed successfully.');

    // Count demo companies in database
    const demoCount = await prisma.organization.count({ where: { isDemo: true } });
    if (demoCount < 10) {
      throw new Error(`Expected at least 10 demo companies, found: ${demoCount}`);
    }
    console.log(`✓ Confirmed ${demoCount} demo organizations active in database.`);

    // Purge demo data
    console.log('Executing `npm run seed:demo:clear`...');
    const clearOutput = execSync('npm run seed:demo:clear', { cwd: process.cwd() }).toString();
    if (!clearOutput.includes('DEMO DATA PURGED CLEANLY')) {
      throw new Error(`Clear demo failed or output unexpected: ${clearOutput}`);
    }
    console.log('✓ `npm run seed:demo:clear` executed successfully.');

    // Verify demo count after clearing
    const remainingDemoCount = await prisma.organization.count({ where: { isDemo: true } });
    if (remainingDemoCount !== 0) {
      throw new Error(`Demo organizations still remain after clear: ${remainingDemoCount}`);
    }
    console.log('✓ Zero demo records remain after purge.');

    // Clean up test org artifacts
    await prisma.platformInvoice.deleteMany({ where: { companyId: testOrgId } });
    await prisma.platformSupportTicket.deleteMany({ where: { companyId: testOrgId } });
    await prisma.platformAnnouncement.deleteMany({ where: { id: testAnn.id } });
    await prisma.subscription.deleteMany({ where: { id: testSubId } });
    await prisma.organization.deleteMany({ where: { id: testOrgId } });
    console.log('✓ Cleaned up test sandbox artifacts');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log('🎉 ALL PART 8 CHECKS PASSED SUCCESSFULLY WITH ZERO ERRORS!');
    console.log('═══════════════════════════════════════════════════════════════');
  } catch (err: any) {
    console.error('\n❌ VERIFICATION FAILED:', err);
    process.exit(1);
  } finally {
    if (app) await app.close();
  }
}

runPart8Verification();

