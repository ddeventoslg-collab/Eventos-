import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useOrganizations } from "../organizations/state";
import { Card } from "../ui/Primitives";
import { eventsApi, displayDate, utc } from "./eventData";
import {
  labels,
  mailDesign,
  triggers,
  variables,
  defaultLayout,
  mergeMail,
  type Layout,
} from "../../../api/src/modules/mailDesign";
import { statusLabels } from "../../../api/src/modules/registrationData";
import "./mail.css";
import { gmailCheck } from "./gmailCheck";
type Account = {
  id: string;
  senderEmail: string;
  localOnly: boolean;
  provider: string;
  status: string;
};
type Template = { id: string; title: string; revision: number };
type EventOption = {
  id: string;
  name: string;
  startsAt: string;
  timezone: string;
  senderEmailId: string | null;
};
type Catalog = {
  accounts: Account[];
  templates: Template[];
  events: EventOption[];
  local: boolean;
  external: boolean;
  gmailReady: boolean;
  gmailTrial: boolean;
  hosts: string[];
};
type Person = {
  id: string;
  name: string;
  email: string;
  status: keyof typeof statusLabels;
  promoAt: string | null;
  certificates: { id: string; kind: string }[];
};
type Job = {
  id: string;
  kind: string;
  registrationId: string;
  batch: string;
  state: string;
  scheduled: string;
  updatedAt: string;
  attempts: number;
  error: string | null;
  promotional: boolean;
};
type Data = {
  rows: Person[];
  jobs: Job[];
  senderEmailId: string | null;
  mailRules: {
    kind: string;
    minutes: number;
    templateId: string | null;
    enabled: boolean;
  }[];
};
type Post = (body: object) => Promise<string | undefined>;
const routes = [
  ["", "Comunicaciones"],
  ["/cuentas", "Cuentas conectadas"],
  ["/plantillas", "Plantillas de correo"],
  ["/historial", "Historial de envíos"],
];
const states: Record<string, string> = {
  PENDING: "Pendiente",
  SENDING: "Procesando",
  LOCAL: "Buzón local",
  ACCEPTED: "Aceptado por proveedor",
  FAILED: "Fallido",
  PAUSED: "En pausa",
  CANCELLED: "Cancelado",
  UNKNOWN: "Resultado incierto",
  DISABLED: "Regla desactivada",
};
const kinds: Record<string, string> = {
  ...labels,
  MANUAL: "Mensaje",
  TEST: "Prueba",
  RESEND_QR: "Reenvío QR",
  RESEND_PDF: "Reenvío PDF",
};
export default function Mail({
  unsubscribe = false,
}: {
  unsubscribe?: boolean;
}) {
  const [note, tell] = useState("");
  if (unsubscribe)
    return (
      <main className="page form-page form-stack">
        <h1>Cancelar promociones</h1>
        <p>Se conservarán las comunicaciones necesarias para tu inscripción.</p>
        <button
          className="button button-primary"
          onClick={() =>
            eventsApi("/api/unsubscribe", "POST", {
              token: location.hash.slice(1),
            })
              .then(() => tell("Solicitud procesada."))
              .catch(() => tell("Inténtalo de nuevo."))
          }
        >
          Confirmar baja
        </button>
        <p role="status">{note}</p>
      </main>
    );
  return <MailPage />;
}
function MailPage() {
  const { active } = useOrganizations();
  const { pathname } = useLocation();
  const path = pathname.slice("/app/correos".length);
  return (
    <div className="page form-page form-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span />
            {active?.name}
          </div>
          <h1>{routes.find((r) => r[0] === path)?.[1] ?? "Comunicaciones"}</h1>
        </div>
      </div>
      <div className="form-tools">
        {routes.map(([url, label]) => (
          <Link
            className={"button " + (url === path ? "button-primary" : "")}
            key={url}
            to={"/app/correos" + url}
          >
            {label}
          </Link>
        ))}
      </div>
      {active && (
        <Workspace
          key={active.id}
          path={path}
          base={"/api/organizations/" + active.id + "/mail"}
        />
      )}
    </div>
  );
}
function Workspace({ path, base }: { path: string; base: string }) {
  const [catalog, list] = useState<Catalog>(),
    [event, choose] = useState(""),
    [data, show] = useState<Data>(),
    [busy, lock] = useState(false),
    [message, tell] = useState(""),
    [tick, refresh] = useState(0);
  const callback = useRef(false);
  const post: Post = async (body) => {
    lock(true);
    tell("");
    try {
      const r = await eventsApi<{ id?: string; queued?: number; url?: string }>(
        base,
        "POST",
        body,
      );
      if (r.url) {
        location.assign(r.url);
        return;
      }
      tell(r.queued ? "En cola · " + r.queued : "Cambios guardados");
      refresh((n) => n + 1);
      return r.id ?? "ok";
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  };
  useEffect(() => {
    let live = true;
    const params = new URLSearchParams(location.search);
    if (!callback.current && params.has("state")) {
      callback.current = true;
      history.replaceState(null, "", location.pathname);
      if (params.has("error") || !params.get("code")) {
        queueMicrotask(() =>
          tell(
            "Google no concedió el acceso. Vuelve a autorizar Gmail y selecciona el permiso de envío.",
          ),
        );
      } else if (
        params.getAll("iss").length !== 1 ||
        params.get("iss") !== "https://accounts.google.com" ||
        params.getAll("state").length !== 1 ||
        params.getAll("code").length !== 1
      ) {
        queueMicrotask(() =>
          tell(
            "El retorno de Google no identifica un emisor válido o incluye parámetros repetidos. Vuelve a autorizar Gmail.",
          ),
        );
      } else
        void eventsApi(base, "POST", {
          action: "callback",
          iss: params.get("iss"),
          state: params.get("state"),
          code: params.get("code"),
        })
          .then(() => {
            tell("Cuenta Gmail conectada.");
            refresh((n) => n + 1);
          })
          .catch((error: Error) =>
            tell("No se conectó Gmail. " + error.message),
          );
    }
    eventsApi<Catalog>(base)
      .then((c) => {
        if (live) list(c);
      })
      .catch((e) => {
        if (live) tell(e.message);
      });
    return () => {
      live = false;
    };
  }, [base, tick]);
  useEffect(() => {
    let live = true;
    async function load() {
      if (!event) return;
      try {
        const d = await eventsApi<Data>(base + "/event/" + event);
        if (live) show(d);
      } catch (e) {
        if (live) {
          show(undefined);
          tell((e as Error).message);
        }
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden && path === "/historial") void load();
    }, 6000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [event, base, tick, path]);
  const current = catalog?.events.find((e) => e.id === event);
  return (
    <>
      {message && (
        <p role="status" className="mail-note">
          {message}
        </p>
      )}
      {catalog && (
        <fieldset className="form-stack mail-panel" disabled={busy}>
          <p>
            {catalog.gmailTrial && (!catalog.external || !catalog.gmailReady)
              ? "Prueba de Gmail bloqueada. Revisa el cliente OAuth independiente y la dirección autorizada en la API."
              : catalog.gmailTrial
                ? "Prueba real de Gmail · Solo tu dirección autorizada y eventos cuyo nombre empiece por [PRUEBA GMAIL]. Usa datos ficticios."
                : catalog.local
                  ? "Modo local · Los mensajes se guardan en el buzón privado sin salir del equipo."
                  : catalog.external
                    ? "Modo externo · Envíos reales habilitados."
                    : "Envíos externos desactivados."}
          </p>
          <label>
            Evento de comunicación
            <select
              value={event}
              onChange={(e) => {
                choose(e.target.value);
                show(undefined);
                tell("");
              }}
            >
              <option value="">Selecciona un evento</option>
              {catalog.events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {displayDate(e.startsAt, e.timezone)}
                </option>
              ))}
            </select>
          </label>
          {path === "/cuentas" && <Accounts {...{ catalog, post }} />}
          {path === "/cuentas" &&
            catalog.gmailTrial &&
            catalog.external &&
            catalog.accounts
              .filter(
                (a) =>
                  a.provider === "GOOGLE" &&
                  !a.localOnly &&
                  a.status === "CONNECTED",
              )
              .map((a) => (
                <Card key={a.id} className="form-block">
                  <h2>Verificación de Gmail</h2>
                  <p>
                    Se creará un evento de prueba con un participante ficticio y
                    un certificado sin validez. Mantén esta pantalla abierta
                    durante la prueba. Revisa antes el historial para evitar
                    repetirla.
                  </p>
                  <button
                    className="button button-primary"
                    onClick={async () => {
                      if (
                        !confirm(
                          "¿Autorizas registrar tu correo como participante de prueba y enviar a tu misma cuenta cinco mensajes de prueba, incluidos el QR y el certificado?",
                        )
                      )
                        return;
                      lock(true);
                      try {
                        await gmailCheck(base, a, tell);
                      } catch (e) {
                        tell(
                          "Prueba detenida. " +
                            (e as Error).message +
                            " Revisa el historial antes de repetir.",
                        );
                      } finally {
                        lock(false);
                        refresh((n) => n + 1);
                      }
                    }}
                  >
                    Probar cinco mensajes en mi Gmail
                  </button>
                </Card>
              ))}
          {path === "/plantillas" && (
            <Templates {...{ catalog, post, base, event }} />
          )}
          {current && data && (
            <div className="form-stack" key={event}>
              {path !== "/historial" && path !== "/plantillas" && (
                <Sender
                  key={data.senderEmailId}
                  {...{ catalog, post, event, data }}
                />
              )}
              {path === "" && (
                <>
                  <Send {...{ catalog, post, event: current, data }} />
                  <Rules {...{ catalog, post, event, data }} />
                </>
              )}
              {path === "/historial" && (
                <History {...{ data, post, base, event: current }} />
              )}
            </div>
          )}
          {!current && path !== "/plantillas" && path !== "/cuentas" && (
            <p>Elige un evento para continuar.</p>
          )}
        </fieldset>
      )}
    </>
  );
}
function Accounts({ catalog, post }: { catalog: Catalog; post: Post }) {
  return (
    <Card className="form-block">
      <h2>Remitentes personales</h2>
      {catalog.accounts.map((a) => (
        <div className="form-tools" key={a.id}>
          <strong>{a.senderEmail}</strong>
          <span>
            {a.localOnly ? "Local" : a.provider} ·{" "}
            {a.status === "CONNECTED"
              ? "Conectada"
              : a.status === "DISCONNECTED"
                ? "Desconectada"
                : "Requiere autorización"}
          </span>
          {a.status !== "DISCONNECTED" && (
            <button
              className="text-link"
              onClick={() =>
                confirm("¿Desconectar y pausar los envíos pendientes?") &&
                void post({ action: "disconnect", id: a.id })
              }
            >
              Desconectar
            </button>
          )}
        </div>
      ))}
      <div className="form-tools">
        {catalog.local && (
          <button
            className="button button-primary"
            onClick={() => void post({ action: "local" })}
          >
            Conectar buzón local
          </button>
        )}
        <button
          className="button"
          disabled={!catalog.gmailReady}
          onClick={() => void post({ action: "gmail" })}
        >
          Autorizar Gmail
        </button>
      </div>
      <p>
        {catalog.gmailReady
          ? "Gmail requiere consentimiento independiente para enviar."
          : "Para Gmail configura el cliente de envío en la API."}{" "}
        Usa una dirección verificada para conectar proveedores externos.
      </p>
      <details>
        <summary>Conectar mediante SMTP</summary>
        {catalog.hosts.length ? (
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form);
              const config = {
                email: f.get("email"),
                host: f.get("host"),
                port: Number(f.get("port")),
                password: f.get("password"),
              };
              form.reset();
              void post({ action: "smtp", config });
            }}
          >
            <label>
              Tu correo verificado
              <input required type="email" name="email" />
            </label>
            <label>
              Servidor permitido
              <select name="host">
                {catalog.hosts.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </label>
            <label>
              Puerto TLS
              <select name="port">
                <option>465</option>
                <option>587</option>
              </select>
            </label>
            <label>
              Contraseña de aplicación
              <input
                name="password"
                required
                type="password"
                autoComplete="new-password"
              />
            </label>
            <button className="button">Validar y conectar</button>
          </form>
        ) : (
          <p>Configura la lista de servidores SMTP permitidos en la API.</p>
        )}
      </details>
    </Card>
  );
}
function Sender({
  catalog,
  data,
  event,
  post,
}: {
  catalog: Catalog;
  data: Data;
  event: string;
  post: Post;
}) {
  const accounts = catalog.accounts.filter(
    (a) => a.status === "CONNECTED" && a.localOnly === catalog.local,
  );
  const [id, pick] = useState(
    accounts.find((a) => a.id === data.senderEmailId)?.id ?? "",
  );
  return (
    <Card className="form-block">
      <div className="form-tools">
        <label>
          Remitente del evento
          <select value={id} onChange={(e) => pick(e.target.value)}>
            <option value="">Elige tu cuenta</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.senderEmail}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button button-primary"
          disabled={!id}
          onClick={() => {
            if (
              !data.senderEmailId ||
              id === data.senderEmailId ||
              confirm(
                "Cambiar de cuenta desactiva las automatizaciones y pausa los pendientes del remitente anterior. ¿Continuar?",
              )
            )
              void post({ action: "sender", eventId: event, id });
          }}
        >
          Guardar remitente
        </button>
        {id && id === data.senderEmailId && (
          <button
            className="button"
            onClick={() => void post(testBody(event, null))}
          >
            Enviar prueba a mi cuenta
          </button>
        )}
      </div>
      {!accounts.length && (
        <Link to="/app/correos/cuentas">
          Conecta primero una cuenta remitente
        </Link>
      )}
    </Card>
  );
}
const testBody = (eventId: string, templateId: string | null) => ({
  action: "send",
  eventId,
  templateId,
  batch: crypto.randomUUID(),
  ids: [],
  scheduled: null,
  promotional: false,
  kind: "TEST",
});
function Templates({
  catalog,
  base,
  event,
  post,
}: {
  catalog: Catalog;
  event: string;
  base: string;
  post: Post;
}) {
  const [t, set] = useState({
      id: "",
      revision: 0,
      title: "Nueva comunicación",
      design: defaultLayout("CONFIRMED"),
    }),
    [error, fail] = useState("");
  const d = t.design;
  const patch = (p: Partial<Layout>) =>
    set((t) => ({ ...t, design: { ...t.design, ...p } }));
  async function open(id: string) {
    try {
      if (!id)
        set({
          id: "",
          revision: 0,
          title: "Nueva comunicación",
          design: defaultLayout("CONFIRMED"),
        });
      else set(await eventsApi<typeof t>(base + "/template/" + id));
    } catch {
      fail("No se pudo abrir la plantilla.");
    }
  }
  async function save(copy: boolean) {
    fail("");
    if (!mailDesign.safeParse(d).success || !t.title.trim()) {
      fail("Revisa el asunto, contenido, archivos y enlace HTTPS.");
      return;
    }
    const id = await post({
      action: "template",
      id: copy ? undefined : t.id || undefined,
      revision: t.revision,
      title: copy ? t.title.slice(0, 90) + " · copia" : t.title,
      design: d,
    });
    if (id) await open(id);
  }
  const sample = (s: string) =>
    mergeMail(s, {
      nombre: "Participante",
      evento:
        catalog.events.find((e) => e.id === event)?.name ?? "Nombre del evento",
      organizacion: "Organización",
      fecha: "Fecha de inicio",
      fin: "Fecha de cierre",
      ubicacion: "Lugar del evento",
      qr: "QR individual",
      certificado: "Código de certificado",
      enlace: "Enlace de inscripción",
      verificacion: "Consulta de autenticidad",
    });
  return (
    <>
      <label>
        Plantilla guardada
        <select value={t.id} onChange={(e) => void open(e.target.value)}>
          <option value="">Crear plantilla</option>
          <Options catalog={catalog} />
        </select>
      </label>
      <div className="form-columns">
        <Card className="form-block">
          <label>
            Título interno
            <input
              maxLength={100}
              value={t.title}
              onChange={(e) => set({ ...t, title: e.target.value })}
            />
          </label>
          <label>
            Asunto
            <input
              maxLength={160}
              value={d.subject}
              onChange={(e) => patch({ subject: e.target.value })}
            />
          </label>
          <label>
            Contenido del correo
            <textarea
              rows={7}
              maxLength={6000}
              value={d.body}
              onChange={(e) => patch({ body: e.target.value })}
            />
          </label>
          <label>
            Insertar variable
            <select
              value=""
              onChange={(e) =>
                patch({ body: d.body + "{{" + e.target.value + "}}" })
              }
            >
              <option value="" disabled>
                Agregar al contenido
              </option>
              {variables.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <p>
            QR y certificado se completan solo en su envío correspondiente.
            Puedes escribir variables también en el asunto.
          </p>
          <label>
            Botón
            <input
              value={d.button}
              onChange={(e) => patch({ button: e.target.value })}
            />
          </label>
          <label>
            Enlace HTTPS
            <input
              placeholder="https://… o {{enlace}}"
              value={d.url}
              onChange={(e) => patch({ url: e.target.value })}
            />
          </label>
          <div className="form-tools">
            <label>
              Color
              <input
                type="color"
                value={d.color}
                onChange={(e) => patch({ color: e.target.value })}
              />
            </label>
            <label>
              Fondo
              <input
                type="color"
                value={d.background}
                onChange={(e) => patch({ background: e.target.value })}
              />
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              checked={d.bold}
              onChange={(e) => patch({ bold: e.target.checked })}
            />{" "}
            Negrita
          </label>
          <label>
            <input
              type="checkbox"
              checked={d.center}
              onChange={(e) => patch({ center: e.target.checked })}
            />{" "}
            Centrar
          </label>
          {(["logo", "image", "attachment"] as const).map((k) => (
            <div key={k}>
              <label>
                {
                  {
                    logo: "Logotipo",
                    image: "Imagen",
                    attachment: "Adjunto PDF o PNG",
                  }[k]
                }
                <input
                  type="file"
                  accept={
                    k === "attachment"
                      ? "application/pdf,image/png"
                      : "image/png,image/jpeg,image/webp"
                  }
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > (k === "attachment" ? 2000000 : 1000000)) {
                      fail("Reduce la imagen a 1 MB o el adjunto a 2 MB.");
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => patch({ [k]: String(reader.result) });
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
              {d[k] && (
                <button
                  className="text-link"
                  onClick={() => patch({ [k]: "" })}
                >
                  Quitar archivo
                </button>
              )}
            </div>
          ))}
          <div className="form-tools">
            <button
              className="button button-primary"
              onClick={() => void save(false)}
            >
              Guardar plantilla
            </button>
            <button className="button" onClick={() => void save(true)}>
              Duplicar
            </button>
          </div>
          {t.id && event && (
            <button
              className="button"
              onClick={() => void post(testBody(event, t.id))}
            >
              Probar versión guardada
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </Card>
        <Card className="form-block">
          <h2>Vista previa</h2>
          <div
            className="mail-preview"
            style={{
              background: d.background,
              textAlign: d.center ? "center" : "left",
            }}
          >
            {d.logo && <img alt="Logo" width="110" src={d.logo} />}
            <h2 style={{ color: d.color }}>{sample(d.subject)}</h2>
            {d.image && <img src={d.image} alt="Imagen" />}
            <p style={{ fontWeight: d.bold ? 700 : 400 }}>{sample(d.body)}</p>
            {d.button && (
              <span
                className="button"
                style={{ background: d.color, color: "white" }}
              >
                {sample(d.button)}
              </span>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
function Options({ catalog }: { catalog: Catalog }) {
  return (
    <>
      {catalog.templates.map((t) => (
        <option key={t.id} value={t.id}>
          {t.title} · v{t.revision}
        </option>
      ))}
    </>
  );
}
function Rules({
  catalog,
  data,
  event,
  post,
}: {
  catalog: Catalog;
  data: Data;
  event: string;
  post: Post;
}) {
  return (
    <Card className="form-block">
      <h2>Automatizaciones</h2>
      <p>
        Se aplican al guardar cada regla. Recordatorios y agradecimientos
        incluyen confirmados anteriores.
      </p>
      {triggers.map((kind) => {
        const rule = data.mailRules.find((r) => r.kind === kind);
        return (
          <form
            key={kind + JSON.stringify(rule)}
            className="form-tools mail-row"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void post({
                action: "rule",
                eventId: event,
                kind,
                enabled: f.has("active"),
                minutes: Number(f.get("minutes") ?? 0),
                templateId: f.get("template") || null,
              });
            }}
          >
            <label>
              <input
                type="checkbox"
                name="active"
                defaultChecked={rule?.enabled}
              />{" "}
              {labels[kind]}
            </label>
            <label>
              Plantilla
              <select name="template" defaultValue={rule?.templateId ?? ""}>
                <option value="">Mensaje estándar</option>
                <Options catalog={catalog} />
              </select>
            </label>
            {["REMINDER", "THANKS"].includes(kind) && (
              <label>
                Minutos {kind === "REMINDER" ? "antes" : "después"}
                <input
                  name="minutes"
                  type="number"
                  required
                  min={0}
                  max={43200}
                  defaultValue={rule?.minutes ?? (kind === "REMINDER" ? 60 : 0)}
                />
              </label>
            )}
            <button className="button" aria-label={"Guardar " + labels[kind]}>
              Guardar
            </button>
          </form>
        );
      })}
    </Card>
  );
}
function Send({
  catalog,
  data,
  event,
  post,
}: {
  catalog: Catalog;
  data: Data;
  event: EventOption;
  post: Post;
}) {
  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [ids, select] = useState<string[]>([]),
    [kind, mode] = useState("MANUAL"),
    [promo, consent] = useState(false),
    [template, pick] = useState(""),
    [at, schedule] = useState(""),
    [error, fail] = useState("");
  const rows = data.rows.filter(
    (r) =>
      (r.name + " " + r.email).toLowerCase().includes(q.toLowerCase()) &&
      (!status || status === r.status) &&
      (!promo || r.promoAt) &&
      ["PENDING", "CONFIRMED"].includes(r.status) &&
      (kind === "MANUAL" || r.status === "CONFIRMED"),
  );
  const chosen = rows.filter((r) => ids.includes(r.id));
  async function send(certificateId?: string, person?: Person) {
    const recipients = person ? [person] : chosen;
    if (!confirm("¿Programar " + recipients.length + " mensajes individuales?"))
      return;
    try {
      fail("");
      const result = await post({
        action: "send",
        eventId: event.id,
        kind,
        templateId: template || null,
        ids: recipients.map((r) => r.id),
        certificateId,
        batch: crypto.randomUUID(),
        promotional: promo,
        scheduled: at ? utc(at, event.timezone) : null,
      });
      if (result) select([]);
    } catch {
      fail("Revisa la fecha y la zona horaria.");
    }
  }
  return (
    <Card className="form-block">
      <h2>Envíos individuales y masivos</h2>
      <div className="form-tools">
        <label>
          Tipo de comunicación
          <select
            value={kind}
            onChange={(e) => {
              mode(e.target.value);
              consent(false);
              select([]);
            }}
          >
            <option value="MANUAL">Mensaje personalizado</option>
            <option value="RESEND_QR">Reenviar QR</option>
            <option value="RESEND_PDF">Reenviar certificado</option>
          </select>
        </label>
        <label>
          Plantilla de envío
          <select value={template} onChange={(e) => pick(e.target.value)}>
            <option value="">
              {kind === "MANUAL"
                ? "Selecciona una plantilla"
                : "Mensaje estándar"}
            </option>
            <Options catalog={catalog} />
          </select>
        </label>
        <label>
          Programar · {event.timezone}
          <input
            type="datetime-local"
            value={at}
            onChange={(e) => schedule(e.target.value)}
          />
        </label>
      </div>
      {kind === "MANUAL" && (
        <label>
          Finalidad
          <select
            value={String(promo)}
            onChange={(e) => {
              consent(e.target.value === "true");
              select([]);
            }}
          >
            <option value="false">Transaccional · gestión del evento</option>
            <option value="true">Promocional · solo con autorización</option>
          </select>
        </label>
      )}
      <div className="form-tools">
        <label>
          Buscar destinatario
          <input value={q} onChange={(e) => search(e.target.value)} />
        </label>
        <label>
          Inscripción
          <select value={status} onChange={(e) => filter(e.target.value)}>
            <option value="">Todas las activas</option>
            <option value="CONFIRMED">Confirmada</option>
            <option value="PENDING">Pendiente</option>
          </select>
        </label>
        {kind !== "RESEND_PDF" && (
          <button
            className="button"
            onClick={() => select(rows.map((r) => r.id))}
          >
            Seleccionar visibles
          </button>
        )}
      </div>
      <div className="mail-list">
        {rows.map((r) => (
          <div key={r.id} className="form-tools mail-row">
            <label>
              {kind !== "RESEND_PDF" && (
                <input
                  type="checkbox"
                  checked={ids.includes(r.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...ids, r.id]
                        : ids.filter((id) => id !== r.id),
                    )
                  }
                />
              )}{" "}
              {r.name} · {r.email} · {statusLabels[r.status]}
            </label>
            {kind === "RESEND_PDF" &&
              r.certificates.map((c) => (
                <button
                  className="button"
                  key={c.id}
                  onClick={() => void send(c.id, r)}
                >
                  Reenviar {c.kind}
                </button>
              ))}
          </div>
        ))}
      </div>
      {kind !== "RESEND_PDF" && (
        <button
          className="button button-primary"
          disabled={
            !chosen.length ||
            chosen.length > 500 ||
            (!template && kind === "MANUAL")
          }
          onClick={() => void send()}
        >
          Poner en cola ({chosen.length})
        </button>
      )}
      <p>
        Hasta 500 destinatarios por lote. Si dejas la fecha vacía, el proceso
        comienza al quedar disponible el remitente.
      </p>
      {error && <p role="alert">{error}</p>}
    </Card>
  );
}
function History({
  data,
  event,
  post,
  base,
}: {
  data: Data;
  event: EventOption;
  post: Post;
  base: string;
}) {
  const [q, search] = useState(""),
    [state, filter] = useState("");
  const people = new Map(
    data.rows.map((r) => [r.id, r.name + " · " + r.email]),
  );
  const recipient = (j: Job) =>
    people.get(j.registrationId) ?? "Cuenta remitente";
  const jobs = data.jobs.filter(
    (j) =>
      (recipient(j) + " " + j.batch + " " + kinds[j.kind])
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (!state || state === j.state),
  );
  const count = (s: string[]) => jobs.filter((j) => s.includes(j.state)).length;
  return (
    <Card className="form-block">
      <h2>Actividad · {jobs.length} mensajes</h2>
      <p>
        Actualización cada 6 segundos. La aceptación del proveedor no garantiza
        la entrega.
      </p>
      <div className="form-tools">
        <label>
          Buscar por nombre, correo o lote
          <input value={q} onChange={(e) => search(e.target.value)} />
        </label>
        <label>
          Estado
          <select value={state} onChange={(e) => filter(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(states).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        Procesados {count(["ACCEPTED", "FAILED", "UNKNOWN", "LOCAL"])} ·
        Pendientes {count(["PENDING", "SENDING", "PAUSED"])} · Aceptados{" "}
        {count(["ACCEPTED"])} · Fallidos {count(["FAILED"])} · Locales{" "}
        {count(["LOCAL"])}
      </p>
      {jobs.map((j) => (
        <article className="mail-row" key={j.id}>
          <div className="form-tools">
            <strong>
              {kinds[j.kind]} · {states[j.state]}
            </strong>
            <button className="text-link" onClick={() => search(j.batch)}>
              Lote {j.batch.slice(0, 8)}
            </button>
            {j.state === "LOCAL" && (
              <a className="text-link" href={base + "/local/" + j.id} download>
                Descargar mensaje .eml
              </a>
            )}
            {["PENDING", "PAUSED", "FAILED", "DISABLED"].includes(j.state) && (
              <button
                className="text-link"
                onClick={() => void post({ action: "cancel", id: j.id })}
              >
                Cancelar envío
              </button>
            )}
            {["FAILED", "PAUSED"].includes(j.state) && (
              <button
                className="text-link"
                onClick={() => void post({ action: "retry", id: j.id })}
              >
                Reintentar
              </button>
            )}
          </div>
          <p>
            {recipient(j)} · {j.promotional ? "Promocional" : "Transaccional"} ·{" "}
            {displayDate(j.scheduled, event.timezone)} · Intentos {j.attempts}
          </p>
          {j.error && <p>{j.error}</p>}
        </article>
      ))}
    </Card>
  );
}
