const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const databaseUrl = new URL(process.env.DATABASE_URL || "");
const email = process.env.DEMO_ADMIN_EMAIL || "";
const password = process.env.DEMO_ADMIN_PASSWORD || "";

if (
  databaseUrl.hostname !== "127.0.0.1" ||
  databaseUrl.port !== "3307" ||
  databaseUrl.pathname !== "/eventflow_qr_demo" ||
  databaseUrl.username !== "eventflow_demo_app"
) {
  throw new Error("El seed solo puede ejecutarse en eventflow_qr_demo.");
}
if (!/^[^\s@]+@eventflow\.test$/i.test(email) || password.length < 20) {
  throw new Error(
    "Configura una cuenta ficticia .test y una clave demo única de 20+ caracteres.",
  );
}

const db = new PrismaClient({ datasources: { db: { url: databaseUrl.href } } });

async function main() {
  const outsideUsers = await db.user.count({
    where: { email: { not: email } },
  });
  const outsideOrganizations = await db.organization.count({
    where: { slug: { not: "eventflow-demo" } },
  });
  if (outsideUsers || outsideOrganizations) {
    throw new Error(
      "La base demo contiene registros ajenos al seed; se detuvo sin cambios.",
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const now = new Date();
  const startsAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  startsAt.setUTCHours(16, 0, 0, 0);
  const endsAt = new Date(startsAt.getTime() + 3 * 60 * 60 * 1000);

  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({
      where: { id: "global" },
      create: { id: "global", registrationEnabled: false },
      update: { registrationEnabled: false },
    });

    const user = await tx.user.upsert({
      where: { email },
      create: {
        email,
        displayName: "Organizador de demostración",
        passwordHash,
        emailVerifiedAt: now,
        isActive: true,
        isSuperAdmin: false,
      },
      update: {
        displayName: "Organizador de demostración",
        passwordHash,
        emailVerifiedAt: now,
        isActive: true,
        isSuperAdmin: false,
      },
      select: { id: true },
    });

    const organization = await tx.organization.upsert({
      where: { slug: "eventflow-demo" },
      create: {
        name: "Organización de demostración",
        shortName: "Demo EventFlow",
        type: "EDUCATION",
        description: "Datos ficticios para conocer EventFlow QR.",
        country: "Colombia",
        city: "Bogotá",
        contactEmail: "contacto@eventflow.test",
        language: "es",
        primaryColor: "#385de4",
        slug: "eventflow-demo",
        timezone: "America/Bogota",
      },
      update: {
        name: "Organización de demostración",
        description: "Datos ficticios para conocer EventFlow QR.",
        contactEmail: "contacto@eventflow.test",
      },
      select: { id: true },
    });

    await tx.organizationMember.upsert({
      where: {
        organizationId_userId: {
          organizationId: organization.id,
          userId: user.id,
        },
      },
      create: {
        organizationId: organization.id,
        userId: user.id,
        role: "OWNER",
        isActive: true,
      },
      update: { role: "OWNER", isActive: true, permissions: null },
    });

    await tx.event.upsert({
      where: { publicSlug: "encuentro-demo-eventflow" },
      create: {
        organizationId: organization.id,
        organizerId: user.id,
        name: "Encuentro de innovación — demostración",
        publicSlug: "encuentro-demo-eventflow",
        description:
          "Evento ficticio para explorar la gestión de EventFlow QR.",
        mode: "HYBRID",
        location: "Bogotá — ubicación de demostración",
        capacity: 120,
        status: "PUBLISHED",
        startsAt,
        endsAt,
        timezone: "America/Bogota",
        accepting: false,
      },
      update: {
        organizerId: user.id,
        name: "Encuentro de innovación — demostración",
        description:
          "Evento ficticio para explorar la gestión de EventFlow QR.",
        status: "PUBLISHED",
        startsAt,
        endsAt,
        accepting: false,
      },
    });
  });

  console.log("Seed demo sintético listo; registro público deshabilitado.");
}

main()
  .catch(() => {
    console.error("El seed demo falló; no se muestran datos sensibles.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
