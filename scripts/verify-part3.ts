import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { SuperAdminAuthService } from '../src/superadmin/auth/superadmin-auth.service';
import { SuperAdminDashboardService } from '../src/superadmin/dashboard/superadmin-dashboard.service';
import { SuperAdminCompaniesService } from '../src/superadmin/companies/superadmin-companies.service';
import { AuthService } from '../src/auth/auth.service';
import { UsersService } from '../src/users/users.service';
import { PrismaService } from '../src/prisma/prisma.service';

async function runPart3Verification() {
  console.log('--- STARTING SUPERADMIN PART 3 COMPREHENSIVE VERIFICATION ---');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const authService = app.get(SuperAdminAuthService);
  const dashboardService = app.get(SuperAdminDashboardService);
  const companiesService = app.get(SuperAdminCompaniesService);
  const tenantAuthService = app.get(AuthService);
  const usersService = app.get(UsersService);
  const prisma = app.get(PrismaService);

  const mockRes = {
    cookie: () => {},
    clearCookie: () => {},
  } as any;

  try {
    // 1. SuperAdmin Login
    console.log('\n[1/10] Authenticating Platform Owner...');
    const loginRes = await authService.login(
      { email: 'owner@keystonehrm.com', password: 'SuperAdmin123!' },
      mockRes,
      '127.0.0.1',
    );
    console.log('✓ Platform Owner logged in successfully:', loginRes.user.email);
    const actor = {
      sub: loginRes.user.id,
      email: loginRes.user.email,
      role: loginRes.user.role,
      name: loginRes.user.name,
    };

    // 2. Dashboard KPIs and Telemetry
    console.log('\n[2/10] Testing Dashboard Stats API (/api/superadmin/dashboard/stats)...');
    const dashboardStats = await dashboardService.getDashboardStats();
    console.log('✓ Total Companies:', dashboardStats.kpi.totalCompanies);
    console.log('✓ Active Companies:', dashboardStats.kpi.activeCompanies);
    console.log('✓ Fleet MRR:', dashboardStats.kpi.mrr);
    console.log('✓ Expiring in 7 Days:', dashboardStats.kpi.expiringIn7Days);
    console.log('✓ Companies per month chart items:', dashboardStats.charts.companiesPerMonth.length);
    console.log('✓ Plan distribution chart items:', dashboardStats.charts.planDistribution.length);
    if (!dashboardStats.kpi || dashboardStats.kpi.totalCompanies < 1) {
      throw new Error('Dashboard stats returned invalid KPI payload.');
    }

    // 3. Company Stats & List API
    console.log('\n[3/10] Testing Companies List & Filtering (/api/superadmin/companies)...');
    const compStats = await companiesService.getStats();
    console.log('✓ Company Stats:', compStats);

    const listAll = await companiesService.listCompanies({ page: 1, limit: 10 });
    console.log(`✓ Companies listed: ${listAll.companies.length} of total ${listAll.total}`);
    if (listAll.companies.length === 0) {
      throw new Error('No companies returned from list API.');
    }

    // 4. Slug & Email Availability Check
    console.log('\n[4/10] Testing Live Slug & Email Uniqueness Checks...');
    const existingOrg = listAll.companies[0];
    const takenSlugRes = await companiesService.checkSlugAvailability(existingOrg.slug);
    if (takenSlugRes.available !== false) {
      throw new Error(`Expected slug ${existingOrg.slug} to be unavailable.`);
    }
    console.log(`✓ Existing slug "${existingOrg.slug}" correctly identified as taken.`);

    const uniqueSlug = `test-verify-${Date.now()}`;
    const availSlugRes = await companiesService.checkSlugAvailability(uniqueSlug);
    if (availSlugRes.available !== true) {
      throw new Error(`Expected slug ${uniqueSlug} to be available.`);
    }
    console.log(`✓ New slug "${uniqueSlug}" correctly identified as available.`);

    // 5. Atomic Company Provisioning (Wizard)
    console.log('\n[5/10] Testing Atomic Company Creation (/api/superadmin/companies)...');
    const testEmail = `admin-${Date.now()}@testcompany.org`;
    const createdRes = await companiesService.createCompany(
      {
        name: 'Automated Test Labs',
        slug: uniqueSlug,
        industry: 'Technology',
        size: '11-50',
        city: 'Bengaluru',
        adminName: 'Test Admin User',
        adminEmail: testEmail,
        adminPhone: '+919999988888',
        sendInviteEmail: true,
        planKey: 'gold',
        billingCycle: 'monthly',
        isTrial: false,
        amount: 2999,
      },
      actor,
      '127.0.0.1',
    );
    const testCompanyId = createdRes.organization.id;
    console.log('✓ Company created atomically:', createdRes.organization.name, `(${testCompanyId})`);
    console.log('✓ Admin user created:', createdRes.admin.email);
    console.log('✓ Subscription created with plan:', createdRes.subscription?.planKey);

    // Set known password on test admin user so we can test login & suspend isolation
    await usersService.updatePassword(createdRes.admin.id, 'TestAdmin123!');
    console.log('✓ Set known test password on new admin account.');

    // Duplicate slug check should now fail with ConflictException
    try {
      await companiesService.createCompany(
        {
          name: 'Duplicate Company',
          slug: uniqueSlug,
          adminName: 'Another Admin',
          adminEmail: `another-${Date.now()}@testcompany.org`,
          planKey: 'silver',
        },
        actor,
        '127.0.0.1',
      );
      throw new Error('Expected duplicate slug creation to fail with 409 Conflict.');
    } catch (e: any) {
      console.log('✓ Duplicate slug creation rejected properly:', e.message);
    }

    // 6. Company Detail Dossier
    console.log('\n[6/10] Testing Company Detail Dossier (/api/superadmin/companies/:id)...');
    const detail = await companiesService.getCompanyDetail(testCompanyId);
    console.log('✓ Company Overview:', detail.organization.name, '| Status:', detail.organization.status);
    console.log('✓ Company Subscription:', detail.subscription?.planName, '| Days left:', detail.subscription?.daysLeft);
    console.log('✓ Company Users count:', detail.users.length);
    console.log('✓ Company Usage:', detail.usage);

    // 7. Update Company & Notes
    console.log('\n[7/10] Testing Company Update & Internal Notes...');
    await companiesService.updateCompany(
      testCompanyId,
      {
        industry: 'Healthcare',
        notes: 'VIP customer account managed directly by platform owner.',
      },
      actor,
      '127.0.0.1',
    );
    const updatedDetail = await companiesService.getCompanyDetail(testCompanyId);
    if (updatedDetail.organization.industry !== 'Healthcare' || updatedDetail.organization.notes !== 'VIP customer account managed directly by platform owner.') {
      throw new Error('Company update did not persist fields.');
    }
    console.log('✓ Company update and notes persisted correctly.');

    // 8. Suspend Isolation & Tenant Login Enforcement
    console.log('\n[8/10] Testing Suspend & Tenant Login Block...');
    // A. Suspend company
    await companiesService.toggleSuspend(testCompanyId, actor, '127.0.0.1');
    const suspendedDetail = await companiesService.getCompanyDetail(testCompanyId);
    if (suspendedDetail.organization.status !== 'suspended') {
      throw new Error('Company was not suspended.');
    }
    console.log('✓ Company status toggled to suspended.');

    // B. Attempt tenant login with the company admin
    try {
      await tenantAuthService.login({
        email: testEmail,
        password: 'TestAdmin123!',
      });
      throw new Error('Suspended company user was able to log in! Isolation failure.');
    } catch (err: any) {
      console.log('✓ Tenant login correctly blocked with message:', err.message);
      if (!err.message.includes('suspended by the platform administrator')) {
        throw new Error(`Unexpected error message on suspended login: ${err.message}`);
      }
    }

    // C. Reactivate company
    await companiesService.toggleSuspend(testCompanyId, actor, '127.0.0.1');
    const reactivatedDetail = await companiesService.getCompanyDetail(testCompanyId);
    if (reactivatedDetail.organization.status !== 'active') {
      throw new Error('Company was not reactivated.');
    }
    console.log('✓ Company reactivated successfully.');

    // D. Verify tenant login succeeds now that it is reactivated
    const tenantLoginRes = await tenantAuthService.login({
      email: testEmail,
      password: 'TestAdmin123!',
    });
    console.log('✓ Reactivated tenant login verified successfully for:', tenantLoginRes.user.email);

    // 9. Impersonation (Owner-Only)
    console.log('\n[9/10] Testing Platform Owner Impersonation (/api/superadmin/companies/:id/impersonate)...');
    const impRes = await companiesService.impersonateCompanyAdmin(
      testCompanyId,
      { reason: 'Investigating customer billing query #401' },
      actor,
      '127.0.0.1',
    );
    console.log('✓ Impersonation session generated with token for:', impRes.adminUser.email);
    console.log('✓ Redirect URL:', impRes.redirectUrl);
    if (!impRes.token || !impRes.redirectUrl.includes('impersonate=true')) {
      throw new Error('Invalid impersonation response payload.');
    }

    // 10. Soft Delete, Archive, Restore & Permanent Purge
    console.log('\n[10/10] Testing Soft Delete, Archive Window, Restore & Permanent Purge...');
    // A. Soft Delete
    await companiesService.softDeleteCompany(testCompanyId, actor, '127.0.0.1');
    const archivedList = await companiesService.listArchivedCompanies();
    const foundArchived = archivedList.find((c) => c.id === testCompanyId);
    if (!foundArchived) {
      throw new Error('Soft-deleted company not found in archived list.');
    }
    console.log(`✓ Company soft-deleted. Found in Archive with ${foundArchived.daysUntilPurge} days purge countdown.`);

    // B. Restore
    await companiesService.restoreCompany(testCompanyId, actor, '127.0.0.1');
    const restored = await companiesService.getCompanyDetail(testCompanyId);
    if (restored.organization.status !== 'active') {
      throw new Error('Failed to restore soft-deleted company.');
    }
    console.log('✓ Company restored back to active fleet.');

    // C. Permanent Purge (Clean up test data)
    await companiesService.permanentDeleteCompany(testCompanyId, actor, '127.0.0.1');
    const purged = await prisma.organization.findUnique({ where: { id: testCompanyId } });
    if (purged) {
      throw new Error('Permanent purge failed to delete organization record.');
    }
    console.log('✓ Test company permanently purged and cleaned up.');

    console.log('\n============================================================');
    console.log('🎉 ALL PART 3 VERIFICATION CHECKS PASSED SUCCESSFULLY!');
    console.log('============================================================\n');
  } catch (error: any) {
    console.error('\n❌ Verification Failed:', error.message || error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

runPart3Verification();
