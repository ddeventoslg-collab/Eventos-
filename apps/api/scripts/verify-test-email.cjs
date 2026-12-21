// Exclusivamente para recorridos locales con identidades ficticias.
const { PrismaClient } = require("@prisma/client");
const url = process.env.DATABASE_URL;
const email = process.argv[2]?.toLowerCase();
if (!url || !email || !/^[a-z0-9._+-]+@example\.test$/.test(email)) {
  throw new Error("Indica DATABASE_URL y un correo ficticio @example.test.");
}
const destination = new URL(url);
if (
  destination.hostname !== "127.0.0.1" ||
  destination.pathname !== "/eventflow_qr_test"
) {
  throw new Error("Solo se permite la base local eventflow_qr_test.");
}
const prisma = new PrismaClient({ datasources: { db: { url } } });
async function main() {
  await prisma.user.update({
    where: { email },
    data: { emailVerifiedAt: new Date() },
  });
  console.log("Cuenta ficticia marcada como verificada en la base de pruebas.");
}
main()
  .catch(() => {
    console.error("No se pudo verificar la cuenta ficticia.");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
