import { Prisma, type PrismaClient } from "@prisma/client";
import { Router, type RequestHandler } from "express";
import sharp from "sharp";
import { reportsRouter } from "./reports.js";
import { eventRouter } from "./events.js";
import { qrRouter } from "./qr.js";
import { communications } from "./communications.js";
import { certificateRouter } from "./certificates.js";
import { attendanceRouter } from "./attendance.js";
import { registrationRouter } from "./registrations.js";
import { formRouter } from "./forms.js";
import { z } from "zod";
import { allowedOrigins } from "../config/env.js";
import { requireSession } from "../middlewares/session.js";
import {
  authorizeMembership,
  type Permission,
} from "../security/permissions.js";

const fields = z.object({
  name: z.string().trim().min(2).max(191),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .min(2)
    .max(100),
  shortName: z.string().trim().max(100).optional(),
  type: z
    .enum([
      "UNIVERSITY",
      "STUDENT_ASSOCIATION",
      "EDUCATION",
      "COMPANY",
      "FOUNDATION",
      "RELIGIOUS",
      "INDEPENDENT",
      "OTHER",
    ])
    .default("OTHER"),
  description: z.string().trim().max(2000).optional(),
  country: z.string().trim().min(1).max(100).default("Colombia"),
  region: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  contactEmail: z
    .union([z.string().trim().email().max(191), z.literal("")])
    .optional(),
  phone: z.string().trim().max(40).optional(),
  website: z
    .union([
      z
        .string()
        .url()
        .refine((url) => /^https?:\/\//i.test(url)),
      z.literal(""),
    ])
    .optional(),
  timezone: z
    .string()
    .max(64)
    .refine((value) => {
      try {
        Intl.DateTimeFormat("es", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    })
    .default("America/Bogota"),
  language: z
    .string()
    .regex(/^[a-z]{2}(?:-[A-Z]{2})?$/)
    .default("es"),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#385de4"),
});

const organizationStateActions = [
  "organization.archived",
  "organization.restored",
  "platform.organization_suspended",
  "platform.organization_reactivated",
];

async function lastChangeWasOwnerArchive(
  db: PrismaClient | Prisma.TransactionClient,
  organizationId: string,
): Promise<boolean> {
  const events = await db.auditLog.findMany({
    where: { organizationId, action: { in: organizationStateActions } },
    select: { action: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 2,
  });
  // Un empate impide determinar el orden con seguridad; se rechaza la restauración.
  if (
    events.length > 1 &&
    events[0]!.createdAt.getTime() === events[1]!.createdAt.getTime()
  )
    return false;
  return events[0]?.action === "organization.archived";
}

async function lockAndAuthorizeManagement(
  tx: Prisma.TransactionClient,
  organizationId: string,
  userId: string,
): Promise<boolean> {
  await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
  const membership = await tx.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    include: { organization: true, user: { select: { isActive: true } } },
  });
  return Boolean(
    membership?.user.isActive &&
    authorizeMembership(
      membership,
      userId,
      organizationId,
      "organization:manage",
    ),
  );
}

export function organizationScope(
  prisma: PrismaClient,
  permission: Permission,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const organizationId = req.params.organizationId;
      if (typeof organizationId !== "string" || organizationId.length > 191) {
        res.status(404).json({ error: "Organización no disponible." });
        return;
      }
      const userId = res.locals.auth.user.id as string;
      const membership = await prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
        include: { organization: true },
      });
      if (
        !authorizeMembership(membership, userId, organizationId, permission)
      ) {
        if (membership) {
          await prisma.auditLog.create({
            data: {
              actorId: userId,
              organizationId,
              action: "authorization.denied",
              subjectType: "organization",
              subjectId: organizationId,
            },
          });
        }
        res.status(404).json({ error: "Organización no disponible." });
        return;
      }
      res.locals.membership = membership;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function organizationRouter(prisma: PrismaClient) {
  const router = Router();
  router.use((req, res, next) => {
    if (
      req.method !== "GET" &&
      (!req.get("origin") || !allowedOrigins.includes(req.get("origin")!))
    ) {
      res.status(403).json({ error: "Origen no autorizado." });
      return;
    }
    next();
  });
  router.use(requireSession(prisma));
  router.use(
    "/:organizationId/mail",
    organizationScope(prisma, "communications:manage"),
    communications(prisma),
  );
  router.use(
    "/:organizationId/certificates",
    organizationScope(prisma, "certificates:manage"),
    certificateRouter(prisma),
  );
  router.use(
    "/:organizationId/attendance",
    organizationScope(prisma, "attendance:manage"),
    attendanceRouter(prisma),
  );
  router.use(
    "/:organizationId/qr",
    organizationScope(prisma, "organization:read"),
    qrRouter(prisma),
  );
  router.use(
    "/:organizationId/registrations",
    organizationScope(prisma, "events:read"),
    registrationRouter(prisma),
  );
  router.use(
    "/:organizationId/forms",
    organizationScope(prisma, "forms:manage"),
    organizationScope(prisma, "events:read"),
    formRouter(prisma),
  );
  router.use(
    "/:organizationId/reports",
    organizationScope(prisma, "reports:read"),
    reportsRouter(prisma),
  );
  router.use("/:organizationId/events", eventRouter(prisma));
  router.get("/", async (_req, res, next) => {
    try {
      const memberships = await prisma.organizationMember.findMany({
        where: {
          userId: res.locals.auth.user.id,
          isActive: true,
          organization: { status: "ACTIVE" },
        },
        include: { organization: true },
        orderBy: { createdAt: "asc" },
      });
      res.json({
        organizations: memberships.map(
          ({ role, permissions, organization }) => ({
            ...organization,
            role,
            permissions,
          }),
        ),
      });
    } catch (error) {
      next(error);
    }
  });
  router.post("/", async (req, res, next) => {
    const parsed = fields.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Revisa los datos de la organización." });
      return;
    }
    try {
      const userId = res.locals.auth.user.id as string;
      const organization = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
        const currentUser = await tx.user.findUnique({
          where: { id: userId },
          select: { isActive: true },
        });
        if (!currentUser?.isActive) throw new Error("USER_INACTIVE");
        const item = await tx.organization.create({ data: parsed.data });
        await tx.organizationMember.create({
          data: { organizationId: item.id, userId, role: "OWNER" },
        });
        await tx.auditLog.create({
          data: {
            actorId: userId,
            organizationId: item.id,
            action: "organization.created",
            subjectType: "organization",
            subjectId: item.id,
          },
        });
        return item;
      });
      res
        .status(201)
        .json({ organization: { ...organization, role: "OWNER" } });
    } catch (error) {
      if (error instanceof Error && error.message === "USER_INACTIVE") {
        res.status(403).json({ error: "Cuenta no disponible." });
        return;
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        res.status(409).json({ error: "El identificador ya está en uso." });
        return;
      }
      next(error);
    }
  });
  router.get("/archived", async (_req, res, next) => {
    try {
      const owned = await prisma.organizationMember.findMany({
        where: {
          userId: res.locals.auth.user.id,
          isActive: true,
          role: "OWNER",
          organization: { status: "SUSPENDED" },
        },
        select: { organization: { select: { id: true, name: true } } },
        take: 100,
      });
      const checks = await Promise.all(
        owned.map(async ({ organization }) => ({
          organization,
          allowed: await lastChangeWasOwnerArchive(prisma, organization.id),
        })),
      );
      res.json({
        organizations: checks
          .filter((item) => item.allowed)
          .map((item) => item.organization),
      });
    } catch (error) {
      next(error);
    }
  });
  router.post("/:organizationId/restore", async (req, res, next) => {
    const id =
      typeof req.params.organizationId === "string"
        ? req.params.organizationId
        : "";
    if (
      !id ||
      id.length > 191 ||
      !z
        .object({ confirm: z.literal(true) })
        .strict()
        .safeParse(req.body).success
    ) {
      res.status(400).json({ error: "Confirma la restauración." });
      return;
    }
    try {
      const restored = await prisma.$transaction(async (tx) => {
        const auth = res.locals.auth as {
          user: { id: string };
          sessionId: string;
          tokenHash: string;
        };
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${auth.user.id} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${id} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM Session WHERE id = ${auth.sessionId} FOR UPDATE`;
        const session = await tx.session.findFirst({
          where: {
            id: auth.sessionId,
            userId: auth.user.id,
            tokenHash: auth.tokenHash,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        });
        const membership = await tx.organizationMember.findUnique({
          where: {
            organizationId_userId: {
              organizationId: id,
              userId: res.locals.auth.user.id,
            },
          },
          select: {
            role: true,
            isActive: true,
            user: { select: { isActive: true } },
            organization: { select: { status: true } },
          },
        });
        if (
          !session ||
          !membership ||
          membership.role !== "OWNER" ||
          !membership.isActive ||
          !membership.user.isActive ||
          membership.organization.status !== "SUSPENDED" ||
          !(await lastChangeWasOwnerArchive(tx, id))
        )
          return false;
        const updated = await tx.organization.updateMany({
          where: { id, status: "SUSPENDED" },
          data: { status: "ACTIVE" },
        });
        if (!updated.count) return false;
        await tx.auditLog.create({
          data: {
            actorId: res.locals.auth.user.id,
            organizationId: id,
            action: "organization.restored",
            subjectType: "organization",
            subjectId: id,
          },
        });
        return true;
      });
      if (!restored) {
        res
          .status(404)
          .json({ error: "Organización no disponible para restaurar." });
        return;
      }
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  router.get(
    "/:organizationId",
    organizationScope(prisma, "organization:read"),
    (_req, res) => {
      const { organization, role, permissions } = res.locals.membership;
      res.json({ organization: { ...organization, role, permissions } });
    },
  );
  router.patch(
    "/:organizationId",
    organizationScope(prisma, "organization:manage"),
    async (req, res, next) => {
      const parsed = fields.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Revisa los datos de la organización." });
        return;
      }
      try {
        const membership = res.locals.membership;
        const organization = await prisma.$transaction(async (tx) => {
          if (
            !(await lockAndAuthorizeManagement(
              tx,
              membership.organizationId,
              res.locals.auth.user.id,
            ))
          )
            return null;
          const result = await tx.organization.updateMany({
            where: {
              id: membership.organizationId,
              status: "ACTIVE",
              members: {
                some: {
                  userId: res.locals.auth.user.id,
                  isActive: true,
                  role: { in: ["OWNER", "ADMIN"] },
                },
              },
            },
            data: parsed.data,
          });
          if (!result.count) return null;
          await tx.auditLog.create({
            data: {
              actorId: res.locals.auth.user.id,
              organizationId: membership.organizationId,
              action: "organization.updated",
              subjectType: "organization",
              subjectId: membership.organizationId,
            },
          });
          return tx.organization.findUnique({
            where: { id: membership.organizationId },
          });
        });
        if (!organization) {
          res.status(404).json({ error: "Organización no disponible." });
          return;
        }
        res.json({ organization: { ...organization, role: membership.role } });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          res.status(409).json({ error: "El identificador ya está en uso." });
          return;
        }
        next(error);
      }
    },
  );
  router.put(
    "/:organizationId/logo",
    organizationScope(prisma, "organization:manage"),
    async (req, res, next) => {
      const parsed = z
        .object({
          data: z
            .string()
            .max(400000)
            .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            "Selecciona una imagen PNG, JPEG o WebP válida de hasta 300 KB.",
        });
        return;
      }
      try {
        const input = Buffer.from(parsed.data.data.split(",")[1]!, "base64");
        if (input.length > 300000) {
          res.status(400).json({ error: "La imagen es demasiado grande." });
          return;
        }
        const image = sharp(input, {
          limitInputPixels: 16000000,
          failOn: "error",
        });
        const metadata = await image.metadata();
        if (
          !["png", "jpeg", "webp"].includes(metadata.format ?? "") ||
          (metadata.pages ?? 1) !== 1
        ) {
          res.status(400).json({ error: "Formato de imagen no admitido." });
          return;
        }
        const output = await image
          .resize(512, 512, { fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer();
        const orgId = res.locals.membership.organizationId as string;
        await prisma.$transaction(async (tx) => {
          if (
            !(await lockAndAuthorizeManagement(
              tx,
              orgId,
              res.locals.auth.user.id,
            ))
          )
            throw new Error("ORGANIZATION_UNAVAILABLE");
          const updated = await tx.organization.updateMany({
            where: {
              id: orgId,
              status: "ACTIVE",
              members: {
                some: {
                  userId: res.locals.auth.user.id,
                  isActive: true,
                  role: { in: ["OWNER", "ADMIN"] },
                },
              },
            },
            data: {
              logo: `data:image/png;base64,${output.toString("base64")}`,
            },
          });
          if (!updated.count) throw new Error("Organización no disponible.");
          await tx.auditLog.create({
            data: {
              actorId: res.locals.auth.user.id,
              organizationId: orgId,
              action: "organization.logo_updated",
              subjectType: "organization",
              subjectId: orgId,
            },
          });
        });
        res.status(204).end();
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "ORGANIZATION_UNAVAILABLE"
        ) {
          res.status(404).json({ error: "Organización no disponible." });
          return;
        }
        if (
          error instanceof Error &&
          /input|image|pixel|corrupt|unsupported/i.test(error.message)
        ) {
          res.status(400).json({ error: "No se pudo procesar la imagen." });
          return;
        }
        next(error);
      }
    },
  );
  router.post(
    "/:organizationId/archive",
    organizationScope(prisma, "organization:manage"),
    async (_req, res, next) => {
      if (res.locals.membership.role !== "OWNER") {
        res.status(403).json({ error: "Solo el propietario puede archivar." });
        return;
      }
      try {
        const id = res.locals.membership.organizationId as string;
        const archived = await prisma.$transaction(async (tx) => {
          const result = await tx.organization.updateMany({
            where: {
              id,
              status: "ACTIVE",
              members: {
                some: {
                  userId: res.locals.auth.user.id,
                  isActive: true,
                  role: "OWNER",
                },
              },
            },
            data: { status: "SUSPENDED" },
          });
          if (!result.count) return false;
          await tx.auditLog.create({
            data: {
              actorId: res.locals.auth.user.id,
              organizationId: id,
              action: "organization.archived",
              subjectType: "organization",
              subjectId: id,
            },
          });
          return true;
        });
        if (!archived) {
          res.status(404).json({ error: "Organización no disponible." });
          return;
        }
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}
