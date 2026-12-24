import { eventsApi } from "./eventData";

type Item = { id: string };
type History = {
  jobs: { kind: string; state: string; error: string | null }[];
};
export async function gmailCheck(
  base: string,
  account: { id: string; senderEmail: string },
  progress: (text: string) => void,
) {
  const root = base.slice(0, -"/mail".length);
  const post = <T = Item>(path: string, body: object) =>
    eventsApi<T>(root + path, "POST", body);
  const run = crypto.randomUUID().slice(0, 8);
  const name = "[PRUEBA GMAIL] Recepción " + run;
  const date = (hours: number) =>
    new Date(Date.now() + hours * 3600000).toISOString();
  progress("Creando " + name);
  const { event } = await post<{ event: Item }>("/events", {
    name,
    location: "Laboratorio local",
    mode: "IN_PERSON",
    capacity: 1,
    startsAt: date(24),
    endsAt: date(25),
  });
  const eventId = event.id;
  const admin = "/registrations/" + eventId;
  const mail = (args: object) => post("/mail", { eventId, ...args });
  async function accepted(...kinds: string[]) {
    for (let i = 0; i < 28; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const { jobs } = await eventsApi<History>(base + "/event/" + eventId);
      const items = kinds.map((k) => jobs.find((j) => j.kind === k));
      const stopped = items.find(
        (j) => j && !["SENDING", "PENDING", "ACCEPTED"].includes(j.state),
      );
      if (stopped)
        throw Error(stopped.error || "Revisa el historial del evento.");
      if (items.every((j) => j?.state === "ACCEPTED")) return;
    }
    throw Error(
      "Hay envíos pendientes. Consulta el historial antes de iniciar otra prueba.",
    );
  }
  await post("/events/" + eventId + "/publish", { confirm: true });
  await mail({ action: "sender", id: account.id });
  progress(name + " · Esperando aceptación de la prueba inicial.");
  await mail({
    action: "send",
    kind: "TEST",
    ids: [],
    templateId: null,
    batch: crypto.randomUUID(),
    scheduled: null,
    promotional: false,
  });
  await accepted("TEST");
  progress(name + " · Preparando inscripción y certificado de prueba.");
  const field = crypto.randomUUID();
  const form = await post("/forms", {
    eventId,
    draft: {
      title: "Inscripción de prueba",
      description: "",
      instructions: "",
      welcome: "",
      confirmation: "Listo",
      button: "Enviar",
      primary: "#3859dd",
      accent: "#3859dd",
      logo: "",
      header: "",
      fields: [
        {
          id: field,
          type: "text",
          label: "Ciudad",
          required: true,
          options: [],
        },
      ],
    },
  });
  await post("/forms/" + form.id + "/publish", { revision: 1, confirm: true });
  const text = (value: string, y: number, size: number) => ({
    type: "Texto",
    x: 5,
    y,
    w: 90,
    h: 12,
    text: value,
    font: "Helvetica",
    size,
    color: "#223344",
    bold: true,
    align: "center",
    src: "",
  });
  const template = await post("/certificates/template", {
    title: "Prueba Gmail " + run,
    revision: 0,
    design: {
      width: 297,
      height: 210,
      background: "",
      layers: [
        text("PRUEBA SIN VALIDEZ", 10, 22),
        text("{{nombre}}", 29, 32),
        text("{{evento}}", 46, 18),
        text("{{organizacion}}", 60, 16),
      ],
    },
  });
  const kind = "Participación";
  await post("/certificates/policy", {
    eventId,
    kind,
    threshold: 0,
    hours: 1,
    templateId: template.id,
    revision: 0,
  });
  for (const trigger of ["RECEIVED", "CONFIRMED", "QR", "CERTIFICATE"])
    await mail({
      action: "rule",
      kind: trigger,
      enabled: true,
      minutes: 0,
      templateId: null,
    });
  const settings = (accepting: boolean) =>
    eventsApi(root + admin + "/settings", "PUT", {
      registrationFormId: form.id,
      uniqueEmail: true,
      accepting,
      opensAt: null,
      closesAt: null,
    });
  await settings(true);
  let registrationId: string;
  try {
    const { version } = await eventsApi<{ version: Item }>(root + admin);
    const row = await post(admin, {
      name: "Participante Demo " + run,
      email: account.senderEmail,
      answers: { [field]: ["Bogotá"] },
      versionId: version.id,
      consent: true,
    });
    registrationId = row.id;
  } finally {
    await settings(false);
  }
  progress(name + " · Esperando aceptación de inscripción.");
  await accepted("RECEIVED");
  await post(admin + "/participants/" + registrationId + "/status", {
    status: "CONFIRMED",
  });
  progress(name + " · Comprobando confirmación y QR.");
  await accepted("CONFIRMED", "QR");
  await post("/certificates/issue", {
    eventId,
    kind,
    revision: 1,
    registrationId,
    preview: false,
  });
  progress(name + " · Comprobando el certificado PDF.");
  await accepted("CERTIFICATE");
  progress(
    name +
      " · Gmail aceptó cinco mensajes. Comprueba recepción y adjuntos en tu buzón.",
  );
}
