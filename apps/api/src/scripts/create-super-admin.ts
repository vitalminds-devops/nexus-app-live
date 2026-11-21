// Creates the first SUPER_ADMIN. Run once per environment:
//   SUPER_ADMIN_EMAIL=… SUPER_ADMIN_PASSWORD=… node dist/scripts/create-super-admin.js
// The password is temporary: the account must change it on first login (0005).
import bcrypt from 'bcryptjs';
import { BCRYPT_COST } from '../auth/auth.service.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { PG_SESSION } from '../prisma/prisma.service.js';

const { DATABASE_URL, SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL || !SUPER_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD) {
  throw new Error('DATABASE_URL, SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD are required');
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL, ...PG_SESSION }) });
try {
  if (await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })) {
    throw new Error('A SUPER_ADMIN already exists; create more from the app');
  }
  const user = await prisma.user.create({
    data: {
      role: 'SUPER_ADMIN',
      email: SUPER_ADMIN_EMAIL,
      passwordHash: await bcrypt.hash(SUPER_ADMIN_PASSWORD, BCRYPT_COST),
      firstName: 'Platform',
      lastName: 'Administrator',
      mustChangePassword: true,
    },
  });
  console.log(`Created SUPER_ADMIN ${user.email} (${user.id})`);
} finally {
  await prisma.$disconnect();
}
