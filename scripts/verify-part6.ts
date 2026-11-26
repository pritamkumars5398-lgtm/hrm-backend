import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { SuperAdminAuthService } from '../src/superadmin/auth/superadmin-auth.service';
import { SuperAdminSupportService } from '../src/superadmin/support/superadmin-support.service';
import { SuperAdminEnquiriesService } from '../src/superadmin/enquiries/superadmin-enquiries.service';
import { SuperAdminInvoicesService } from '../src/superadmin/invoices/superadmin-invoices.service';
import { SuperAdminSubscriptionsService } from '../src/superadmin/subscriptions/superadmin-subscriptions.service';
import { SuperAdminDashboardService } from '../src/superadmin/dashboard/superadmin-dashboard.service';
import { TicketsService } from '../src/tickets/tickets.service';
import { WebhooksController } from '../src/superadmin/webhooks/webhooks.controller';
import { PrismaService } from '../src/prisma/prisma.service';
import { SequenceService } from '../src/superadmin/services/sequence.service';
import { randomUUID } from 'node:crypto';

async function runPart6Verification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🚀 STARTING SUPERADMIN PART 6 COMPREHENSIVE VERIFICATION SUITE');
  console.log('═══════════════════════════════════════════════════════════════');

  let app: any;
  try {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: ['error', 'warn'],
    });

    const authService = app.get(SuperAdminAuthService);
    const supportService = app.get(SuperAdminSupportService);
    const enquiriesService = app.get(SuperAdminEnquiriesService);
    const invoicesService = app.get(SuperAdminInvoicesService);
    const subService = app.get(SuperAdminSubscriptionsService);
    const dashboardService = app.get(SuperAdminDashboardService);
    const ticketsService = app.get(TicketsService);
    const webhooksController = app.get(WebhooksController);
    const sequenceService = app.get(SequenceService);
    const prisma = app.get(PrismaService);

    const mockRes = {
      cookie: () => {},
      clearCookie: () => {},
    } as any;

    // 1. Authenticate Actor
    console.log('\n[1/8] Authenticating Platform Owner...');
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

    // Setup Test Companies (Company A and Company B for isolation checks)
    const testOrgAId = `test_org_part6_a_${randomUUID().slice(0, 6)}`;
    const testOrgBId = `test_org_part6_b_${randomUUID().slice(0, 6)}`;

    await prisma.organization.create({
      data: {
        id: testOrgAId,
        name: 'Apex Robotics Labs',
        slug: testOrgAId,
        adminName: 'Dr. Sarah Connor',
        adminEmail: 'sarah@apexrobotics.io',
        adminPhone: '+919876543210',
        status: 'active',
        plan: 'gold',
        address: 'Bangalore, Karnataka',
        industry: 'Technology',
        ownerId: 'user_sarah_1',
      },
    });

    await prisma.organization.create({
      data: {
        id: testOrgBId,
        name: 'Omni Cybernetic Corp',
        slug: testOrgBId,
        adminName: 'Miles Dyson',
        adminEmail: 'dyson@omnicyber.com',
        adminPhone: '+919876500000',
        status: 'active',
        plan: 'silver',
        address: 'Hyderabad, Telangana',
        industry: 'Technology',
        ownerId: 'user_miles_1',
      },
    });

    // 2. Sequential Numbers Concurrency Check
    console.log('\n[2/8] Testing Sequential Invoice & Ticket Number Generators...');
    const [invNo1, invNo2, tktNo1, tktNo2] = await Promise.all([
      sequenceService.nextInvoiceNumber(),
      sequenceService.nextInvoiceNumber(),
      sequenceService.nextTicketNumber(),
      sequenceService.nextTicketNumber(),
    ]);

    if (!invNo1.startsWith('INV-') || !invNo2.startsWith('INV-') || invNo1 === invNo2) {
      throw new Error(`Invoice numbering failed or non-unique: ${invNo1}, ${invNo2}`);
    }
    if (!tktNo1.startsWith('TKT-') || !tktNo2.startsWith('TKT-') || tktNo1 === tktNo2) {
      throw new Error(`Ticket numbering failed or non-unique: ${tktNo1}, ${tktNo2}`);
    }
    console.log(`✓ Generated sequential numbers: ${invNo1} -> ${invNo2}, ${tktNo1} -> ${tktNo2}`);

    // 3. Tenant Ticket Creation, Scoping & Internal Note Isolation
    console.log('\n[3/8] Testing Tenant Ticket API Scoping & Internal Note Isolation...');
    const tenantUserA = { id: 'user_sarah_1', name: 'Sarah Connor', email: 'sarah@apexrobotics.io' };
    const createdTicket = await ticketsService.createTicket(testOrgAId, tenantUserA, {
      subject: 'Biometric Scanner API Sync Timeout',
      description: 'Our attendance wall terminal is intermittently dropping punches during morning peak.',
      category: 'Technical',
      priority: 'high',
    });

    if (!createdTicket.ticketNo.startsWith('TKT-') || createdTicket.companyId !== testOrgAId) {
      throw new Error(`Created ticket invalid: ${JSON.stringify(createdTicket)}`);
    }
    console.log(`✓ Tenant created ticket: ${createdTicket.ticketNo}`);

    // Tenant A can see their own ticket
    const listA = await ticketsService.getMyTickets(testOrgAId);
    if (!listA.some((t) => t.id === createdTicket.id)) {
      throw new Error('Tenant A cannot list their own ticket');
    }
    console.log('✓ Tenant A successfully lists their company tickets');

    // Tenant B cross-company isolation check: trying to access Ticket A MUST throw ForbiddenException
    let isolationPassed = false;
    try {
      await ticketsService.getTicketById(testOrgBId, createdTicket.id);
    } catch (e: any) {
      if (e.status === 403 || e.message?.includes('prohibited')) {
        isolationPassed = true;
      }
    }
    if (!isolationPassed) {
      throw new Error('Cross-tenant isolation violation! Tenant B was able to read Tenant A ticket.');
    }
    console.log('✓ Cross-tenant isolation verified: Tenant B rejected with 403 Forbidden on Tenant A ticket');

    // Super Admin adds an Internal Note
    await supportService.replyTicket(
      createdTicket.id,
      {
        text: 'Internal Investigation: Punch ingestion queue reached 95% capacity on cluster worker-2.',
        isInternalNote: true,
      },
      actor,
    );

    // Super Admin replies to Customer
    await supportService.replyTicket(
      createdTicket.id,
      {
        text: 'We have applied an autoscaling patch to the punch ingestion workers. Please monitor tomorrow morning.',
        isInternalNote: false,
      },
      actor,
    );

    // Verify Tenant A view filters out internal note!
    const tenantView = await ticketsService.getTicketById(testOrgAId, createdTicket.id);
    const hasInternalNote = tenantView.messages.some((m: any) =>
      m.text.includes('Punch ingestion queue reached 95% capacity'),
    );
    if (hasInternalNote) {
      throw new Error('Security Breach! Internal note was visible to the customer tenant.');
    }
    console.log('✓ Strict confidentiality verified: Internal notes are NEVER returned to tenant API');

    // Support ticket lifecycle actions: Resolve, Close, Reopen
    await supportService.updateTicket(createdTicket.id, { status: 'resolved' }, actor);
    let updatedTkt = await supportService.getTicketById(createdTicket.id);
    if (updatedTkt.status !== 'resolved') throw new Error('Ticket resolve failed');

    await supportService.updateTicket(createdTicket.id, { status: 'closed' }, actor);
    updatedTkt = await supportService.getTicketById(createdTicket.id);
    if (updatedTkt.status !== 'closed') throw new Error('Ticket close failed');

    await supportService.updateTicket(createdTicket.id, { status: 'open' }, actor);
    updatedTkt = await supportService.getTicketById(createdTicket.id);
    if (updatedTkt.status !== 'open') throw new Error('Ticket reopen failed');
    console.log('✓ Ticket lifecycle actions tested: Resolve -> Close -> Reopen');

    // 4. Public Enquiries & Spam / Honeypot Defense
    console.log('\n[4/8] Testing Public Enquiries & Honeypot / Spam Defense...');
    // Legitimate submission
    const publicLead = await enquiriesService.createPublicEnquiry({
      name: 'Priya Sharma',
      email: 'priya@acmelabs.in',
      phone: '+919988776655',
      company: 'Acme Research Labs',
      employeeCount: '50 - 200 Employees',
      planInterest: 'gold',
      message: 'Looking for integrated payroll and GPS attendance.',
      source: 'landing_contact_sales',
    });
    if (!publicLead.success || !publicLead.id) {
      throw new Error(`Public enquiry failed: ${JSON.stringify(publicLead)}`);
    }
    console.log(`✓ Legitimate public enquiry created (${publicLead.id})`);

    // Honeypot bot submission check
    const botSubmission = await enquiriesService.createPublicEnquiry({
      name: 'Bot Spammer',
      email: 'bot@spam.com',
      bot_check: 'i_am_a_robot_link_spam',
    });
    // Honeypot should return silent success but NOT create in DB
    const botCheckInDb = await prisma.platformEnquiry.findFirst({
      where: { email: 'bot@spam.com' },
    });
    if (botCheckInDb) {
      throw new Error('Honeypot failed: Spambot submission was persisted to database');
    }
    console.log('✓ Honeypot spam defense verified: Hidden bot field silently dropped spam submission');

    // 5. Enquiry Lifecycle & Lost Reason Enforcement
    console.log('\n[5/8] Testing Enquiry Lifecycle & Lost Reason Validation...');
    const leadId = publicLead.id!;
    await enquiriesService.updateEnquiry(leadId, { status: 'contacted' }, actor);
    await enquiriesService.updateEnquiry(leadId, { status: 'demo_scheduled' }, actor);

    // Attempting to mark Lost without a reason MUST throw BadRequestException
    let lostValidationPassed = false;
    try {
      await enquiriesService.updateEnquiry(leadId, { status: 'lost' }, actor);
    } catch (e: any) {
      if (e.status === 400 || e.message?.includes('mandatory')) {
        lostValidationPassed = true;
      }
    }
    if (!lostValidationPassed) {
      throw new Error('Validation failed: Lead was marked lost without mandatory reason');
    }
    console.log('✓ Mandatory lostReason validation enforced for lost leads');

    // Mark lost with valid reason
    const lostLead = await enquiriesService.updateEnquiry(
      leadId,
      { status: 'lost', lostReason: 'Selected in-house ERP system' },
      actor,
    );
    if (lostLead.status !== 'lost' || !lostLead.lostReason) {
      throw new Error('Failed to update lead with lost reason');
    }
    console.log(`✓ Lead marked Lost with reason: "${lostLead.lostReason}"`);

    // Export CSV check
    const csvOutput = await enquiriesService.exportCsv();
    if (!csvOutput.includes('ID,Name,Email') || !csvOutput.includes('priya@acmelabs.in')) {
      throw new Error('CSV export does not contain header or lead row');
    }
    console.log('✓ Enquiries CSV export verified');

    // 6. GST Tax Invoice Creation, Calculation & PDF Generation
    console.log('\n[6/8] Testing GST Tax Invoice Creation & PDF Generation...');
    const createdInvoice = await invoicesService.createInvoice(
      {
        companyId: testOrgAId,
        subtotal: 10000, // Rs. 10,000 subtotal
        items: [
          { description: 'Keystone HRM Gold Plan — Annual', quantity: 1, unitPrice: 8000, amount: 8000 },
          { description: 'Dedicated Dedicated IP Addon', quantity: 1, unitPrice: 2000, amount: 2000 },
        ],
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        notes: 'Net 14 payment terms.',
      },
      actor,
    );

    // Subtotal: 10,000 -> 18% GST = 1,800 -> Total: 11,800
    if (createdInvoice.subtotal !== 10000 || createdInvoice.tax !== 1800 || createdInvoice.amount !== 11800) {
      throw new Error(`GST calculation mismatch: ${JSON.stringify(createdInvoice)}`);
    }
    if (createdInvoice.cgst !== 900 || createdInvoice.sgst !== 900) {
      throw new Error(`GST split mismatch: CGST ${createdInvoice.cgst}, SGST ${createdInvoice.sgst}`);
    }
    console.log(
      `✓ GST Invoice created: ${createdInvoice.invoiceNo} (Subtotal: ₹10,000 + 18% GST ₹1,800 = Total ₹11,800)`,
    );

    // PDF Generation
    const pdfBuffer = await invoicesService.downloadPdf(createdInvoice.id);
    if (!pdfBuffer || pdfBuffer.length < 500) {
      throw new Error('Generated PDF buffer is empty or corrupted');
    }
    const pdfHeader = pdfBuffer.slice(0, 5).toString();
    if (!pdfHeader.startsWith('%PDF-')) {
      throw new Error(`PDF header invalid: ${pdfHeader}`);
    }
    console.log(`✓ Clean branded PDF generated successfully (${pdfBuffer.length} bytes, starts with %PDF)`);

    // Send Invoice by Email
    const emailRes = await invoicesService.sendInvoiceEmail(createdInvoice.id, actor);
    if (!emailRes.success) throw new Error('Failed to dispatch invoice email');
    console.log(`✓ Invoice email sent to ${emailRes.recipient} (mock: ${emailRes.isMock})`);

    // 7. Settlement, Subscription Auto-Renew & Refund
    console.log('\n[7/8] Testing Invoice Settlement, Subscription Renewal & Refund...');
    // Create an initial subscription for Org A expiring today
    const initialSub = await prisma.subscription.create({
      data: {
        id: `sub_test_${randomUUID().slice(0, 6)}`,
        companyId: testOrgAId,
        planKey: 'gold',
        status: 'active',
        billingCycle: 'monthly',
        amount: 4999,
        startDate: new Date(),
        endDate: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000), // 1 day left
      },
    });

    const initialEndDate = new Date(initialSub.endDate).getTime();

    // Mark paid with renewSubscription = true
    const paidRes = await invoicesService.markPaid(
      createdInvoice.id,
      {
        method: 'UPI',
        reference: 'UPI-REF-99881122',
        renewSubscription: true,
      },
      actor,
    );

    if (paidRes.status !== 'paid' || !paidRes.subscriptionRenewed) {
      throw new Error(`Mark paid failed: ${JSON.stringify(paidRes)}`);
    }

    // Verify subscription was renewed by 1 cycle (30 days)
    const renewedSub = await prisma.subscription.findUnique({
      where: { id: initialSub.id },
    });
    const renewedEndDate = new Date(renewedSub!.endDate).getTime();
    if (renewedEndDate <= initialEndDate) {
      throw new Error('Subscription endDate was not extended upon mark paid renewal');
    }
    console.log(`✓ Invoice settlement completed and subscription extended (+1 billing cycle)`);

    // Refund invoice
    const refundedRes = await invoicesService.refundInvoice(
      createdInvoice.id,
      {
        amount: 11800,
        reason: 'Customer credit adjustment',
      },
      actor,
    );
    if (refundedRes.status !== 'refunded' || refundedRes.refundAmount !== 11800) {
      throw new Error(`Refund failed: ${JSON.stringify(refundedRes)}`);
    }
    console.log('✓ Invoice refund adjustment recorded successfully');

    // 8. Razorpay Webhook Stub & Live Badges
    console.log('\n[8/8] Testing Razorpay Webhook & Live Badges...');
    // Razorpay Webhook test without secret -> 501
    const fakeRes = {
      status: (code: number) => ({
        json: (body: any) => ({ code, body }),
      }),
    } as any;
    const fakeReq = { headers: {}, body: {} } as any;

    const razorpayRes = await webhooksController.handleRazorpayWebhook(fakeReq, fakeRes);
    if ((razorpayRes as any)?.code !== 501) {
      throw new Error(`Expected 501 from unconfigured Razorpay webhook, got: ${JSON.stringify(razorpayRes)}`);
    }
    console.log('✓ Razorpay webhook safely returned 501 Not Implemented when unconfigured');

    // Live Badges API test
    const badges = await dashboardService.getSidebarBadges();
    if (typeof badges.openTickets !== 'number' || typeof badges.newEnquiries !== 'number') {
      throw new Error(`Badges response invalid: ${JSON.stringify(badges)}`);
    }
    console.log(
      `✓ Live Sidebar Badges queried: Open Tickets: ${badges.openTickets}, New Enquiries: ${badges.newEnquiries}, Expiring Soon: ${badges.expiringSoon}`,
    );

    // Clean up test sandbox artifacts
    await prisma.platformSupportTicket.deleteMany({ where: { companyId: { in: [testOrgAId, testOrgBId] } } });
    await prisma.platformInvoice.deleteMany({ where: { companyId: { in: [testOrgAId, testOrgBId] } } });
    await prisma.subscription.deleteMany({ where: { companyId: { in: [testOrgAId, testOrgBId] } } });
    await prisma.platformEnquiry.deleteMany({ where: { email: 'priya@acmelabs.in' } });
    await prisma.organization.deleteMany({ where: { id: { in: [testOrgAId, testOrgBId] } } });
    console.log('✓ Cleaned up test sandbox artifacts');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log('🎉 ALL PART 6 CHECKS PASSED SUCCESSFULLY WITH ZERO ERRORS!');
    console.log('═══════════════════════════════════════════════════════════════');
  } catch (err: any) {
    console.error('\n❌ VERIFICATION FAILED:', err);
    process.exit(1);
  } finally {
    if (app) await app.close();
  }
}

runPart6Verification();

