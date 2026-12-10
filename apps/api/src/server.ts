import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";

const app = createApp({
  prisma,
  databaseCheck: async () => {
    await prisma.$queryRaw`SELECT 1`;
  },
});

const server = app.listen(env.PORT, () => {
  console.info(
    `API de EventFlow QR disponible en http://localhost:${env.PORT}`,
  );
});

const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
