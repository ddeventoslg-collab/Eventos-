export const modes = {
  IN_PERSON: "Presencial",
  ONLINE: "Virtual",
  HYBRID: "Híbrido",
};
export const statuses = {
  DRAFT: "Borrador",
  PUBLISHED: "Publicado",
  COMPLETED: "Finalizado",
  CANCELLED: "Cancelado",
};
export type Entry = {
  id: string;
  name: string;
  description: string | null;
  location: string | null;
  capacity: number | null;
  mode: keyof typeof modes;
  status: keyof typeof statuses;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
};
export type Result = {
  event?: Entry;
  items: Entry[];
  total: number;
  rights: { create: boolean; update: boolean; cancel: boolean };
};
export async function eventsApi<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "No se pudo acceder al evento.");
  return data;
}
export function displayDate(value: string | null, timeZone: string) {
  return value
    ? new Intl.DateTimeFormat("es-CO", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }).format(new Date(value))
    : "Sin fecha";
}
export function localTime(value: string | null | undefined, timeZone: string) {
  if (!value) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(value))
      .map((p) => [p.type, p.value]),
  );
  return (
    parts.year +
    "-" +
    parts.month +
    "-" +
    parts.day +
    "T" +
    parts.hour +
    ":" +
    parts.minute
  );
}
// Se comprueba la hora civil de vuelta para rechazar saltos de horario de verano.
export function utc(value: string, timeZone: string) {
  const desired = Date.parse(value + "Z");
  let current = desired;
  for (let i = 0; i < 3; i++) {
    const iso = new Date(current).toISOString();
    const actual = localTime(iso, timeZone);
    if (actual === value) return iso;
    current += desired - Date.parse(actual + "Z");
  }
  throw Error("Esa hora no existe en la zona seleccionada.");
}
export function readEvent(form: HTMLFormElement, timezone: string) {
  const data = new FormData(form);
  const read = (key: string) => String(data.get(key) ?? "").trim();
  const startsAt = utc(read("startsAt"), timezone),
    endsAt = utc(read("endsAt"), timezone);
  if (endsAt <= startsAt) throw Error("El fin debe ser posterior al inicio.");
  if (read("name").length < 2 || read("location").length < 2)
    throw Error("Completa el nombre y la ubicación.");
  return {
    name: read("name"),
    description: read("description"),
    location: read("location"),
    mode: read("mode"),
    capacity: read("capacity") ? Number(read("capacity")) : null,
    startsAt,
    endsAt,
    timezone,
  };
}
