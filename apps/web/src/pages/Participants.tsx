import { useEffect, useState } from "react";
import { ParticipantPass, BulkPasses } from "./PassCodes";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useOrganizations } from "../organizations/state";
import {
  settings,
  manualConsent,
  statusLabels,
} from "../../../api/src/modules/registrationData";
import { decorative } from "../../../api/src/modules/formSchema";
import { Badge, Card } from "../ui/Primitives";
import { eventsApi, displayDate, localTime, utc } from "./eventData";
import { FormPreview } from "./FormPreview";
import {
  downloadCsv,
  type Option,
  type Row,
  type PanelData,
} from "./registrationModel";
import "./registrations.css";

export function Participants() {
  const { active } = useOrganizations();
  const config = useLocation().pathname === "/app/inscripciones";
  return (
    <div className="page form-page form-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span />
            {active?.name}
          </div>
          <h1>{config ? "Inscripciones" : "Participantes"}</h1>
        </div>
      </div>
      {active && (
        <Selector
          key={active.id + String(config)}
          config={config}
          path={"/api/organizations/" + active.id + "/registrations"}
        />
      )}
    </div>
  );
}
function Selector({ config, path }: { config: boolean; path: string }) {
  const [events, setEvents] = useState<Option[]>();
  const [params, setParams] = useSearchParams();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    eventsApi<{ events: Option[] }>(path)
      .then((r) => {
        if (live) setEvents(r.events);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [path]);
  const event = events?.find((e) => e.id === params.get("evento"));
  if (failed)
    return (
      <p role="alert">
        No se pudo acceder a las inscripciones. Revisa tus permisos.
      </p>
    );
  return (
    <>
      <div className="form-tools">
        <label>
          Evento
          <select
            value={event?.id || ""}
            onChange={(e) => setParams({ evento: e.target.value })}
          >
            <option value="">Selecciona un evento</option>
            {events?.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {displayDate(e.startsAt, e.timezone)}
              </option>
            ))}
          </select>
        </label>
        {event && (
          <Link
            className="text-link"
            to={
              (config ? "/app/participantes" : "/app/inscripciones") +
              "?evento=" +
              event.id
            }
          >
            {config ? "Ver participantes" : "Configurar inscripciones"}
          </Link>
        )}
      </div>
      {event && (
        <Board
          key={event.id}
          event={event}
          path={path + "/" + event.id}
          config={config}
        />
      )}
    </>
  );
}
type Shared = {
  event: Option;
  path: string;
  data: PanelData;
  refresh: () => void;
};
function Board({
  event,
  path,
  config,
}: {
  event: Option;
  path: string;
  config: boolean;
}) {
  const [data, setData] = useState<PanelData>();
  const [refreshId, refresh] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    eventsApi<PanelData>(path)
      .then((result) => {
        if (live) setData(result);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [path, refreshId]);
  if (failed)
    return (
      <p role="alert">No se pudo consultar este evento. Recarga la página.</p>
    );
  if (!data) return <p>Cargando…</p>;
  const { capacity, used } = data;
  const props = { event, path, data, refresh: () => refresh((n) => n + 1) };
  return (
    <>
      <Card className="form-block">
        <div className="form-tools">
          <Badge tone={data.open ? "success" : "neutral"}>
            {data.open ? "Inscripciones abiertas" : "Inscripciones cerradas"}
          </Badge>
          <div>
            Inscritos activos <strong>{used}</strong>
          </div>
          <div>
            Disponibles{" "}
            <strong>
              {capacity === null ? "Sin límite" : capacity - used}
            </strong>
          </div>
          <div>
            Ocupación{" "}
            <strong>
              {capacity === null
                ? "Sin aforo"
                : ((used * 100) / capacity).toFixed(1) + " %"}
            </strong>
          </div>
        </div>
        <small>
          Pendientes y confirmadas reservan cupo.{" "}
          {data.rights.read && "Registros totales · " + data.rows.length}
        </small>
      </Card>
      {config ? (
        data.rights.configure ? (
          <Configuration {...props} />
        ) : (
          <p>Sin permiso para configurar inscripciones.</p>
        )
      ) : data.rights.read ? (
        <Directory {...props} />
      ) : (
        <p>Sin permiso para consultar participantes.</p>
      )}
    </>
  );
}
function Configuration({ data, event, path, refresh }: Shared) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const s = data.settings;
  const link = window.location.origin + "/inscripcion/" + data.publicSlug;
  async function save(values: FormData) {
    const date = (key: string) =>
      values.get(key) ? utc(String(values.get(key)), event.timezone) : null;
    try {
      const result = settings.safeParse({
        opensAt: date("open"),
        closesAt: date("close"),
        accepting: values.has("enabled"),
        uniqueEmail: values.has("unique"),
        registrationFormId: values.get("form") || null,
      });
      if (!result.success) {
        setNote(result.error.issues[0]!.message);
        return;
      }
      setBusy(true);
      await eventsApi(path + "/settings", "PUT", result.data);
      refresh();
      setNote("Configuración guardada.");
    } catch {
      setNote(
        "Revisa el estado del evento, el formulario publicado y las fechas.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="form-block">
      <h2>Portal de inscripción</h2>
      {event.status !== "PUBLISHED" && (
        <p>Publica el evento para habilitar las inscripciones.</p>
      )}
      <Link className="text-link" to={"/app/formularios?evento=" + event.id}>
        Gestionar formularios
      </Link>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save(new FormData(e.currentTarget));
        }}
      >
        <label>
          Formulario publicado
          <select name="form" defaultValue={s.registrationFormId || ""}>
            <option value="">Elige un formulario</option>
            {data.forms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.title} · v{f.published}
              </option>
            ))}
          </select>
        </label>
        <p>
          Se usará la última versión publicada. El título, la descripción del
          evento y el contenido del formulario serán visibles para quien tenga
          el enlace. Evita incluir datos privados.
        </p>
        <div className="form-tools">
          <label>
            Apertura
            <input
              type="datetime-local"
              name="open"
              defaultValue={localTime(s.opensAt, event.timezone)}
            />
          </label>
          <label>
            Cierre
            <input
              type="datetime-local"
              name="close"
              defaultValue={localTime(s.closesAt, event.timezone)}
            />
          </label>
        </div>
        <small>
          {event.timezone} · Deja las fechas vacías para abrir de inmediato y
          cerrar al terminar el evento.
        </small>
        <label>
          <input type="checkbox" name="unique" defaultChecked={s.uniqueEmail} />
          Una inscripción activa por correo
        </label>
        <label>
          <input type="checkbox" name="enabled" defaultChecked={s.accepting} />
          Habilitar inscripciones
        </label>
        <button className="button button-primary" disabled={busy}>
          Guardar configuración
        </button>
      </form>
      {note && <p role="status">{note}</p>}
      {s.accepting && (
        <>
          <label>
            Enlace de inscripción
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
          </label>
          <div className="form-tools">
            <button
              className="text-link"
              onClick={() =>
                navigator.clipboard
                  .writeText(link)
                  .then(() => setNote("Enlace copiado."))
                  .catch(() =>
                    setNote("Selecciona el enlace y cópialo manualmente."),
                  )
              }
            >
              Copiar enlace
            </button>
            <a
              className="text-link"
              href={link}
              target="_blank"
              rel="noreferrer"
            >
              Abrir portal
            </a>
          </div>
        </>
      )}
    </Card>
  );
}
function Directory({ data, path, event, refresh }: Shared) {
  const [query, search] = useState(""),
    [filter, setFilter] = useState(""),
    [order, sort] = useState("recent");
  const [selected, select] = useState("");
  const [editing, edit] = useState(false);
  const [error, setError] = useState("");
  const row = data.rows.find((r) => r.id === selected);
  const version = row
    ? data.versions.find((v) => v.id === row.versionId)
    : data.version;
  const endpoint = path + "/participants/" + selected;
  const qr = path.replace("/registrations/", "/qr/");
  const close = () => {
    select("");
    edit(false);
    setError("");
  };
  async function change(status: Row["status"]) {
    if (!window.confirm("¿Cambiar el estado a " + statusLabels[status] + "?"))
      return;
    try {
      await eventsApi(endpoint + "/status", "POST", { status });
      refresh();
      close();
    } catch {
      setError("No se pudo cambiar el estado. Recarga y revisa los permisos.");
    }
  }
  if (selected && version)
    return (
      <>
        <button className="text-link" onClick={close}>
          Volver a participantes
        </button>
        {editing ? (
          <FormPreview
            data={version.definition}
            action={row ? "Guardar cambios" : "Registrar participante"}
            person={row}
            consent={row ? undefined : manualConsent}
            save={async (person) => {
              await eventsApi(
                row ? endpoint : path,
                row ? "PUT" : "POST",
                row
                  ? person
                  : { ...person, versionId: version.id, consent: true },
              );
              refresh();
              close();
            }}
          />
        ) : (
          row && (
            <Card className="form-block">
              <h2>{row.name}</h2>
              {data.rights.qr &&
                row.status === "CONFIRMED" &&
                event.status === "PUBLISHED" && (
                  <ParticipantPass
                    key={row.id}
                    path={qr + "/participants/" + row.id}
                  />
                )}
              <p>
                {row.email} · {statusLabels[row.status]}
              </p>
              <small>
                {row.id} · {displayDate(row.createdAt, event.timezone)} ·{" "}
                {row.manual ? "Manual" : "Portal"}
              </small>
              <strong>
                {version.definition.title} · v{version.number}
              </strong>
              {version.definition.fields
                .filter((q) => !decorative(q.type))
                .map((q) => (
                  <div key={q.id}>
                    <strong>{q.label}</strong>
                    <p>
                      {q.type === "accept"
                        ? row.answers[q.id]?.length
                          ? "Sí"
                          : "No"
                        : row.answers[q.id]?.join(", ") || "Sin respuesta"}
                    </p>
                  </div>
                ))}
              {data.rights.manage &&
                ["PENDING", "CONFIRMED"].includes(row.status) && (
                  <div className="form-tools">
                    <button className="text-link" onClick={() => edit(true)}>
                      Editar participante
                    </button>
                    {row.status === "PENDING" && (
                      <button
                        className="button button-primary"
                        onClick={() => change("CONFIRMED")}
                      >
                        Confirmar
                      </button>
                    )}
                    <button
                      className="text-link"
                      onClick={() => change("REJECTED")}
                    >
                      Rechazar
                    </button>
                    <button
                      className="text-link"
                      onClick={() => change("CANCELLED")}
                    >
                      Cancelar inscripción
                    </button>
                  </div>
                )}
              {error && <p role="alert">{error}</p>}
            </Card>
          )
        )}
      </>
    );
  const rows = data.rows
    .filter(
      (r) =>
        (!filter || r.status === filter) &&
        [r.name, r.email, r.id].some((v) =>
          v.toLowerCase().includes(query.trim().toLowerCase()),
        ),
    )
    .sort((a, b) =>
      order === "name"
        ? a.name.localeCompare(b.name, "es")
        : order === "old"
          ? a.createdAt.localeCompare(b.createdAt)
          : b.createdAt.localeCompare(a.createdAt),
    );
  return (
    <>
      {data.rights.qr && event.status === "PUBLISHED" && (
        <BulkPasses path={qr + "/batch"} />
      )}
      <div className="form-tools">
        {data.rights.manage && data.open && data.version && (
          <button
            className="button button-primary"
            onClick={() => {
              select("nuevo");
              edit(true);
            }}
          >
            Registro manual
          </button>
        )}
        {data.rights.manage && (
          <button
            className="text-link"
            disabled={!rows.length}
            onClick={() => downloadCsv(rows, data.versions)}
          >
            Exportar CSV
          </button>
        )}
        <button className="text-link" onClick={refresh}>
          Actualizar
        </button>
      </div>
      <div className="form-tools">
        <label>
          Buscar participante
          <input
            placeholder="Nombre, correo o referencia"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label>
          Estado
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(statusLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Orden
          <select value={order} onChange={(e) => sort(e.target.value)}>
            <option value="recent">Más recientes</option>
            <option value="old">Más antiguos</option>
            <option value="name">Nombre A–Z</option>
          </select>
        </label>
      </div>
      <Card>
        {!rows.length ? (
          <div className="form-block">Sin participantes para mostrar.</div>
        ) : (
          rows.map((r) => (
            <button
              className="form-tools form-line participant-row"
              key={r.id}
              onClick={() => select(r.id)}
            >
              <div>
                <strong>{r.name}</strong>
                <p>{r.email}</p>
              </div>
              <small>{displayDate(r.createdAt, event.timezone)}</small>
              <Badge tone={r.status === "CONFIRMED" ? "success" : "neutral"}>
                {statusLabels[r.status]}
              </Badge>
            </button>
          ))
        )}
      </Card>
    </>
  );
}
