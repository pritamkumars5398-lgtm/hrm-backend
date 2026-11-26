import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

async function seedDemo() {
  if (process.env.NODE_ENV === 'production') {
    console.error('⛔ FATAL: Refusing to seed demo data into a production database!');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  await prisma.$connect();
  console.log('Connected to database. Seeding ~15 realistic demo companies & telemetry...');

  const now = new Date();

  // 15 Companies covering all plans and lifecycle statuses
  const demoCompaniesData = [
    {
      id: 'org-alderway',
      name: 'Alderway Labs',
      slug: 'alderway-labs',
      plan: 'gold',
      status: 'active',
      industry: 'Software & Technology',
      address: 'Indiranagar, Bangalore, Karnataka',
      adminName: 'Rohan Deshmukh',
      adminEmail: 'rohan@alderwaylabs.com',
      adminPhone: '+91 98201 11223',
      subDaysRemaining: 180,
      subStatus: 'active',
    },
    {
      id: 'demo-org-nimbus',
      name: 'Nimbus Cloud Technologies',
      slug: 'nimbus-cloud',
      plan: 'platinum',
      status: 'active',
      industry: 'Cloud Infrastructure',
      address: 'HITEC City, Hyderabad, Telangana',
      adminName: 'Sanjay Reddy',
      adminEmail: 'sanjay@nimbuscloud.io',
      adminPhone: '+91 98490 22334',
      subDaysRemaining: 240,
      subStatus: 'active',
    },
    {
      id: 'demo-org-bharatpay',
      name: 'BharatPay FinTech',
      slug: 'bharatpay-fintech',
      plan: 'gold',
      status: 'active',
      industry: 'Financial Services',
      address: 'BKC, Mumbai, Maharashtra',
      adminName: 'Aditi Kulkarni',
      adminEmail: 'aditi@bharatpay.in',
      adminPhone: '+91 98210 33445',
      subDaysRemaining: 3, // Expiring in 3 days!
      subStatus: 'expiring',
    },
    {
      id: 'demo-org-zenvibe',
      name: 'ZenVibe Health',
      slug: 'zenvibe-health',
      plan: 'silver',
      status: 'active',
      industry: 'Healthcare & Wellness',
      address: 'Koramangala, Bangalore, Karnataka',
      adminName: 'Dr. Vivek Nair',
      adminEmail: 'vivek@zenvibe.co',
      adminPhone: '+91 97410 44556',
      subDaysRemaining: 7, // Expiring in 7 days!
      subStatus: 'expiring',
    },
    {
      id: 'demo-org-quanta',
      name: 'Quanta Express Logistics',
      slug: 'quanta-logistics',
      plan: 'gold',
      status: 'active',
      industry: 'Logistics & Supply Chain',
      address: 'Sector 62, Noida, Uttar Pradesh',
      adminName: 'Vikram Chauhan',
      adminEmail: 'vikram@quantalogistics.in',
      adminPhone: '+91 98100 55667',
      subDaysRemaining: 12, // Expiring in 12 days!
      subStatus: 'expiring',
    },
    {
      id: 'demo-org-kuber',
      name: 'Kuber Wealth Advisory',
      slug: 'kuber-wealth',
      plan: 'platinum',
      status: 'active',
      industry: 'Wealth Management',
      address: 'Nariman Point, Mumbai, Maharashtra',
      adminName: 'Meenakshi Sundaram',
      adminEmail: 'meenakshi@kuberwealth.com',
      adminPhone: '+91 98200 66778',
      subDaysRemaining: -3, // In Grace: expired 3 days ago, grace period 7 days
      subStatus: 'grace',
    },
    {
      id: 'demo-org-nexa',
      name: 'Nexa Retail Networks',
      slug: 'nexa-retail',
      plan: 'silver',
      status: 'expired',
      industry: 'Retail & E-commerce',
      address: 'Connaught Place, New Delhi',
      adminName: 'Rajesh Khanna',
      adminEmail: 'rajesh@nexaretail.com',
      adminPhone: '+91 98110 77889',
      subDaysRemaining: -12, // Expired past grace!
      subStatus: 'expired',
    },
    {
      id: 'demo-org-swadeshi',
      name: 'Swadeshi Electric Motors',
      slug: 'swadeshi-motors',
      plan: 'gold',
      status: 'cancelled',
      industry: 'Automotive & CleanTech',
      address: 'Pimpri, Pune, Maharashtra',
      adminName: 'Anil Joshi',
      adminEmail: 'anil@swadeshielectric.in',
      adminPhone: '+91 98220 88990',
      subDaysRemaining: -45, // Cancelled
      subStatus: 'cancelled',
    },
    {
      id: 'demo-org-vayu',
      name: 'Vayu Green Power',
      slug: 'vayu-green',
      plan: 'platinum',
      status: 'active',
      industry: 'Renewable Energy',
      address: 'SG Highway, Ahmedabad, Gujarat',
      adminName: 'Hardik Patel',
      adminEmail: 'hardik@vayugreen.com',
      adminPhone: '+91 98790 99001',
      subDaysRemaining: 300,
      subStatus: 'active',
    },
    {
      id: 'demo-org-bluepearl',
      name: 'BluePearl Luxury Hospitality',
      slug: 'bluepearl-hotels',
      plan: 'silver',
      status: 'trial',
      industry: 'Hospitality',
      address: 'Panjim, Goa',
      adminName: 'Fiona D’Souza',
      adminEmail: 'fiona@bluepearlgoa.com',
      adminPhone: '+91 98230 12345',
      subDaysRemaining: 10,
      subStatus: 'trialing',
    },
    {
      id: 'demo-org-chakra',
      name: 'Chakra BioPharma',
      slug: 'chakra-biopharma',
      plan: 'gold',
      status: 'trial',
      industry: 'Pharmaceuticals',
      address: 'Genome Valley, Hyderabad, Telangana',
      adminName: 'Dr. Shalini Rao',
      adminEmail: 'shalini@chakrabio.com',
      adminPhone: '+91 98480 23456',
      subDaysRemaining: 5,
      subStatus: 'trialing',
    },
    {
      id: 'demo-org-tarang',
      name: 'Tarang Media Studios',
      slug: 'tarang-media',
      plan: 'silver',
      status: 'suspended',
      industry: 'Media & Entertainment',
      address: 'Andheri West, Mumbai, Maharashtra',
      adminName: 'Sameer Sen',
      adminEmail: 'sameer@tarangmedia.in',
      adminPhone: '+91 98209 34567',
      subDaysRemaining: 20,
      subStatus: 'active',
    },
    {
      id: 'demo-org-surya',
      name: 'Surya Rooftop Solar',
      slug: 'surya-solar',
      plan: 'gold',
      status: 'active',
      industry: 'Solar Engineering',
      address: 'Jayanagar, Bangalore, Karnataka',
      adminName: 'Karthik Raja',
      adminEmail: 'karthik@suryasolar.in',
      adminPhone: '+91 99000 45678',
      subDaysRemaining: 95,
      subStatus: 'active',
    },
    {
      id: 'demo-org-kaveri',
      name: 'Kaveri Agro Exports',
      slug: 'kaveri-agro',
      plan: 'silver',
      status: 'active',
      industry: 'Agriculture & Food Processing',
      address: 'Thanjavur, Tamil Nadu',
      adminName: 'Murugan Pillai',
      adminEmail: 'murugan@kaveriagro.com',
      adminPhone: '+91 94430 56789',
      subDaysRemaining: 160,
      subStatus: 'active',
    },
    {
      id: 'demo-org-prakriti',
      name: 'Prakriti Clinical Diagnostics',
      slug: 'prakriti-diagnostics',
      plan: 'platinum',
      status: 'active',
      industry: 'Pathology & Diagnostics',
      address: 'Salt Lake City, Kolkata, West Bengal',
      adminName: 'Arundhati Roychowdhury',
      adminEmail: 'arundhati@prakritilab.in',
      adminPhone: '+91 98300 67890',
      subDaysRemaining: 310,
      subStatus: 'active',
    },
  ];

  console.log('\n[1/7] Seeding Organizations & Subscriptions...');
  let invoiceCounter = 100;

  for (const c of demoCompaniesData) {
    const isAlderway = c.id === 'org-alderway';

    // 1. Upsert Organization
    await prisma.organization.upsert({
      where: { id: c.id },
      update: {
        name: c.name,
        slug: c.slug,
        plan: c.plan,
        status: c.status,
        industry: c.industry,
        address: c.address,
        adminName: c.adminName,
        adminEmail: c.adminEmail,
        adminPhone: c.adminPhone,
        isDemo: true,
      },
      create: {
        id: c.id,
        name: c.name,
        slug: c.slug,
        plan: c.plan,
        status: c.status,
        industry: c.industry,
        address: c.address,
        adminName: c.adminName,
        adminEmail: c.adminEmail,
        adminPhone: c.adminPhone,
        ownerId: `demo-owner-${c.id}`,
        isDemo: true,
      },
    });

    // 2. Upsert Subscription
    const endDate = new Date(now.getTime() + c.subDaysRemaining * 24 * 60 * 60 * 1000);
    const startDate = new Date(endDate.getTime() - 365 * 24 * 60 * 60 * 1000);
    const subAmount = c.plan === 'platinum' ? 6999 : c.plan === 'gold' ? 2999 : 999;

    const existingSub = await prisma.subscription.findFirst({
      where: { companyId: c.id },
    });

    let subId = existingSub?.id;
    if (existingSub) {
      await prisma.subscription.update({
        where: { id: existingSub.id },
        data: {
          planKey: c.plan,
          status: c.subStatus,
          startDate,
          endDate,
          amount: subAmount,
          graceDays: 7,
          isDemo: true,
        },
      });
    } else {
      subId = `sub_${randomUUID()}`;
      await prisma.subscription.create({
        data: {
          id: subId,
          companyId: c.id,
          planKey: c.plan,
          billingCycle: 'monthly',
          status: c.subStatus,
          startDate,
          endDate,
          amount: subAmount,
          graceDays: 7,
          isDemo: true,
        },
      });
    }

    // 3. Seed 1-2 Invoices per company
    invoiceCounter++;
    const invNo = `INV-2026-${String(invoiceCounter).padStart(4, '0')}`;
    const subtotal = subAmount;
    const tax = Math.round(subtotal * 0.18);
    const totalAmount = subtotal + tax;

    await prisma.platformInvoice.upsert({
      where: { invoiceNo: invNo },
      update: {
        companyId: c.id,
        subscriptionId: subId,
        subtotal,
        tax,
        amount: totalAmount,
        status: c.status === 'expired' ? 'pending' : 'paid',
        paidAt: c.status === 'expired' ? null : new Date(startDate.getTime() + 2 * 60 * 1000),
        method: 'RAZORPAY',
        isDemo: true,
      },
      create: {
        id: `inv_${randomUUID()}`,
        companyId: c.id,
        subscriptionId: subId,
        invoiceNo: invNo,
        subtotal,
        tax,
        cgst: Math.round(tax / 2),
        sgst: Math.round(tax / 2),
        amount: totalAmount,
        itemsJson: [
          {
            description: `Keystone HRM ${c.plan.toUpperCase()} Plan Subscription`,
            quantity: 1,
            unitPrice: subtotal,
            amount: subtotal,
          },
        ],
        status: c.status === 'expired' ? 'pending' : 'paid',
        paidAt: c.status === 'expired' ? null : new Date(startDate.getTime() + 2 * 60 * 1000),
        dueDate: new Date(startDate.getTime() + 7 * 24 * 60 * 60 * 1000),
        method: 'RAZORPAY',
        isDemo: true,
      },
    });
  }
  console.log(`✓ 15 organizations and subscriptions seeded with invoices.`);

  // 4. Seed 8 Support Tickets
  console.log('\n[2/7] Seeding 8 Support Tickets across Categories...');
  const ticketsData = [
    {
      subject: 'Urgent: Unable to approve monthly payroll cycle for November',
      category: 'Billing',
      priority: 'urgent',
      status: 'in_progress',
      companyId: 'org-alderway',
      raisedByName: 'Rohan Deshmukh',
      raisedByEmail: 'rohan@alderwaylabs.com',
      description: 'Clicking "Finalize & Approve Pay Run" gives a timeout error on the payroll summary step.',
    },
    {
      subject: 'Inquiry regarding Gold to Platinum tier quota upgrades',
      category: 'Billing',
      priority: 'medium',
      status: 'open',
      companyId: 'demo-org-bharatpay',
      raisedByName: 'Aditi Kulkarni',
      raisedByEmail: 'aditi@bharatpay.in',
      description: 'We have crossed 85 employees and would like to understand pricing for the 500-seat tier.',
    },
    {
      subject: 'Biometric device synchronization latency in Chennai branch',
      category: 'Technical',
      priority: 'high',
      status: 'in_progress',
      companyId: 'demo-org-nimbus',
      raisedByName: 'Sanjay Reddy',
      raisedByEmail: 'sanjay@nimbuscloud.io',
      description: 'Punches from biometric terminal B2 take up to 2 hours to appear on the attendance console.',
    },
    {
      subject: 'Feature Request: Custom formula support for Gratuity computation',
      category: 'Feature request',
      priority: 'low',
      status: 'open',
      companyId: 'demo-org-kuber',
      raisedByName: 'Meenakshi Sundaram',
      raisedByEmail: 'meenakshi@kuberwealth.com',
      description: 'We require a 15/26 formula multiplier toggle for our executive employment agreements.',
    },
    {
      subject: 'Account locked due to consecutive incorrect password attempts',
      category: 'Account',
      priority: 'high',
      status: 'resolved',
      companyId: 'demo-org-zenvibe',
      raisedByName: 'Dr. Vivek Nair',
      raisedByEmail: 'vivek@zenvibe.co',
      description: 'HR manager was locked out after forgetting credentials. Reset link requested.',
    },
    {
      subject: 'Assistance required for bulk CSV employee import mapping',
      category: 'Technical',
      priority: 'medium',
      status: 'resolved',
      companyId: 'demo-org-quanta',
      raisedByName: 'Vikram Chauhan',
      raisedByEmail: 'vikram@quantalogistics.in',
      description: 'Need help formatting previous company PF numbers with alphanumeric slashes.',
    },
    {
      subject: 'Requesting formal TDS Certificate (Form 16 Part A/B) export batch',
      category: 'Billing',
      priority: 'medium',
      status: 'closed',
      companyId: 'demo-org-vayu',
      raisedByName: 'Hardik Patel',
      raisedByEmail: 'hardik@vayugreen.com',
      description: 'Q2 filing verified. Batch download zip file successfully retrieved.',
    },
    {
      subject: 'WhatsApp reminder delivery status showing failed for two staff members',
      category: 'Technical',
      priority: 'low',
      status: 'closed',
      companyId: 'demo-org-surya',
      raisedByName: 'Karthik Raja',
      raisedByEmail: 'karthik@suryasolar.in',
      description: 'Meta Graph API returned template mismatch code 132001. Template was re-approved.',
    },
  ];

  for (let i = 0; i < ticketsData.length; i++) {
    const td = ticketsData[i];
    const ticketNo = `TKT-${String(i + 1).padStart(4, '0')}`;
    const initialMsg = {
      id: randomUUID(),
      senderId: 'demo_user',
      senderName: td.raisedByName,
      isStaff: false,
      isInternalNote: false,
      text: td.description,
      attachments: [],
      createdAt: new Date(now.getTime() - (8 - i) * 3600 * 1000).toISOString(),
    };

    const messages = [initialMsg];
    if (td.status !== 'open') {
      messages.push({
        id: randomUUID(),
        senderId: 'staff_support_lead',
        senderName: 'Pooja Sharma (Keystone Support)',
        isStaff: true,
        isInternalNote: false,
        text: 'Hello, our technical operations team has picked up this inquiry. We are reviewing system logs now.',
        attachments: [],
        createdAt: new Date(now.getTime() - (8 - i - 0.5) * 3600 * 1000).toISOString(),
      });
    }

    await prisma.platformSupportTicket.upsert({
      where: { ticketNo },
      update: {
        subject: td.subject,
        category: td.category,
        priority: td.priority,
        status: td.status,
        companyId: td.companyId,
        raisedByName: td.raisedByName,
        raisedByEmail: td.raisedByEmail,
        description: td.description,
        messages,
        isDemo: true,
      },
      create: {
        id: `tkt_${randomUUID()}`,
        ticketNo,
        subject: td.subject,
        category: td.category,
        priority: td.priority,
        status: td.status,
        companyId: td.companyId,
        raisedByName: td.raisedByName,
        raisedByEmail: td.raisedByEmail,
        description: td.description,
        messages,
        isDemo: true,
      },
    });
  }
  console.log(`✓ 8 support tickets seeded.`);

  // 5. Seed 12 Landing-Page Enquiries
  console.log('\n[3/7] Seeding 12 Growth Enquiries...');
  const enquiriesData = [
    { name: 'Gaurav Batra', email: 'gaurav@batraenterprises.com', phone: '+91 98101 23450', company: 'Batra Enterprises', employeeCount: '50-100', planInterest: 'gold', status: 'new' },
    { name: 'Priyanka Sen', email: 'priyanka@seninfra.in', phone: '+91 98302 34561', company: 'Sen Infrastructure', employeeCount: '100-250', planInterest: 'platinum', status: 'contacted' },
    { name: 'Arun Mozhi', email: 'arun@mozhitextiles.com', phone: '+91 94431 45672', company: 'Mozhi Textiles', employeeCount: '25-50', planInterest: 'silver', status: 'demo_scheduled' },
    { name: 'Deepak Sharma', email: 'deepak@apexlogistics.in', phone: '+91 98112 56783', company: 'Apex Air Freight', employeeCount: '50-100', planInterest: 'gold', status: 'converted' },
    { name: 'Ananya Roy', email: 'ananya@clarityconsulting.co', phone: '+91 98203 67894', company: 'Clarity Advisory', employeeCount: '1-25', planInterest: 'silver', status: 'new' },
    { name: 'Kunal Singhania', email: 'kunal@singhaniafoods.com', phone: '+91 98214 78905', company: 'Singhania Packaged Foods', employeeCount: '250-500', planInterest: 'platinum', status: 'demo_scheduled' },
    { name: 'Ritu Kapoor', email: 'ritu@kapoorarch.com', phone: '+91 98105 89016', company: 'Kapoor Architectural Studio', employeeCount: '1-25', planInterest: 'silver', status: 'lost', lostReason: 'Selected alternative software' },
    { name: 'Tarun Varma', email: 'tarun@varmaelectric.in', phone: '+91 98491 90127', company: 'Varma EV Components', employeeCount: '50-100', planInterest: 'gold', status: 'contacted' },
    { name: 'Megha Bansal', email: 'megha@cloudnest.io', phone: '+91 97412 01238', company: 'CloudNest Systems', employeeCount: '100-250', planInterest: 'platinum', status: 'converted' },
    { name: 'Siddharth Roy', email: 'sid@novastartup.com', phone: '+91 98204 12349', company: 'Nova Stealth AI', employeeCount: '1-25', planInterest: 'silver', status: 'new' },
    { name: 'Kavita Chawla', email: 'kavita@chawlapharma.com', phone: '+91 98113 23450', company: 'Chawla Labs', employeeCount: '50-100', planInterest: 'gold', status: 'contacted' },
    { name: 'Naveen Kumar', email: 'naveen@krishnagranites.in', phone: '+91 99001 34561', company: 'Krishna Granites', employeeCount: '25-50', planInterest: 'silver', status: 'new' },
  ];

  for (const eq of enquiriesData) {
    const existing = await prisma.platformEnquiry.findFirst({
      where: { email: eq.email },
    });

    if (existing) {
      await prisma.platformEnquiry.update({
        where: { id: existing.id },
        data: { ...eq, isDemo: true },
      });
    } else {
      await prisma.platformEnquiry.create({
        data: {
          id: `enq_${randomUUID()}`,
          ...eq,
          message: `Interested in automated attendance, statutory PF/ESI, and employee portal for our ${eq.employeeCount} team members.`,
          source: 'website_contact',
          isDemo: true,
        },
      });
    }
  }
  console.log(`✓ 12 enquiries seeded.`);

  // 6. Seed Message Logs
  console.log('\n[4/7] Seeding Message Logs (Email & WhatsApp)...');
  const messageLogsData = [
    {
      companyId: 'demo-org-bharatpay',
      channel: 'email',
      template: 'expiring_soon',
      recipient: 'aditi@bharatpay.in',
      status: 'delivered',
      uniqueKey: `msg_demo_${randomUUID().slice(0, 8)}`,
    },
    {
      companyId: 'demo-org-bharatpay',
      channel: 'whatsapp',
      template: 'expiring_soon',
      recipient: '+919821033445',
      status: 'delivered',
      uniqueKey: `msg_demo_${randomUUID().slice(0, 8)}`,
    },
    {
      companyId: 'demo-org-zenvibe',
      channel: 'email',
      template: 'expiring_soon',
      recipient: 'vivek@zenvibe.co',
      status: 'delivered',
      uniqueKey: `msg_demo_${randomUUID().slice(0, 8)}`,
    },
    {
      companyId: 'demo-org-kuber',
      channel: 'email',
      template: 'expired',
      recipient: 'meenakshi@kuberwealth.com',
      status: 'sent',
      uniqueKey: `msg_demo_${randomUUID().slice(0, 8)}`,
    },
    {
      companyId: 'demo-org-nexa',
      channel: 'whatsapp',
      template: 'account_suspended',
      recipient: '+919811077889',
      status: 'failed',
      error: 'Destination mobile temporarily unreachable (Carrier error 30006)',
      retryCount: 2,
      uniqueKey: `msg_demo_${randomUUID().slice(0, 8)}`,
    },
  ];

  for (const ml of messageLogsData) {
    await prisma.messageLog.create({
      data: {
        id: `ml_${randomUUID()}`,
        ...ml,
        isDemo: true,
      },
    });
  }
  console.log(`✓ Message delivery logs seeded.`);

  // 7. Seed Platform Announcements
  console.log('\n[5/7] Seeding Platform Announcements...');
  const announcementsData = [
    {
      title: 'Scheduled System Maintenance: November 30 (01:00 AM - 04:00 AM IST)',
      body: 'Our database cluster will undergo routine hardware maintenance. System availability will resume at 04:00 AM IST.',
      audience: 'all',
      delivery: 'both',
      severity: 'maintenance',
      status: 'live',
      startDate: new Date(now.getTime() - 24 * 3600 * 1000),
      endDate: new Date(now.getTime() + 7 * 24 * 3600 * 1000),
    },
    {
      title: 'New Feature Announcement: Multi-Polygon Geofencing Rules',
      body: 'Gold and Platinum tier companies can now define multi-polygon geofences for campuses with detached administrative blocks.',
      audience: 'plan',
      targetPlans: ['gold', 'platinum'],
      delivery: 'banner',
      severity: 'new_feature',
      status: 'live',
      startDate: new Date(now.getTime() - 48 * 3600 * 1000),
      endDate: new Date(now.getTime() + 14 * 24 * 3600 * 1000),
    },
    {
      title: 'Important Security Advisory: Enforce Two-Factor Authentication for HR Admins',
      body: 'We strongly recommend all organization owners configure TOTP two-factor authentication under Settings > Security.',
      audience: 'all',
      delivery: 'banner',
      severity: 'info',
      status: 'live',
      startDate: new Date(now.getTime() - 72 * 3600 * 1000),
      endDate: new Date(now.getTime() + 30 * 24 * 3600 * 1000),
    },
  ];

  for (const ann of announcementsData) {
    await prisma.platformAnnouncement.create({
      data: {
        id: `ann_${randomUUID()}`,
        ...ann,
        targetPlans: ann.targetPlans || [],
        targetCompanyIds: [],
        isActive: true,
        createdBy: 'Platform Owner',
        isDemo: true,
      },
    });
  }
  console.log(`✓ Announcements seeded.`);

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('🎉 DEMO DATA SEEDED SUCCESSFULLY! (15 companies, subs, invoices, tickets, leads, logs)');
  console.log('To remove all demo data cleanly, run: npm run seed:demo:clear');
  console.log('═══════════════════════════════════════════════════════════════');

  await prisma.$disconnect();
}

seedDemo().catch((e) => {
  console.error('❌ Demo seeding failed:', e);
  process.exit(1);
});

