import { z } from "zod";

export const trialPrefix = "[PRUEBA GMAIL]";
export function gmailTrialPolicy(
  mode: string,
  enabled: string | undefined,
  address: string | undefined,
) {
  const parsed = z
    .string()
    .trim()
    .email()
    .max(191)
    .toLowerCase()
    .safeParse(address);
  const active = mode === "development" && enabled === "1";
  const matches = (email: string) =>
    parsed.success && email.toLowerCase() === parsed.data;
  return {
    active,
    ready: active && parsed.success,
    event: (name: string) => !active || name.startsWith(trialPrefix),
    recipient: (email: string) => !active || matches(email),
    permits: (provider: string, from: string, to: string) =>
      !active || (provider === "GOOGLE" && matches(from) && matches(to)),
  };
}
