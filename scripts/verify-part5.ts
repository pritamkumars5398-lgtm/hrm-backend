import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { SuperAdminAuthService } from '../src/superadmin/auth/superadmin-auth.service';
import { SuperAdminCommunicationService } from '../src/superadmin/communication/superadmin-communication.service';
import { SuperAdminSubscriptionsService } from '../src/superadmin/subscriptions/superadmin-subscriptions.service';
import { SuperAdminPlansService } from '../src/superadmin/plans/superadmin-plans.service';
import { SuperAdminCompaniesService } from '../src/superadmin/companies/superadmin-companies.service';
import { PlatformEmailProvider } from '../src/superadmin/communication/providers/email.provider';
import { PlatformWhatsAppProvider } from '../src/superadmin/communication/providers/whatsapp.provider';
import { formatToE164, isValidEmail } from '../src/superadmin/communication/utils/phone-utils';
import { maskRecipient } from '../src/superadmin/communication/utils/masking-utils';
import { interpolateTemplate } from '../src/superadmin/communication/utils/template-interpolator';
import { PrismaService } from '../src/prisma/prisma.service';
import { CronController } from '../src/superadmin/cron/cron.controller';
import { WebhooksController } from '../src/superadmin/webhooks/webhooks.controller';
import { UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

async function runPart5Verification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🚀 STARTING SUPERADMIN PART 5 COMPREHENSIVE VERIFICATION SUITE');
  console.log('═══════════════════════════════════════════════════════════════');

  let app: any;
  try {
    app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
    const authService = app.get(SuperAdminAuthService);
    const commService = app.get(SuperAdminCommunicationService);
    const subService = app.get(SuperAdminSubscriptionsService);
    const plansService = app.get(SuperAdminPlansService);
    const companiesService = app.get(SuperAdminCompaniesService);
    const emailProvider = app.get(PlatformEmailProvider);
    const waProvider = app.get(PlatformWhatsAppProvider);
    const cronController = app.get(CronController);
    const webhooksController = app.get(WebhooksController);
    const prisma = app.get(PrismaService);

    const mockRes = {
      cookie: () => {},
      clearCookie: () => {},
    } as any;
    // 1. Authenticate Actor
    console.log('\n[1/10] Authenticating Platform Owner...');
    const loginRes = await authService.login(
      { email: 'owner@keystonehrm.com', password: 'SuperAdmin123!' },
      mockRes,
      '127.0.0.1',
    );
    const actor = {
      sub: loginRes.user.id,
      email: loginRes.user.email,
      role: loginRes.user.role,
      name: loginRes.user.name,
    };
    console.log(`✓ Platform Owner authenticated (${actor.email})`);

    // 2. Unit Verification: Phone, Email, Masking, and Interpolator
    console.log('\n[2/10] Verifying Phone Validation, Email Parsing, Masking, and Interpolation...');
    const p1 = formatToE164('9876543210');
    if (!p1.valid || p1.formatted !== '+919876543210') {
      throw new Error(`Failed E.164 conversion for 10-digit Indian number: ${JSON.stringify(p1)}`);
    }
    const p2 = formatToE164('+91 98765-43210');
    if (!p2.valid || p2.formatted !== '+919876543210') {
      throw new Error(`Failed cleaned E.164 conversion: ${JSON.stringify(p2)}`);
    }
    const p3 = formatToE164('1234');
    if (p3.valid) throw new Error('Short invalid number was incorrectly accepted');
    console.log('✓ E.164 Phone normalization tested (10-digit, formatted, invalid)');

    if (!isValidEmail('owner@keystonehrm.com') || isValidEmail('not-an-email')) {
      throw new Error('Email validation failed');
    }
    console.log('✓ RFC 5322 Email regex validator verified');

    const mEmail = maskRecipient('john.doe@company.com', 'email');
    if (mEmail !== 'jo***@company.com') throw new Error(`Email masking mismatch: ${mEmail}`);
    const mPhone = maskRecipient('+919876543210', 'whatsapp');
    if (!mPhone.includes('***')) throw new Error(`Phone masking mismatch: ${mPhone}`);
    console.log(`✓ Recipient masking verified (${mEmail}, ${mPhone})`);

    const interp = interpolateTemplate('Hello {{company_name}}, your {{plan}} plan expires in {{days_left}} days.', {
      company_name: 'Acme Corp',
      plan: 'GOLD',
      days_left: 7,
    });
    if (interp !== 'Hello Acme Corp, your GOLD plan expires in 7 days.') {
      throw new Error(`Interpolation mismatch: ${interp}`);
    }
    console.log('✓ Template mustache tag interpolation verified');

    // 3. Provider Adapters & Mock Mode
    console.log('\n[3/10] Verifying Email & WhatsApp Provider Adapters (Mock Mode)...');
    const mailRes = await emailProvider.sendEmail({
      to: 'client@example.com',
      subject: 'Test Verification Email',
      html: '<p>Keystone HRM Mock Test</p>',
    });
    if (!mailRes.success || !mailRes.isMock) {
      throw new Error(`Email provider failed or not in mock mode: ${JSON.stringify(mailRes)}`);
    }
    console.log(`✓ Email Provider verified in mock mode (msgId: ${mailRes.messageId})`);

    const waRes = await waProvider.sendWhatsAppTemplate({
      to: '+919876543210',
      templateName: 'keystone_expiring_soon',
      language: 'en',
      variables: ['Admin', 'Acme', 'Gold', '7', '01 Dec 2026', 'https://hrm.app/billing'],
    });
    if (!waRes.success || !waRes.isMock) {
      throw new Error(`WhatsApp provider failed or not in mock mode: ${JSON.stringify(waRes)}`);
    }
    console.log(`✓ WhatsApp Provider verified in mock mode (msgId: ${waRes.messageId})`);

    // 4. Default Seeding & Rules / Templates CRUD
    console.log('\n[4/10] Verifying Default Reminder Rules and Message Templates...');
    await commService.ensureDefaults();
    const rules = await commService.getReminderRules();
    console.log(`✓ Total Reminder Rules seeded: ${rules.length} (expected 8)`);
    if (rules.length < 8) throw new Error(`Expected at least 8 rules, got ${rules.length}`);

    const templates = await commService.getTemplates();
    console.log(`✓ Total Message Templates seeded: ${templates.length} (expected at least 16)`);
    if (templates.length < 16) throw new Error(`Expected at least 16 templates, got ${templates.length}`);

    // Update a rule
    const ruleToUpdate = rules[0];
    const updatedRule = await commService.updateReminderRule(
      ruleToUpdate.id,
      { isActive: !ruleToUpdate.isActive },
      actor as any,
      '127.0.0.1',
    );
    console.log(`✓ Updated rule ${ruleToUpdate.name} active state -> ${updatedRule.isActive}`);
    // Restore
    await commService.updateReminderRule(ruleToUpdate.id, { isActive: ruleToUpdate.isActive }, actor as any);

    // 5. Test Send Endpoint
    console.log('\n[5/10] Testing "Send Test To Me" API (/api/superadmin/communication/send-test)...');
    const testMail = await commService.sendTestMessage(
      {
        templateName: 'expiring_soon',
        channel: 'email',
        to: 'owner@keystonehrm.com',
      },
      actor as any,
      '127.0.0.1',
    );
    if (!testMail.success) throw new Error('Test email dispatch failed');
    console.log('✓ Test email dispatched successfully with sample company data');

    const testWa = await commService.sendTestMessage(
      {
        templateName: 'expiring_soon',
        channel: 'whatsapp',
        to: '+919876543210',
      },
      actor as any,
      '127.0.0.1',
    );
    if (!testWa.success) throw new Error('Test WhatsApp dispatch failed');
    console.log('✓ Test WhatsApp dispatched successfully with sample company data');

    // 6. Cron Security (Header authentication)
    console.log('\n[6/10] Verifying Cron Security Header (/api/cron/subscription-reminders)...');
    // Without secret header when CRON_SECRET is set
    process.env.CRON_SECRET = 'super-secret-cron-token-999';
    let blocked = false;
    try {
      await cronController.handleSubscriptionReminders(undefined, 'wrong-token');
    } catch (err: any) {
      if (err instanceof UnauthorizedException || err.status === 401) {
        blocked = true;
      }
    }
    if (!blocked) throw new Error('Cron endpoint allowed execution without valid CRON_SECRET');
    console.log('✓ Cron endpoint rejected unauthorized call with 401 Unauthorized');

    // With secret header
    const authorizedCron = await cronController.handleSubscriptionReminders(
      undefined,
      'super-secret-cron-token-999',
    );
    if (authorizedCron.status !== 'success') {
      throw new Error(`Cron execution returned non-success: ${JSON.stringify(authorizedCron)}`);
    }
    console.log('✓ Cron endpoint authorized and executed successfully with CRON_SECRET');

    // 7. Lifecycle Reminders & Idempotency Testing
    console.log('\n[7/10] Setting up Test Companies for IST Boundary Rules & Idempotency...');
    const testSuffix = randomUUID().slice(0, 6);
    const testOrgId = `org_test_${testSuffix}`;

    // Target expiry date: 15 days from today
    const expiry15 = new Date();
    expiry15.setDate(expiry15.getDate() + 15);

    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: `Test Reminder Corp ${testSuffix}`,
        slug: `test-remind-${testSuffix}`,
        industry: 'Testing',
        size: '1-25',
        address: 'Bangalore, Karnataka',
        ownerId: 'usr_test',
        adminName: 'Alice Admin',
        adminEmail: `alice_${testSuffix}@example.com`,
        adminPhone: '+919876543210',
        plan: 'silver',
        status: 'active',
        optOutEmail: false,
        optOutWhatsApp: false,
      },
    });

    const subId = `sub_test_${testSuffix}`;
    await prisma.subscription.create({
      data: {
        id: subId,
        companyId: testOrgId,
        planKey: 'silver',
        billingCycle: 'monthly',
        startDate: new Date(),
        endDate: expiry15,
        status: 'expiring',
        autoRenew: true,
      },
    });

    console.log(`✓ Created test subscription expiring in 15 days (${testOrgId})`);

    // Run Daily Cron (First run)
    console.log('Running daily cron (Run 1)...');
    const cronRun1 = await commService.runDailyRemindersCron();
    console.log('Cron Run 1 summary:', {
      messagesCreated: cronRun1.messagesCreated,
      duplicatesPrevented: cronRun1.duplicatesPrevented,
    });

    // Check that message logs were created for test company
    const logs1 = await prisma.messageLog.findMany({
      where: { companyId: testOrgId },
    });
    console.log(`✓ Message logs recorded for ${testOrgId}: ${logs1.length} (channels dispatched)`);
    if (logs1.length === 0) throw new Error('Expected reminder message logs to be recorded');

    // Run Daily Cron a SECOND time -> Idempotency Check!
    console.log('Running daily cron (Run 2 - checking idempotency)...');
    const cronRun2 = await commService.runDailyRemindersCron();
    console.log('Cron Run 2 summary:', {
      messagesCreated: cronRun2.messagesCreated,
      duplicatesPrevented: cronRun2.duplicatesPrevented,
    });
    if (cronRun2.duplicatesPrevented === 0) {
      throw new Error('Idempotency check failed: expected duplicatesPrevented to be > 0 on rerun');
    }
    const logs2 = await prisma.messageLog.findMany({
      where: { companyId: testOrgId },
    });
    if (logs2.length !== logs1.length) {
      throw new Error('Duplicate messages were sent on second cron run! Idempotency violation.');
    }
    console.log('✓ STRICT IDEMPOTENCY CONFIRMED: Second cron run created 0 duplicates');

    // 8. Opt-Out Testing
    console.log('\n[8/10] Verifying Opt-Out Flags Enforcement...');
    await prisma.organization.update({
      where: { id: testOrgId },
      data: { optOutEmail: true, optOutWhatsApp: true },
    });

    const manualSendOptOut = await commService.sendManualReminder(
      {
        companyId: testOrgId,
        channel: 'both',
        templateName: 'expiring_soon',
        reason: 'Testing opt-out behavior',
      },
      actor as any,
    );

    const emailResult = manualSendOptOut.results.find((r: any) => r.channel === 'email');
    const waResult = manualSendOptOut.results.find((r: any) => r.channel === 'whatsapp');
    if (emailResult.status !== 'skipped' || waResult.status !== 'skipped') {
      throw new Error(`Opt-out not respected: ${JSON.stringify(manualSendOptOut)}`);
    }
    console.log('✓ Opt-Out flags correctly respected (both email & whatsapp skipped)');

    // 9. Manual Dispatch, Bulk Send, and Retry Action
    console.log('\n[9/10] Testing Manual Reminder, Bulk Send, and Retry Failure Handling...');
    await prisma.organization.update({
      where: { id: testOrgId },
      data: { optOutEmail: false, optOutWhatsApp: false },
    });

    const manualSend = await commService.sendManualReminder(
      {
        companyId: testOrgId,
        channel: 'email',
        templateName: 'expiring_soon',
        reason: 'Manual reminder test',
      },
      actor as any,
      '127.0.0.1',
    );
    if (!manualSend.results.some((r: any) => r.status === 'sent')) {
      throw new Error('Manual reminder dispatch failed');
    }
    console.log('✓ Single Manual Reminder dispatched and logged to audit log');

    const bulkSend = await commService.bulkSendReminders(
      {
        companyIds: [testOrgId],
        channel: 'email',
        templateName: 'expiring_soon',
      },
      actor as any,
      '127.0.0.1',
    );
    if (bulkSend.sent === 0) throw new Error('Bulk reminder dispatch failed');
    console.log(`✓ Bulk reminder dispatched: ${bulkSend.sent} sent, ${bulkSend.failed} failed`);

    // Create a failed log to test Retry
    const failedLogId = `msg_fail_${randomUUID().slice(0, 8)}`;
    await prisma.messageLog.create({
      data: {
        id: failedLogId,
        companyId: testOrgId,
        channel: 'email',
        template: 'expiring_soon',
        recipient: 'alice@example.com',
        status: 'failed',
        error: 'Simulated connection timeout',
        uniqueKey: `sim_fail_${Date.now()}`,
      },
    });

    const retryRes = await commService.retryMessage(failedLogId, actor as any, '127.0.0.1');
    if (retryRes.status !== 'sent' || retryRes.retryCount !== 1) {
      throw new Error(`Message retry did not update status properly: ${JSON.stringify(retryRes)}`);
    }
    console.log(`✓ Failed message retry succeeded (new status: ${retryRes.status}, retryCount: ${retryRes.retryCount})`);

    // 10. Webhooks & Event Hooks
    console.log('\n[10/10] Testing Webhooks & Event Hooks...');
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'test_webhook_token_123';
    const fakeRes = {
      status: (code: number) => ({
        send: (body: any) => ({ code, body }),
      }),
    } as any;
    const challengeRes = webhooksController.verifyWhatsAppWebhook(
      'subscribe',
      'test_webhook_token_123',
      'CHALLENGE_ACCEPTED_777',
      fakeRes,
    );
    if ((challengeRes as any)?.body !== 'CHALLENGE_ACCEPTED_777') {
      throw new Error('WhatsApp webhook challenge verification failed');
    }
    console.log('✓ WhatsApp webhook challenge verification verified');

    // Clean up test data
    await prisma.messageLog.deleteMany({ where: { companyId: testOrgId } });
    await prisma.subscription.deleteMany({ where: { companyId: testOrgId } });
    await prisma.organization.deleteMany({ where: { id: testOrgId } });
    console.log('✓ Cleaned up test sandbox artifacts');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log('🎉 ALL PART 5 CHECKS PASSED SUCCESSFULLY WITH ZERO ERRORS!');
    console.log('═══════════════════════════════════════════════════════════════');
  } catch (err: any) {
    console.error('\n❌ VERIFICATION FAILED:', err);
    process.exit(1);
  } finally {
    if (app) await app.close();
  }
}

runPart5Verification();
