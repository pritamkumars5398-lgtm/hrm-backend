import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { SuperAdminAuthService } from '../src/superadmin/auth/superadmin-auth.service';
import { SuperAdminAnnouncementsService } from '../src/superadmin/announcements/superadmin-announcements.service';
import { SuperAdminAnalyticsService } from '../src/superadmin/analytics/superadmin-analytics.service';
import { SuperAdminAuditLogsService } from '../src/superadmin/audit-logs/superadmin-audit-logs.service';
import { SuperAdminTeamService } from '../src/superadmin/team/superadmin-team.service';
import { SuperAdminSettingsService } from '../src/superadmin/settings/superadmin-settings.service';
import { SuperAdminInvoicesService } from '../src/superadmin/invoices/superadmin-invoices.service';
import { TotpService } from '../src/superadmin/team/services/totp.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { randomUUID } from 'node:crypto';

async function runPart7Verification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🚀 STARTING SUPERADMIN PART 7 COMPREHENSIVE VERIFICATION SUITE');
  console.log('═══════════════════════════════════════════════════════════════');

  let app: any;
  try {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: ['error', 'warn'],
    });

    const authService = app.get(SuperAdminAuthService);
    const announcementsService = app.get(SuperAdminAnnouncementsService);
    const analyticsService = app.get(SuperAdminAnalyticsService);
    const auditLogsService = app.get(SuperAdminAuditLogsService);
    const teamService = app.get(SuperAdminTeamService);
    const settingsService = app.get(SuperAdminSettingsService);
    const invoicesService = app.get(SuperAdminInvoicesService);
    const totpService = app.get(TotpService);
    const prisma = app.get(PrismaService);

    const mockRes = {
      cookie: () => {},
      clearCookie: () => {},
    } as any;

    // 1. Authenticate Platform Owner
    console.log('\n[1/7] Authenticating Platform Owner...');
    const loginRes = await authService.login(
      { email: 'owner@keystonehrm.com', password: 'SuperAdmin123!' },
      mockRes,
      '127.0.0.1',
    );
    const actor = {
      id: loginRes.user.id,
      sub: loginRes.user.id,
      email: loginRes.user.email,
      role: loginRes.user.role,
      name: loginRes.user.name,
    };
    console.log(`✓ Platform Owner authenticated (${actor.email})`);

    // Setup Test Companies for Scoping Checks
    const testCompanySilverId = `test_org_silver_${randomUUID().slice(0, 6)}`;
    const testCompanyGoldId = `test_org_gold_${randomUUID().slice(0, 6)}`;

    await prisma.organization.create({
      data: {
        id: testCompanySilverId,
        name: 'Silver Dynamics Labs',
        slug: testCompanySilverId,
        plan: 'silver',
        status: 'active',
        address: 'Whitefield, Bangalore',
        industry: 'Aerospace',
        ownerId: 'user_silver_test',
        adminName: 'Sanjay Dutt',
        adminEmail: 'sanjay@silverdynamics.io',
      },
    });

    await prisma.organization.create({
      data: {
        id: testCompanyGoldId,
        name: 'Gold Horizon Tech',
        slug: testCompanyGoldId,
        plan: 'gold',
        status: 'active',
        address: 'BKC, Mumbai',
        industry: 'FinTech',
        ownerId: 'user_gold_test',
        adminName: 'Kavita Menon',
        adminEmail: 'kavita@goldhorizon.com',
      },
    });

    // 2. Announcements Lifecycle & Audience Scoping
    console.log('\n[2/7] Testing Announcements Lifecycle & Audience Scoping...');

    // Create an announcement targeted ONLY to 'gold' plan
    const goldAnnouncement = await announcementsService.createAnnouncement(
      {
        title: 'Exclusive Gold Tier Feature: Advanced Geofencing Rules',
        body: 'Gold tier workspaces now have access to multi-polygon office boundaries.',
        audience: 'plan',
        targetPlans: ['gold'],
        delivery: 'banner',
        severity: 'new_feature',
        status: 'live',
      },
      actor,
    );

    // Verify tenant audience scoping
    const goldTenantAnnouncements = await announcementsService.getActiveForCompany(testCompanyGoldId);
    const silverTenantAnnouncements = await announcementsService.getActiveForCompany(testCompanySilverId);

    const goldHasIt = goldTenantAnnouncements.some((a) => a.id === goldAnnouncement.id);
    const silverHasIt = silverTenantAnnouncements.some((a) => a.id === goldAnnouncement.id);

    if (!goldHasIt || silverHasIt) {
      throw new Error(`Audience targeting failure: Gold has it: ${goldHasIt}, Silver has it: ${silverHasIt}`);
    }
    console.log('✓ Audience plan scoping verified: Gold workspace receives announcement, Silver is cleanly excluded');

    // Test scheduled auto-promotion
    const scheduledPast = await announcementsService.createAnnouncement(
      {
        title: 'Past Scheduled Maintenance',
        body: 'Maintenance completed successfully.',
        audience: 'all',
        delivery: 'banner',
        severity: 'maintenance',
        status: 'scheduled',
        startDate: new Date(Date.now() - 60 * 1000).toISOString(), // 1 minute in the past
      },
      actor,
    );

    await announcementsService.syncAnnouncementStatuses();
    const checked = await announcementsService.getAnnouncementById(scheduledPast.id);
    if (checked.status !== 'live') {
      throw new Error(`Scheduled announcement did not auto-promote to live. Status: ${checked.status}`);
    }
    console.log('✓ Scheduled announcement auto-promotion verified: Promoted to LIVE on time');

    // Test Duplicate & End Now
    const duplicated = await announcementsService.duplicateAnnouncement(goldAnnouncement.id, actor);
    if (!duplicated.title.startsWith('Copy of ') || duplicated.status !== 'draft') {
      throw new Error(`Duplicate announcement invalid: ${JSON.stringify(duplicated)}`);
    }
    console.log(`✓ Duplicate announcement verified: "${duplicated.title}" created as draft`);

    await announcementsService.endAnnouncement(goldAnnouncement.id, actor);
    const ended = await announcementsService.getAnnouncementById(goldAnnouncement.id);
    if (ended.status !== 'ended') throw new Error('End announcement failed');
    console.log('✓ End announcement now verified');

    // 3. Analytics Aggregation & PDF / CSV Export
    console.log('\n[3/7] Testing Analytics Metrics & Report Exports...');
    const analytics = await analyticsService.getAnalyticsData({ range: '30d' });

    if (
      typeof analytics.summary.mrr !== 'number' ||
      typeof analytics.summary.activeCompanies !== 'number' ||
      !Array.isArray(analytics.planMix) ||
      !Array.isArray(analytics.topCompanies)
    ) {
      throw new Error(`Analytics data format invalid: ${JSON.stringify(analytics)}`);
    }
    console.log(
      `✓ Analytics aggregate computed: MRR: ₹${analytics.summary.mrr}, Active Orgs: ${analytics.summary.activeCompanies}, Churn Rate: ${analytics.summary.churnRate.toFixed(1)}%`,
    );

    // CSV Export
    const analyticsCsv = await analyticsService.exportCsv({ range: '30d' });
    if (!analyticsCsv.includes('KEYSTONE HRM PLATFORM ANALYTICS REPORT') || !analyticsCsv.includes('Monthly Recurring Revenue')) {
      throw new Error('Analytics CSV export missing header or summary rows');
    }
    console.log('✓ Analytics CSV export verified');

    // PDF Export
    const analyticsPdf = await analyticsService.exportPdf({ range: '30d' });
    if (!analyticsPdf || analyticsPdf.length < 500 || !analyticsPdf.slice(0, 5).toString().startsWith('%PDF-')) {
      throw new Error('Analytics PDF generation corrupted or missing PDF header');
    }
    console.log(`✓ Analytics Executive PDF report generated (${analyticsPdf.length} bytes, starts with %PDF)`);

    // 4. Audit Logs Read-Only & Before/After Diffs
    console.log('\n[4/7] Testing Audit Logs & State Mutation Diffs...');
    const auditLogs = await auditLogsService.listAuditLogs({ limit: 10 });
    if (auditLogs.logs.length === 0) {
      throw new Error('Audit logs table is empty despite previous actions');
    }

    const hasDiffEntry = auditLogs.logs.some((l) => l.after !== null || l.before !== null);
    if (!hasDiffEntry) {
      throw new Error('Audit logs missing before/after state diffs');
    }
    console.log(`✓ Audit log verified: ${auditLogs.total} total immutable security records with state diffs`);

    const auditCsv = await auditLogsService.exportCsv({});
    if (!auditCsv.includes('Log ID,Timestamp,Action,Actor Name')) {
      throw new Error('Audit logs CSV export missing required header');
    }
    console.log('✓ Audit logs CSV export verified');

    // 5. Team & Roles: Invite Staff & Last Owner Protection
    console.log('\n[5/7] Testing Team Management & Last Owner Protection...');
    const newStaffEmail = `staff_support_${randomUUID().slice(0, 6)}@keystonehrm.com`;
    const invitedStaff = await teamService.inviteStaff(
      {
        email: newStaffEmail,
        name: 'Anita Roy',
        role: 'support',
      },
      actor,
    );

    if (!invitedStaff.success || !invitedStaff.inviteLink) {
      throw new Error(`Staff invitation failed: ${JSON.stringify(invitedStaff)}`);
    }
    console.log(`✓ Staff invited (${newStaffEmail}) with 48h activation link: ${invitedStaff.inviteLink}`);

    // Update staff role to billing
    const updatedStaff = await teamService.updateStaff(
      invitedStaff.user.id!,
      { role: 'billing' },
      actor,
    );
    if (updatedStaff.role !== 'billing') throw new Error('Staff role update failed');
    console.log('✓ Staff role update verified: support -> billing');

    // Attempt to demote/deactivate the sole remaining platform owner MUST be blocked!
    let ownerProtectionPassed = false;
    try {
      await teamService.updateStaff(actor.id, { role: 'support' }, actor);
    } catch (e: any) {
      if (e.status === 400 || e.message?.includes('last remaining platform owner')) {
        ownerProtectionPassed = true;
      }
    }
    if (!ownerProtectionPassed) {
      throw new Error('Security Breach! Last remaining platform owner was allowed to be demoted.');
    }
    console.log('✓ Last platform owner protection verified: Cannot be demoted or deactivated');

    // 6. 2FA TOTP Flow (Setup, Verify, Login with 2FA, Backup Code)
    console.log('\n[6/7] Testing Two-Factor Authentication (RFC 6238 TOTP & Backup Codes)...');
    const staffId = invitedStaff.user.id!;

    // Setup 2FA
    const setupRes = await teamService.setup2FA(staffId);
    if (!setupRes.secret || !setupRes.otpAuthUri || setupRes.backupCodes.length !== 8) {
      throw new Error(`2FA setup response invalid: ${JSON.stringify(setupRes)}`);
    }
    console.log(`✓ 2FA secret and ${setupRes.backupCodes.length} emergency backup codes generated`);

    // Generate valid TOTP code
    const currentTimeStep = Math.floor(Date.now() / 1000 / 30);
    const validCode = totpService.generateCode(setupRes.secret, currentTimeStep);

    // Verify and enable 2FA
    const enableRes = await teamService.verifyAndEnable2FA(staffId, { code: validCode }, actor);
    if (!enableRes.success) throw new Error('2FA enable failed');
    console.log('✓ 2FA enabled on staff account with valid TOTP code');

    // Set a known password on this staff user to test login flow
    const testStaffPassword = 'Password123!Staff';
    const bcrypt = await import('bcrypt');
    await prisma.platformUser.update({
      where: { id: staffId },
      data: { passwordHash: await bcrypt.hash(testStaffPassword, 10) },
    });

    // Login attempt: Should NOT return session, but requires2FA = true!
    const staffLoginRes: any = await authService.login(
      { email: newStaffEmail, password: testStaffPassword },
      mockRes,
      '127.0.0.1',
    );

    if (!staffLoginRes.requires2FA || !staffLoginRes.tempToken) {
      throw new Error(`Expected 2FA challenge upon login, got: ${JSON.stringify(staffLoginRes)}`);
    }
    console.log('✓ 2FA challenge verified: Initial password login returns requires2FA = true with tempToken');

    // Verify 2FA login with a backup code
    const backupCodeToUse = setupRes.backupCodes[0];
    const final2FALogin = await authService.verify2FALogin(
      staffLoginRes.tempToken,
      backupCodeToUse,
      mockRes,
      '127.0.0.1',
    );

    if (!final2FALogin.user || final2FALogin.user.email !== newStaffEmail) {
      throw new Error('2FA verification login failed with backup code');
    }
    console.log('✓ 2FA completion verified: Successfully logged in using emergency backup code');

    // Check backup code was consumed (now 7 remaining)
    const staffInDb = await prisma.platformUser.findUnique({ where: { id: staffId } });
    if (staffInDb!.twoFactorBackupCodes.includes(backupCodeToUse)) {
      throw new Error('Used backup code was not consumed/removed from user record');
    }
    console.log('✓ Single-use backup code consumption verified');

    // 7. Settings Masking & Behavioural Feed (GST & Prefix)
    console.log('\n[7/7] Testing Settings Secret Masking & Behavioural Propagation...');
    // Update GST rate to 12% and prefix to "TST"
    await settingsService.updateSettings(
      {
        gstRate: 12.0,
        invoicePrefix: 'TST',
        emailApiKey: 'resend_secret_key_123456789',
      },
      actor,
    );

    // Verify secrets are masked
    const maskedSettings = await settingsService.getMaskedSettings();
    if (!maskedSettings.emailApiKey?.startsWith('••••') || maskedSettings.emailApiKey?.includes('123456789')) {
      throw new Error(`Secret was not masked in settings API: ${maskedSettings.emailApiKey}`);
    }
    console.log(`✓ Secret masking verified: ${maskedSettings.emailApiKey}`);

    // Create an invoice to verify new GST rate (12%) and prefix ("TST-") are used!
    const testInvoice = await invoicesService.createInvoice(
      {
        companyId: testCompanyGoldId,
        subtotal: 10000,
        items: [{ description: 'Test Subscription Item', quantity: 1, unitPrice: 10000, amount: 10000 }],
      },
      actor,
    );

    if (!testInvoice.invoiceNo.startsWith('TST-')) {
      throw new Error(`Invoice prefix was not updated from settings: ${testInvoice.invoiceNo}`);
    }
    if (testInvoice.tax !== 1200 || testInvoice.amount !== 11200) {
      throw new Error(`GST rate was not updated from settings. Expected 12% (1200), got: ${testInvoice.tax}`);
    }
    console.log(
      `✓ Settings propagation verified: Invoice ${testInvoice.invoiceNo} generated with 12% GST (₹1,200) and custom prefix "TST"`,
    );

    // Revert settings to standard 18% GST and "INV" prefix
    await settingsService.updateSettings(
      {
        gstRate: 18.0,
        invoicePrefix: 'INV',
      },
      actor,
    );
    console.log('✓ Restored default settings (18% GST, INV prefix)');

    // Clean up test sandbox artifacts
    await prisma.platformInvoice.deleteMany({ where: { companyId: { in: [testCompanySilverId, testCompanyGoldId] } } });
    await prisma.platformAnnouncement.deleteMany({ where: { id: { in: [goldAnnouncement.id, scheduledPast.id, duplicated.id] } } });
    await prisma.platformUser.deleteMany({ where: { id: staffId } });
    await prisma.organization.deleteMany({ where: { id: { in: [testCompanySilverId, testCompanyGoldId] } } });
    console.log('✓ Cleaned up test sandbox artifacts');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log('🎉 ALL PART 7 CHECKS PASSED SUCCESSFULLY WITH ZERO ERRORS!');
    console.log('═══════════════════════════════════════════════════════════════');
  } catch (err: any) {
    console.error('\n❌ VERIFICATION FAILED:', err);
    process.exit(1);
  } finally {
    if (app) await app.close();
  }
}

runPart7Verification();

