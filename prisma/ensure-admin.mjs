// One-time script (run via deploy.sh): ensure a dedicated ADMIN account exists.
// Idempotent upsert on email; touches ONLY this account row + its permission rows.
// Password hash is embedded; plaintext lives only in the vault.
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const EMAIL = "admin@tawasul.com";
const NAME = "Platform Admin";
const PASSWORD_HASH = "$2a$12$oY2GH7UqKKGlKs9PASU5ROOlI2oMFNoXXadv5jXJHYymhb.vrFmIS";

const PERMISSIONS = [
  ["APPOINTMENTS", "READ"], ["APPOINTMENTS", "UPDATE"], ["APPOINTMENTS", "DELETE"],
  ["PATIENTS", "READ"],
  ["DOCTORS", "CREATE"], ["DOCTORS", "READ"], ["DOCTORS", "UPDATE"],
  ["PAYMENTS", "READ"],
  ["SETTINGS", "READ"], ["SETTINGS", "UPDATE"],
  ["STAFF", "CREATE"], ["STAFF", "READ"], ["STAFF", "UPDATE"], ["STAFF", "DELETE"],
];

const user = await prisma.user.upsert({
  where: { email: EMAIL },
  create: {
    email: EMAIL,
    name: NAME,
    password: PASSWORD_HASH,
    accountType: "ADMIN",
    emailVerified: true,
    isActive: true,
  },
  update: {
    name: NAME,
    accountType: "ADMIN",
    isActive: true,
  },
});

for (const [resource, action] of PERMISSIONS) {
  await prisma.permission.upsert({
    where: { userId_resource_action: { userId: user.id, resource, action } },
    create: { userId: user.id, resource, action },
    update: {},
  });
}

console.log("ENSURE_ADMIN_OK id=" + user.id + " email=" + user.email + " accountType=" + user.accountType);
await prisma.$disconnect();
