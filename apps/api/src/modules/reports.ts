import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import {
  authorizeMembership,
  type Permission,
} from "../security/permissions.js";
import { summary } from "./attendance.js";
import { choices, decorative, type Definition } from "./formSchema.js";
import { reportFile } from "../services/reportFile.js";

const types = [
  "inscripciones",
  "participantes",
  "asistencia",
  "certificados",
  "comunicaciones",
  "formularios",
] as const;
type Kind = (typeof types)[number];
const access: Record<Kind, Permission> = {
  inscripciones: "participants:read",
  participantes: "participants:read",
  asistencia: "attendance:manage",
  certificados: "certificates:manage",
  comunicaciones: "emails:history",
  formularios: "forms:manage",
};
const input = z
  .object({
    event: z.string().min(1).max(191).optional(),
    compare: z.string().min(1).max(191).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    status: z.enum(["DRAFT", "PUBLISHED", "COMPLETED", "CANCELLED"]).optional(),
    summary: z.literal("1").optional(),
    kind: z.enum(types).optional(),
    format: z.enum(["csv", "xlsx", "pdf"]).optional(),
  })
  .strict()
  .refine(
    (q) =>
      !!q.kind === !!q.format &&
      !(q.summary && q.kind) &&
      (!q.compare || (!!q.event && q.compare !== q.event)) &&
      (!q.from || !q.to || q.from <= q.to),
  );
const date = (s: string) => new Date(s + "T00:00:00-05:00");
const day = (d: Date) => new Date(+d - 18000000).toISOString().slice(0, 10);
const time = (d: Date | null) =>
  d ? new Date(+d - 18000000).toISOString().slice(0, 19).replace("T", " ") : "";
const ratio = (a: number, b: number) =>
  b ? Math.round((a * 1000) / b) / 10 : null;
const columns: Record<Kind, string[]> = {
  inscripciones: ["Registro", "Fecha", "Estado", "Origen"],
  participantes: ["Registro", "Participante", "Correo", "Estado"],
  asistencia: ["Participante", "Bloque", "Entrada", "Salida", "Asistencia %"],
  certificados: [
    "Participante",
    "Tipo",
    "Estado",
    "Emisión",
    "Asistencia %",
    "Mínimo %",
  ],
  comunicaciones: [
    "Trabajo",
    "Tipo",
    "Estado",
    "Programado",
    "Actualizado",
    "Intentos",
  ],
  formularios: ["Registro", "Formulario", "Versión", "Pregunta", "Respuesta"],
};
type Row = (string | number)[];
export function reportsRouter(db: PrismaClient) {
  const router = Router({ mergeParams: true });
  router.use(rateLimit({ windowMs: 60000, limit: 45 }));
  router.get("/", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const m = res.locals.membership;
    const organizationId: string = m.organizationId;
    const can = (p: Permission) =>
      authorizeMembership(m, m.userId, organizationId, p);
    const parsed = input.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Revisa fechas, eventos y formato." });
      return;
    }
    const q = parsed.data;
    if (!can("events:read")) {
      res.status(403).json({ error: "Sin permiso para consultar eventos." });
      return;
    }
    const people = can("participants:read"),
      attendance = people && can("attendance:manage"),
      certs = people && can("certificates:manage"),
      emails = can("emails:history") && can("communications:manage"),
      forms = people && can("forms:manage");
    const allowed = types.filter(
      (k) =>
        can(access[k]) &&
        (k !== "comunicaciones" || emails) &&
        (k === "comunicaciones" || people) &&
        (k !== "certificados" || attendance),
    );
    if (q.kind && !allowed.includes(q.kind)) {
      res.status(403).json({ error: "Sin permiso para este reporte." });
      return;
    }
    const options =
      q.summary && !q.event
        ? []
        : await db.event.findMany({
            where: { organizationId },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          });
    const ids = [q.event, q.compare].filter((x): x is string => !!x);
    if (ids.some((id) => !options.some((o) => o.id === id))) {
      res.status(404).json({ error: "Evento no disponible." });
      return;
    }
    const events = await db.event.findMany({
      where: {
        organizationId,
        ...(ids.length ? { id: { in: ids } } : {}),
        status: q.status,
        ...(q.from || q.to
          ? {
              startsAt: {
                gte: q.from ? date(q.from) : undefined,
                lt: q.to ? new Date(+date(q.to) + 86400000) : undefined,
              },
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        status: true,
        startsAt: true,
        createdAt: true,
        capacity: true,
        attendancePlan:
          attendance &&
          (!q.kind || q.kind === "asistencia" || q.kind === "certificados"),
        certification:
          certs && (!q.kind || q.kind === "certificados")
            ? {
                where: { organizationId },
                select: { kind: true, threshold: true },
              }
            : false,
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
    const where = { organizationId, eventId: { in: events.map((e) => e.id) } };
    const detail =
      q.kind === "participantes" ||
      q.kind === "asistencia" ||
      q.kind === "certificados";
    const needForms =
      !q.summary && forms && (!q.kind || q.kind === "formularios");
    const registrations =
      people && q.kind !== "comunicaciones"
        ? await db.registration.findMany({
            where,
            select: {
              id: true,
              eventId: true,
              createdAt: true,
              status: true,
              manual: true,
              versionId: true,
              name: detail,
              email: q.kind === "participantes",
              answers: needForms,
              attendance:
                attendance &&
                (!q.kind || ["asistencia", "certificados"].includes(q.kind))
                  ? {
                      where: { organizationId },
                      select: {
                        slot: true,
                        entered: true,
                        exited: true,
                        revision: true,
                      },
                      orderBy: { revision: "desc" },
                    }
                  : false,
              certificates:
                certs && (!q.kind || q.kind === "certificados")
                  ? {
                      where: { organizationId },
                      select: {
                        kind: true,
                        active: true,
                        issuedAt: true,
                        threshold: true,
                        percent: true,
                      },
                    }
                  : false,
            },
            orderBy: { createdAt: "asc" },
          })
        : [];
    const versions = needForms
      ? await db.formVersion.findMany({
          where: {
            organizationId,
            id: { in: [...new Set(registrations.map((r) => r.versionId))] },
          },
          select: {
            id: true,
            number: true,
            form: { select: { title: true } },
            definition: true,
          },
        })
      : [];
    const versionMap = new Map(versions.map((v) => [v.id, v]));
    const jobs =
      emails && (!q.kind || q.kind === "comunicaciones")
        ? await db.mailJob.findMany({
            where,
            select: {
              id: true,
              eventId: true,
              kind: true,
              state: true,
              createdAt: true,
              updatedAt: true,
              scheduled: true,
              attempts: true,
            },
            orderBy: { createdAt: "asc" },
          })
        : [];
    const history = new Map<string, Record<string, number>>();
    function record(d: Date, key: string) {
      const when = day(d);
      const row = history.get(when) ?? {};
      row[key] = (row[key] ?? 0) + 1;
      history.set(when, row);
    }
    const rows: Row[] = [];
    function group<T extends { eventId: string }>(items: T[]) {
      const map = new Map<string, T[]>();
      for (const item of items) {
        const list = map.get(item.eventId) ?? [];
        list.push(item);
        map.set(item.eventId, list);
      }
      return map;
    }
    const grouped = group(registrations);
    const byEvent = group(jobs);
    const stats = events.map((e) => {
      const add = (k: Kind, ...row: Row) => {
        if (q.kind === k)
          rows.push([e.name, e.id, e.status, time(e.startsAt), ...row]);
      };
      record(e.createdAt, "events");
      const participants = grouped.get(e.id) ?? [];
      const plan = e.attendancePlan;
      const blocks = (
        (plan?.slots ?? []) as { label: string; start: string }[]
      ).map((s) => ({ label: s.label, day: day(new Date(s.start)), count: 0 }));
      const days = new Map<string, Set<string>>();
      const policies = (e.certification ?? []).map((p) => ({
        kind: p.kind,
        threshold: p.threshold,
        qualified: 0,
        pending: 0,
      }));
      const answers = new Map<
        string,
        {
          label: string;
          answered: number;
          total: number;
          options: Record<string, number>;
        }
      >();
      const states = { PENDING: 0, CONFIRMED: 0, CANCELLED: 0, REJECTED: 0 };
      let attended = 0,
        issued = 0,
        pending = 0,
        eligible = 0;
      for (const r of participants) {
        states[r.status]++;
        record(r.createdAt, "registrations");
        add(
          "inscripciones",
          r.id,
          time(r.createdAt),
          r.status,
          r.manual ? "Manual" : "Portal",
        );
        add("participantes", r.id, r.name, r.email, r.status);
        const v = versionMap.get(r.versionId);
        if (v)
          for (const field of (v.definition as Definition).fields) {
            if (decorative(field.type)) continue;
            const key = v.id + ":" + field.id;
            const entry = answers.get(key) ?? {
              label: v.form.title + " · v" + v.number + " · " + field.label,
              answered: 0,
              total: 0,
              options: Object.create(null) as Record<string, number>,
            };
            const values =
              (r.answers as Record<string, string[]>)[field.id] ?? [];
            entry.total++;
            if (values.some((x) => x.trim())) entry.answered++;
            if (choices(field.type) || field.type === "accept")
              for (const x of values) {
                const option = field.type === "accept" ? "Acepto" : x;
                entry.options[option] = (entry.options[option] ?? 0) + 1;
              }
            answers.set(key, entry);
            add(
              "formularios",
              r.id,
              v.form.title,
              v.number,
              field.label,
              values.join(" | "),
            );
          }
        for (const c of r.certificates ?? []) {
          issued++;
          record(c.issuedAt, "certificates");
          add(
            "certificados",
            r.name,
            c.kind,
            c.active ? "Vigente" : "Revocado",
            time(c.issuedAt),
            c.percent,
            c.threshold,
          );
        }
        if (r.status !== "CONFIRMED" || !attendance) continue;
        const a = summary(plan ?? null, r.attendance ?? []);
        if (a.attended) attended++;
        if (a.eligible) eligible++;
        if (!blocks.length) add("asistencia", r.name, "Sin plan", "", "", "");
        a.current.forEach((h, i) => {
          const b = blocks[i]!;
          if (h?.entered) {
            b.count++;
            const peopleOnDay = days.get(b.day) ?? new Set<string>();
            peopleOnDay.add(r.id);
            days.set(b.day, peopleOnDay);
            record(h.entered, "entries");
          }
          add(
            "asistencia",
            r.name,
            b.day + " " + b.label,
            time(h?.entered ?? null),
            time(h?.exited ?? null),
            a.percent,
          );
        });
        if (["PUBLISHED", "COMPLETED"].includes(e.status))
          for (const p of policies) {
            if (a.percent >= p.threshold) p.qualified++;
            if (
              (r.certificates ?? []).some((c) => c.kind === p.kind && c.active)
            )
              continue;
            const ok = a.percent >= p.threshold;
            if (ok) {
              pending++;
              p.pending++;
            }
            add(
              "certificados",
              r.name,
              p.kind,
              ok ? "Pendiente" : "No cumple",
              "",
              a.percent,
              p.threshold,
            );
          }
      }
      const mail: Record<string, number> = {};
      for (const job of byEvent.get(e.id) ?? []) {
        mail[job.state] = (mail[job.state] ?? 0) + 1;
        record(job.createdAt, "jobs");
        if (job.state === "ACCEPTED") record(job.updatedAt, "accepted");
        add(
          "comunicaciones",
          job.id,
          job.kind,
          job.state,
          time(job.scheduled),
          time(job.updatedAt),
          job.attempts,
        );
      }
      const active = states.CONFIRMED + states.PENDING;
      return {
        id: e.id,
        name: e.name,
        status: e.status,
        start: time(e.startsAt),
        capacity: e.capacity,
        ...(people
          ? {
              states,
              registered: participants.length,
              active,
              confirmed: states.CONFIRMED,
              occupancy: e.capacity ? ratio(active, e.capacity) : null,
            }
          : {}),
        ...(attendance
          ? {
              attended,
              attendance: ratio(attended, states.CONFIRMED),
              eligible: plan ? eligible : null,
              blocks: q.summary ? [] : blocks,
              days: q.summary
                ? {}
                : Object.fromEntries(
                    blocks.map((b) => [b.day, days.get(b.day)?.size ?? 0]),
                  ),
            }
          : {}),
        ...(certs
          ? {
              issued,
              pending: attendance ? pending : null,
              policies: attendance && !q.summary ? policies : [],
            }
          : {}),
        ...(emails ? { mail } : {}),
        ...(forms ? { answers: [...answers.values()] } : {}),
      };
    });
    if (q.kind && q.format) {
      const metadata = [
        m.organization.name,
        new Date().toISOString(),
        q.from ?? "",
        q.to ?? "",
        q.status ?? "",
        events.map((e) => e.name).join(" | "),
      ];
      const file = await reportFile(
        q.format,
        q.kind,
        metadata,
        [
          "Evento",
          "ID evento",
          "Estado evento",
          "Inicio (Bogotá)",
          ...columns[q.kind],
        ],
        rows,
      );
      await db.auditLog.create({
        data: {
          organizationId,
          actorId: m.userId,
          action: "reports.export." + q.kind + "." + q.format,
          subjectType: "report",
          subjectId: q.event ?? organizationId,
        },
      });
      res
        .attachment(q.kind + "." + q.format)
        .type(file.mime)
        .send(file.bytes);
      return;
    }
    res.json({
      options,
      allowed,
      stats,
      history: [...history]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, values]) => ({ date, values })),
    });
  });
  return router;
}
