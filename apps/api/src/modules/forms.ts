import { Router, type RequestHandler } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import sharp from "sharp";
import { authorizeMembership } from "../security/permissions.js";
import { definition, publishable } from "./formSchema.js";

const key = z.string().min(1).max(191);
const revision = z.number().int().positive();
const create = z.object({ eventId: key, draft: definition }).strict();
const edit = z.object({ revision, draft: definition }).strict();
const publish = z.object({ revision, confirm: z.literal(true) }).strict();
const summary = {
  id: true,
  title: true,
  eventId: true,
  published: true,
  revision: true,
  updatedAt: true,
} as const;
const unavailable = { error: "Formulario o evento no disponible." };

async function safeImage(value: string, width: number) {
  if (!value) return "";
  const image = sharp(Buffer.from(value.split(",")[1]!, "base64"), {
    limitInputPixels: 12000000,
    failOn: "error",
  });
  const info = await image.metadata();
  if (
    !["png", "jpeg", "webp"].includes(info.format) ||
    (info.pages && info.pages > 1)
  )
    throw Error();
  const bytes = await image
    .rotate()
    .resize({ width, height: width, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 83 })
    .toBuffer();
  return "data:image/webp;base64," + bytes.toString("base64");
}
export function formRouter(db: PrismaClient) {
  const router = Router({ mergeParams: true });
  router.get("/", async (_req, res) => {
    const organizationId: string = res.locals.membership.organizationId;
    const [forms, events] = await db.$transaction([
      db.eventForm.findMany({
        where: { organizationId },
        select: summary,
        orderBy: { updatedAt: "desc" },
      }),
      db.event.findMany({
        where: { organizationId },
        select: { id: true, name: true, status: true, startsAt: true },
        orderBy: { startsAt: "desc" },
      }),
    ]);
    res.json({ forms, events });
  });
  router.get("/:id", async (req, res) => {
    const organizationId: string = res.locals.membership.organizationId;
    const form = await db.eventForm.findFirst({
      where: { id: req.params.id, organizationId },
      select: {
        ...summary,
        draft: true,
        versions: {
          where: { organizationId },
          select: { number: true, revision: true, createdAt: true },
          orderBy: { number: "desc" },
        },
      },
    });
    if (!form) {
      res.status(404).json(unavailable);
      return;
    }
    res.json(form);
  });
  router.get("/:id/versions/:number", async (req, res) => {
    const organizationId: string = res.locals.membership.organizationId;
    const n = z.coerce
      .number()
      .int()
      .positive()
      .max(2147483647)
      .safeParse(req.params.number);
    const version =
      n.success &&
      (await db.formVersion.findFirst({
        where: { organizationId, formId: req.params.id, number: n.data },
        select: { number: true, definition: true },
      }));
    if (!version) {
      res.status(404).json(unavailable);
      return;
    }
    res.json(version);
  });
  function write(action: "create" | "edit" | "publish"): RequestHandler {
    return async (req, res) => {
      const parsed = (
        action === "create" ? create : action === "edit" ? edit : publish
      ).safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: "Revisa los campos y las opciones del formulario." });
        return;
      }
      const data = parsed.data;
      const organizationId: string = res.locals.membership.organizationId;
      const userId: string = res.locals.auth.user.id;
      const id = String(req.params.id ?? "");
      if ("draft" in data) {
        const prior =
          action === "edit"
            ? await db.eventForm.findFirst({
                where: { organizationId, id },
                select: { draft: true },
              })
            : null;
        const previous = definition.safeParse(prior?.draft).data;
        try {
          if (previous?.logo !== data.draft.logo)
            data.draft.logo = await safeImage(data.draft.logo, 360);
          if (previous?.header !== data.draft.header)
            data.draft.header = await safeImage(data.draft.header, 1400);
          if (!definition.safeParse(data.draft).success) throw Error();
        } catch {
          res.status(400).json({
            error: "Revisa el formato o reduce el tamaño de las imágenes.",
          });
          return;
        }
      }
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
        const member = await tx.organizationMember.findUnique({
          where: { organizationId_userId: { organizationId, userId } },
          include: {
            organization: { select: { status: true } },
            user: { select: { isActive: true } },
          },
        });
        if (
          !member?.user.isActive ||
          !authorizeMembership(
            member,
            userId,
            organizationId,
            "forms:manage",
          ) ||
          !authorizeMembership(member, userId, organizationId, "events:read")
        )
          return 403;
        const current =
          "eventId" in data
            ? null
            : await tx.eventForm.findFirst({ where: { organizationId, id } });
        const eventId = "eventId" in data ? data.eventId : current?.eventId;
        if (!eventId) return 404;
        const event = await tx.event.findFirst({
          where: { organizationId, id: eventId },
          select: { status: true },
        });
        if (!event) return 404;
        if (!["DRAFT", "PUBLISHED"].includes(event.status)) return 409;
        if ("revision" in data && current?.revision !== data.revision)
          return 409;
        let form;
        if ("eventId" in data) {
          form = await tx.eventForm.create({
            data: {
              organizationId,
              eventId,
              draft: data.draft,
              title: data.draft.title,
            },
            select: summary,
          });
        } else if ("draft" in data) {
          form = await tx.eventForm.update({
            where: { organizationId, id },
            data: {
              draft: data.draft,
              title: data.draft.title,
              revision: { increment: 1 },
            },
            select: summary,
          });
        } else {
          const snapshot = publishable.safeParse(current?.draft);
          if (!snapshot.success || !current) return 400;
          if (
            await tx.formVersion.findFirst({
              where: { organizationId, formId: id, revision: data.revision },
              select: { id: true },
            })
          )
            return 409;
          form = await tx.eventForm.update({
            where: { organizationId, id },
            data: { published: { increment: 1 } },
            select: summary,
          });
          await tx.formVersion.create({
            data: {
              organizationId,
              formId: id,
              number: form.published,
              revision: data.revision,
              definition: snapshot.data,
            },
          });
        }
        await tx.auditLog.create({
          data: {
            actorId: userId,
            organizationId,
            subjectId: form.id,
            subjectType: "form",
            action: "form." + action,
          },
        });
        return form;
      });
      if (typeof result === "number") {
        res.status(result).json({
          error:
            result === 409
              ? "Revisa si el evento se cerró o el formulario cambió en otra pestaña. Recarga antes de continuar."
              : result === 400
                ? "Incluye al menos una pregunta válida."
                : unavailable.error,
        });
        return;
      }
      res.status(action === "create" ? 201 : 200).json(result);
    };
  }
  router.post("/", write("create"));
  router.put("/:id", write("edit"));
  router.post("/:id/publish", write("publish"));
  return router;
}
