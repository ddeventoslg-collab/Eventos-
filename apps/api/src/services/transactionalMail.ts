import nodemailer from "nodemailer";
import type { PrismaClient } from "@prisma/client";
import { env } from "../config/env.js";
import { hashToken } from "../security/tokens.js";

export type MailKind =
  | "verification"
  | "password_reset"
  | "password_changed"
  | "email_changed"
  | "invitation";
type LocalMessage = {
  id: string;
  to: string;
  subject: string;
  text: string;
  link?: string;
  createdAt: string;
};
const subjects: Record<MailKind, string> = {
  verification: "Verifica tu correo en EventFlow QR",
  password_reset: "Recupera tu acceso a EventFlow QR",
  password_changed: "Tu contraseña de EventFlow QR cambió",
  email_changed: "Tu correo de EventFlow QR cambió",
  invitation: "Invitación a EventFlow QR",
};

export function createTransactionalMail(prisma: PrismaClient) {
  const mailbox: LocalMessage[] = [];
  const localEnabled =
    env.NODE_ENV === "development" &&
    env.MAIL_TRANSPORT === "local" &&
    env.LOCAL_MAILBOX_ENABLED === "1";
  async function send(kind: MailKind, to: string, link?: string) {
    const subject = subjects[kind];
    const text = link
      ? `${subject}.\n\nAbre este enlace: ${link}\n\nSi no solicitaste esta acción, ignora este mensaje.`
      : `${subject}. Si no reconoces este cambio, contacta al administrador.`;
    const html = link
      ? `<p>${subject}.</p><p><a href="${link}">Continuar en EventFlow QR</a></p><p>Si no solicitaste esta acción, ignora este mensaje.</p>`
      : `<p>${subject}.</p><p>Si no reconoces este cambio, contacta al administrador.</p>`;
    const recipientHash = hashToken(`mail-recipient:${to}`);
    const item = await prisma.transactionalMail.create({
      data: {
        kind,
        recipientHash,
        status: "PENDING",
      },
    });
    const limitKey = hashToken(`mail-delivery:${recipientHash}`);
    const now = new Date();
    await prisma.authThrottle.updateMany({
      where: {
        keyHash: limitKey,
        windowStart: { lt: new Date(now.getTime() - 60 * 60_000) },
      },
      data: { failures: 0, windowStart: now, lockedUntil: null },
    });
    const counter = await prisma.authThrottle.upsert({
      where: { keyHash: limitKey },
      create: { keyHash: limitKey, failures: 1, windowStart: now },
      update: { failures: { increment: 1 } },
    });
    if (counter.failures > 10) {
      await prisma.transactionalMail.update({
        where: { id: item.id },
        data: { status: "RATE_LIMITED", attempts: 0 },
      });
      return false;
    }
    let sent = false;
    let attempts = 0;
    for (let attempt = 1; attempt <= 2; attempt++) {
      attempts = attempt;
      try {
        if (
          localEnabled ||
          (env.NODE_ENV === "test" && env.MAIL_TRANSPORT === "local")
        ) {
          const transport = nodemailer.createTransport({
            streamTransport: true,
            buffer: true,
            newline: "unix",
          });
          await transport.sendMail({
            from: "EventFlow QR <local@example.test>",
            to,
            subject,
            text,
            html,
          });
          mailbox.push({
            id: item.id,
            to,
            subject,
            text,
            link,
            createdAt: new Date().toISOString(),
          });
          if (mailbox.length > 100) mailbox.shift();
        } else if (
          env.NODE_ENV === "production" &&
          env.MAIL_TRANSPORT === "smtp" &&
          env.MAIL_REAL_SEND_ENABLED === "1" &&
          env.MAIL_FROM &&
          env.SMTP_HOST &&
          env.SMTP_USER &&
          env.SMTP_PASSWORD
        ) {
          const transport = nodemailer.createTransport({
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_PORT === 465,
            requireTLS: true,
            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 20000,
            auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
            tls: { rejectUnauthorized: true },
          });
          await transport.sendMail({
            from: env.MAIL_FROM,
            to,
            subject,
            text,
            html,
          });
        } else {
          break;
        }
        sent = true;
        break;
      } catch {
        // Los errores SMTP pueden contener datos sensibles y no se registran.
      }
    }
    await prisma.transactionalMail.update({
      where: { id: item.id },
      data: {
        status: sent
          ? localEnabled || env.NODE_ENV === "test"
            ? "LOCAL"
            : "SENT"
          : "FAILED",
        attempts,
      },
    });
    if (!sent) {
      console.warn(
        JSON.stringify({
          category: "transactional_mail_delivery_failed",
          kind,
          attempts,
        }),
      );
    }
    return sent;
  }
  return {
    send,
    localEnabled,
    localMessages: () =>
      mailbox.filter(
        (item) => Date.now() - Date.parse(item.createdAt) < 30 * 60_000,
      ),
  };
}
export type TransactionalMailer = ReturnType<typeof createTransactionalMail>;
