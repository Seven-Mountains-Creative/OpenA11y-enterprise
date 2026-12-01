/**
 * Seeds a Super Admin for local/dev when SEED_ADMIN_EMAIL + SEED_ADMIN_PASSWORD are set.
 * Invitation-only in production — do not rely on seed for prod user creation.
 */
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    console.log("Skip seed: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create a Super Admin.");
    return;
  }
  if (password.length < 12) {
    throw new Error("SEED_ADMIN_PASSWORD must be at least 12 characters");
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      name: process.env.SEED_ADMIN_NAME ?? "Super Admin",
      passwordHash,
      role: Role.SUPER_ADMIN,
      emailVerified: new Date(),
    },
    update: {
      passwordHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });
  console.log(`Seeded Super Admin: ${user.email} (${user.id})`);

  const market = await prisma.market.upsert({
    where: { code: "DEFAULT" },
    create: { name: "Default market", code: "DEFAULT" },
    update: { name: "Default market" },
  });
  await prisma.userMarket.upsert({
    where: { userId_marketId: { userId: user.id, marketId: market.id } },
    create: { userId: user.id, marketId: market.id },
    update: {},
  });
  console.log(`Seeded market ${market.code} and assigned to ${user.email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
