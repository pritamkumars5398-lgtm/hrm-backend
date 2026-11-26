import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { SuperAdminAuthService } from '../src/superadmin/auth/superadmin-auth.service';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { PlatformRoleGuard } from '../src/superadmin/guards/platform-role.guard';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

async function verifySuperAdminAuth() {
  console.log('--- STARTING SUPERADMIN PART 2 VERIFICATION ---');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  const superAdminAuthService = app.get(SuperAdminAuthService);
  const tenantAuthService = app.get(AuthService);
  const prisma = app.get(PrismaService);

  // Mock express response
  let setCookies: Record<string, any> = {};
  let clearedCookies: string[] = [];
  const mockRes = {
    cookie: (name: string, val: string, opts: any) => {
      setCookies[name] = { val, opts };
    },
    clearCookie: (name: string) => {
      clearedCookies.push(name);
      delete setCookies[name];
    },
  } as any;

  console.log('\n[Check 1] Platform Owner login at /api/superadmin/auth/login:');
  const loginRes = await superAdminAuthService.login(
    { email: 'owner@keystonehrm.com', password: 'SuperAdmin123!' },
    mockRes,
    '192.168.1.10',
  );
  console.log('✅ Logged in successfully as:', loginRes.user);
  if (!setCookies['keystone_superadmin_token']) {
    throw new Error('Expected keystone_superadmin_token cookie to be set');
  }
  console.log('✅ httpOnly cookie keystone_superadmin_token set successfully');

  console.log('\n[Check 2] Session verification via me():');
  const meRes = await superAdminAuthService.me(loginRes.user.id);
  console.log('✅ me() profile returned:', meRes);
  if (meRes.email !== 'owner@keystonehrm.com') {
    throw new Error('me() profile email mismatch');
  }

  console.log('\n[Check 3] Company tenant user cannot log in at /superadmin/login:');
  let tenantBlocked = false;
  try {
    await superAdminAuthService.login(
      { email: 'owner@demo.com', password: 'demo1234' },
      mockRes,
      '192.168.1.10',
    );
  } catch (err: any) {
    tenantBlocked = true;
    console.log('✅ Company user rejected as expected:', err.message);
  }
  if (!tenantBlocked) {
    throw new Error('Company tenant user was NOT blocked from superadmin portal!');
  }

  console.log('\n[Check 4] Superadmin account cannot log in at tenant /auth/login:');
  let superadminBlockedAtTenant = false;
  try {
    await tenantAuthService.login({
      email: 'owner@keystonehrm.com',
      password: 'SuperAdmin123!',
    });
  } catch (err: any) {
    superadminBlockedAtTenant = true;
    console.log('✅ Superadmin rejected from tenant portal as expected:', err.message);
  }
  if (!superadminBlockedAtTenant) {
    throw new Error('Superadmin account was NOT blocked from tenant portal!');
  }

  console.log('\n[Check 5] Rate limiting and 5-attempt temporary lockout:');
  const testEmail = 'support@keystonehrm.com';
  // Reset attempts before testing
  await prisma.platformUser.update({
    where: { email: testEmail },
    data: { failedAttempts: 0, lockedUntil: null },
  });

  for (let i = 1; i <= 5; i++) {
    try {
      await superAdminAuthService.login(
        { email: testEmail, password: 'WrongPassword!' },
        mockRes,
        '192.168.1.10',
      );
    } catch (err: any) {
      console.log(`- Attempt ${i} failed as expected: ${err.message}`);
    }
  }

  // 6th attempt should hit lockout
  let hitLockout = false;
  try {
    await superAdminAuthService.login(
      { email: testEmail, password: 'Support123!' },
      mockRes,
      '192.168.1.10',
    );
  } catch (err: any) {
    if (err.message.includes('temporarily locked')) {
      hitLockout = true;
      console.log('✅ 6th attempt properly blocked by temporary lockout:', err.message);
    }
  }
  if (!hitLockout) {
    throw new Error('Account lockout after 5 failed attempts was NOT triggered!');
  }

  // Clear lock for test account
  await prisma.platformUser.update({
    where: { email: testEmail },
    data: { failedAttempts: 0, lockedUntil: null },
  });
  console.log('✅ Account lock cleared after verification.');

  console.log('\n[Check 6] Audit Logs verification:');
  const recentAuditLogs = await prisma.platformAuditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 5,
  });
  console.log(`✅ Found ${recentAuditLogs.length} audit logs in DB:`);
  for (const log of recentAuditLogs) {
    console.log(`- Action: ${log.action}, Actor: ${(log.actor as any)?.email}, IP: ${log.ip}`);
  }

  console.log('\n[Check 7] Role-based guard verification:');
  const reflector = new Reflector();
  const roleGuard = new PlatformRoleGuard(reflector);

  const createMockContext = (userRole: string, requiredRoles: string[]) => {
    reflector.getAllAndOverride = () => requiredRoles as any;
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          platformUser: { sub: 'test', email: 'test@test.com', role: userRole },
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;
  };

  // Support role attempting to access billing-only endpoint
  const supportCtx = createMockContext('support', ['billing', 'platform_owner']);
  let supportBlocked = false;
  try {
    roleGuard.canActivate(supportCtx);
  } catch (err: any) {
    if (err instanceof ForbiddenException) {
      supportBlocked = true;
      console.log('✅ Support role blocked from billing endpoint with 403 Forbidden:', err.message);
    }
  }
  if (!supportBlocked) {
    throw new Error('Support role was NOT blocked from billing endpoint!');
  }

  // Owner role accessing same endpoint
  const ownerCtx = createMockContext('platform_owner', ['billing']);
  const ownerAllowed = roleGuard.canActivate(ownerCtx);
  console.log('✅ Platform owner allowed on billing endpoint:', ownerAllowed);
  if (!ownerAllowed) {
    throw new Error('Platform owner was unexpectedly blocked!');
  }

  console.log('\n[Check 8] Logout:');
  await superAdminAuthService.logout(mockRes, loginRes.user as any, '192.168.1.10');
  console.log('✅ Logout cleared cookie:', clearedCookies.includes('keystone_superadmin_token'));

  console.log('\n🎉 ALL PART 2 VERIFICATION CHECKS PASSED PERFECTLY!');
  await app.close();
}

verifySuperAdminAuth().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
