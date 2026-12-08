import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL || "admin@company.com";
  const password = process.env.SEED_ADMIN_PASSWORD || "Admin@12345";

  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin already exists: ${email}`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.admin.create({
    data: {
      email,
      passwordHash,
      name: "Platform Administrator",
    },
  });

  console.log("Seeded default admin account:");
  console.log(`  email:    ${email}`);
  console.log(`  password: ${password}`);
  console.log("Change this password immediately after first login in a real deployment.");
}

/** Grants /admin access to a specific phone number via the storefront
 *  Customer login, instead of email/password. Deliberately not exposed in
 *  any UI — see Customer.isAdmin in prisma/schema.prisma — so this is the
 *  only supported way to add another phone-based admin besides editing the
 *  database directly. The migration that introduced Customer.isAdmin
 *  already seeds this same number for `prisma migrate deploy` runs; this
 *  mirrors it here so `npm run seed` alone is also enough. */
async function seedPhoneAdmin() {
  const mobile = "+919948745014";
  await prisma.customer.upsert({
    where: { mobile },
    update: { isAdmin: true },
    create: { mobile, isAdmin: true },
  });
  console.log(`Seeded phone-based admin: ${mobile}`);
}

main()
  .then(seedPhoneAdmin)
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
