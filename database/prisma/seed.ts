/**
 * Seeds Super Admin (+ optional Sales Representative) for local/dev when SEED_* env vars are set.
 * Invitation-only in production — do not rely on seed for prod user creation.
 * Upserts only; does not wipe existing data.
 */
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function upsertUser(opts: {
  email: string;
  password: string;
  name: string;
  role: Role;
}): Promise<{ id: string; email: string }> {
  if (opts.password.length < 12) {
    throw new Error(`Seed password for ${opts.email} must be at least 12 characters`);
  }
  const passwordHash = await bcrypt.hash(opts.password, 12);
  const user = await prisma.user.upsert({
    where: { email: opts.email },
    create: {
      email: opts.email,
      name: opts.name,
      passwordHash,
      role: opts.role,
      emailVerified: new Date(),
    },
    update: {
      passwordHash,
      role: opts.role,
      isActive: true,
      name: opts.name,
    },
  });
  return user;
}

async function ensureDefaultMarket(userId: string, email: string) {
  const market = await prisma.market.upsert({
    where: { code: "DEFAULT" },
    create: { name: "Default market", code: "DEFAULT" },
    update: { name: "Default market" },
  });
  await prisma.userMarket.upsert({
    where: { userId_marketId: { userId, marketId: market.id } },
    create: { userId, marketId: market.id },
    update: {},
  });
  console.log(`Seeded market ${market.code} and assigned to ${email}`);
}

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    console.log("Skip Super Admin seed: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.");
  } else {
    const admin = await upsertUser({
      email: adminEmail,
      password: adminPassword,
      name: process.env.SEED_ADMIN_NAME ?? "Super Admin",
      role: Role.SUPER_ADMIN,
    });
    console.log(`Seeded Super Admin: ${admin.email} (${admin.id})`);
    await ensureDefaultMarket(admin.id, admin.email);
  }

  const salesEmail = process.env.SEED_SALES_EMAIL?.trim().toLowerCase();
  const salesPassword = process.env.SEED_SALES_PASSWORD;
  if (!salesEmail || !salesPassword) {
    console.log("Skip Sales Rep seed: set SEED_SALES_EMAIL and SEED_SALES_PASSWORD.");
  } else {
    const sales = await upsertUser({
      email: salesEmail,
      password: salesPassword,
      name: process.env.SEED_SALES_NAME ?? "Sales Representative",
      role: Role.SALES_REPRESENTATIVE,
    });
    console.log(`Seeded Sales Representative: ${sales.email} (${sales.id})`);
    await ensureDefaultMarket(sales.id, sales.email);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
