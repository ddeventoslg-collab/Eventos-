import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { hashToken } from "../security/tokens.js";
import type { Trigger } from "../modules/mailDesign.js";

type Tx = Prisma.TransactionClient;
export async function automatic(
  tx: Tx,
  organizationId: string,
  eventId: string,
  kinds: Trigger[],
  registrationId?: string,
  certificateId?: string,
) {
  const ref = { organizationId, eventId };
  const rules = await tx.mailRule.findMany({
    where: { ...ref, enabled: true, kind: { in: kinds } },
  });
  if (!rules.length) return;
  const event = await tx.event.findFirst({
    where: { organizationId, id: eventId },
    select: {
      senderEmailId: true,
      startsAt: true,
      endsAt: true,
      updatedAt: true,
      status: true,
    },
  });
  if (!event?.senderEmailId) return;
  for (const rule of rules) {
    const kind = rule.kind as Trigger;
    let scheduled = new Date();
    if (kind === "REMINDER") {
      if (
        !event.startsAt ||
        event.startsAt <= scheduled ||
        event.status !== "PUBLISHED"
      )
        continue;
      scheduled = new Date(
        Math.max(Date.now(), +event.startsAt - rule.minutes * 60000),
      );
    }
    if (kind === "THANKS") {
      if (!event.endsAt || event.status === "CANCELLED") continue;
      scheduled = new Date(+event.endsAt + rule.minutes * 60000);
    }
    const rows = registrationId
      ? [{ id: registrationId }]
      : await tx.registration.findMany({
          where: {
            ...ref,
            status:
              kind === "CANCELLED" || kind === "CHANGED"
                ? { in: ["CONFIRMED", "PENDING"] }
                : "CONFIRMED",
          },
          select: { id: true },
        });
    const batch = randomUUID();
    for (let i = 0; i < rows.length; i += 200) {
      const data = rows.slice(i, i + 200).map(({ id }) => ({
        ...ref,
        senderId: event.senderEmailId!,
        actorId: rule.actorId,
        registrationId: id,
        kind,
        templateId: rule.templateId,
        scheduled,
        certificateId,
        batch,
        fingerprint: hashToken(
          [
            organizationId,
            eventId,
            id,
            kind,
            certificateId ?? "",
            kind === "CHANGED" ? event.updatedAt.toISOString() : "",
          ].join("|"),
        ),
      }));
      await tx.mailJob.createMany({ data, skipDuplicates: true });
    }
  }
}
export async function reschedule(
  tx: Tx,
  organizationId: string,
  eventId: string,
) {
  const ref = { organizationId, eventId };
  const event = await tx.event.findFirst({
    where: { organizationId, id: eventId },
  });
  if (!event) return;
  for (const kind of ["REMINDER", "THANKS"] as const) {
    const rule = await tx.mailRule.findFirst({ where: { ...ref, kind } });
    if (!rule) continue;
    const at = kind === "REMINDER" ? event.startsAt : event.endsAt;
    const where = { ...ref, kind, state: { in: ["PENDING", "PAUSED"] } };
    if (
      !event.senderEmailId ||
      !rule.enabled ||
      !at ||
      event.status === "CANCELLED"
    ) {
      await tx.mailJob.updateMany({ where, data: { state: "DISABLED" } });
      continue;
    }
    await tx.mailJob.updateMany({
      where: {
        ...ref,
        kind,
        OR: [
          { state: "DISABLED" },
          { state: "PENDING", senderId: event.senderEmailId },
        ],
      },
      data: {
        senderId: event.senderEmailId,
        scheduled: new Date(
          +at + (kind === "REMINDER" ? -1 : 1) * rule.minutes * 60000,
        ),
        state: "PENDING",
        templateId: rule.templateId,
        actorId: rule.actorId,
      },
    });
    await automatic(tx, organizationId, eventId, [kind]);
  }
}
