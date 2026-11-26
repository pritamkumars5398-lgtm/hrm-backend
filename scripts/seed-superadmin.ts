import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';

const BCRYPT_ROUNDS = 10;

async function main() {
  const prisma = new PrismaClient();
  await prisma.$connect();
  console.log('Connected to MongoDB via Prisma for SuperAdmin seeding.');

  const ownerEmail = (process.env.SUPERADMIN_EMAIL || 'owner@keystonehrm.com').trim().toLowerCase();
  const ownerPassword = process.env.SUPERADMIN_PASSWORD || 'SuperAdmin123!';
  const ownerName = process.env.SUPERADMIN_NAME || 'Platform Owner';

  const accounts = [
    {
      email: ownerEmail,
      name: ownerName,
      password: ownerPassword,
      role: 'platform_owner',
    },
    {
      email: 'support@keystonehrm.com',
      name: 'Pooja Sharma (Support Lead)',
      password: process.env.SUPERADMIN_SUPPORT_PASSWORD || 'Support123!',
      role: 'support',
    },
    {
      email: 'billing@keystonehrm.com',
      name: 'Rohan Mehra (Finance & Billing)',
      password: process.env.SUPERADMIN_BILLING_PASSWORD || 'Billing123!',
      role: 'billing',
    },
  ];

  for (const acc of accounts) {
    const passwordHash = await bcrypt.hash(acc.password, BCRYPT_ROUNDS);
    const existing = await prisma.platformUser.findUnique({
      where: { email: acc.email },
    });

    if (!existing) {
      const created = await prisma.platformUser.create({
        data: {
          id: `pu-${randomUUID().slice(0, 8)}`,
          email: acc.email,
          passwordHash,
          name: acc.name,
          role: acc.role,
          isActive: true,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      console.log(`✅ Created platform user: ${created.email} (Role: ${created.role})`);
    } else {
      const updated = await prisma.platformUser.update({
        where: { email: acc.email },
        data: {
          passwordHash,
          name: acc.name,
          role: acc.role,
          isActive: true,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      console.log(`🔄 Updated platform user: ${updated.email} (Role: ${updated.role})`);
    }
  }

  console.log('\n--- PLATFORM USERS IN DB ---');
  const allPlatformUsers = await prisma.platformUser.findMany();
  for (const u of allPlatformUsers) {
    console.log(`- ${u.name} <${u.email}>: Role=${u.role}, Active=${u.isActive}`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('❌ Failed to seed Super Admin accounts:', err);
  process.exit(1);
});
