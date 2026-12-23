import { useEffect, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { CalendarDays, ChevronRight, Plus } from "lucide-react";
import { Badge, Card, EmptyState } from "../ui/Primitives";
import { useOrganizations } from "../organizations/state";
import {
  eventsApi,
  displayDate,
  localTime,
  modes,
  statuses,
  readEvent,
  type Entry,
  type Result,
} from "./eventData";
import "./events.css";

const base = "/app/eventos";
const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([key, label]) => (
    <option key={key} value={key}>
      {label}
    </option>
  ));
function Status({ status }: { status: Entry["status"] }) {
  return (
    <Badge
      tone={
        status === "PUBLISHED"
          ? "success"
          : status === "COMPLETED"
            ? "accent"
            : "neutral"
      }
    >
      {statuses[status]}
    </Badge>
  );
}
function Editor({
  item,
  zone,
  busy,
  save,
}: {
  item?: Entry;
  zone: string;
  busy: boolean;
  save: (form: HTMLFormElement) => void;
}) {
  return (
    <Card className="event-box">
      <form
        className="event-grid"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
        }}
      >
        <label className="wide">
          Nombre del evento
          <input
            name="name"
            required
            minLength={2}
            maxLength={191}
            defaultValue={item?.name}
          />
        </label>
        <label className="wide">
          Descripción
          <textarea
            name="description"
            rows={4}
            maxLength={4000}
            defaultValue={item?.description ?? ""}
          />
        </label>
        <label>
          Modalidad
          <select name="mode" defaultValue={item?.mode}>
            {options(modes)}
          </select>
        </label>
        <label>
          Capacidad máxima
          <input
            name="capacity"
            type="number"
            min={1}
            max={2147483647}
            placeholder="Sin límite"
            defaultValue={item?.capacity ?? ""}
          />
        </label>
        <label className="wide">
          Ubicación o enlace de acceso
          <input
            name="location"
            required
            minLength={2}
            maxLength={500}
            defaultValue={item?.location ?? ""}
          />
        </label>
        <p className="wide">Zona horaria · {zone}</p>
        <label>
          Inicio
          <input
            name="startsAt"
            type="datetime-local"
            required
            defaultValue={localTime(item?.startsAt, zone)}
          />
        </label>
        <label>
          Fin
          <input
            name="endsAt"
            type="datetime-local"
            required
            defaultValue={localTime(item?.endsAt, zone)}
          />
        </label>
        <div className="event-actions wide">
          <button className="button button-primary" disabled={busy}>
            {busy ? "Guardando…" : item ? "Guardar cambios" : "Crear borrador"}
          </button>
          <Link className="text-link" to={item ? base + "/" + item.id : base}>
            Volver sin guardar
          </Link>
        </div>
      </form>
    </Card>
  );
}
function Listing({ items, total, rights }: Result) {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") || 1);
  function move(n: number) {
    const p = new URLSearchParams(params);
    p.set("page", String(n));
    setParams(p);
  }
  return (
    <>
      <form
        className="event-filters"
        onSubmit={(e) => {
          e.preventDefault();
          const next = new URLSearchParams();
          new FormData(e.currentTarget).forEach((value, key) => {
            if (value) next.set(key, String(value));
          });
          setParams(next);
        }}
      >
        <input
          aria-label="Buscar eventos"
          name="q"
          placeholder="Nombre o ubicación"
          maxLength={191}
          defaultValue={params.get("q") ?? ""}
        />
        <select
          aria-label="Estado"
          name="status"
          defaultValue={params.get("status") ?? ""}
        >
          <option value="">Todos los estados</option>
          {options(statuses)}
        </select>
        <select
          aria-label="Modalidad"
          name="mode"
          defaultValue={params.get("mode") ?? ""}
        >
          <option value="">Todas las modalidades</option>
          {options(modes)}
        </select>
        <button className="button button-primary">Buscar</button>
        {params.size > 0 && (
          <Link to={base} className="text-link">
            Limpiar
          </Link>
        )}
      </form>
      <Card className="event-list">
        {items.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No hay eventos para mostrar"
            description={
              params.size
                ? "Prueba con otros filtros."
                : rights.create
                  ? "Crea tu primer borrador para comenzar."
                  : "Aquí verás la programación del equipo."
            }
          />
        ) : (
          items.map((item) => (
            <Link className="event-row" key={item.id} to={base + "/" + item.id}>
              <div>
                <strong>{item.name}</strong>
                <p>
                  {displayDate(item.startsAt, item.timezone)} · {item.timezone}
                </p>
              </div>
              <div>
                {modes[item.mode]}
                <p>{item.location}</p>
              </div>
              <Status status={item.status} />
              <ChevronRight size={18} />
            </Link>
          ))
        )}
      </Card>
      <div className="event-actions">
        {total} en total{" "}
        {page > 1 && (
          <button className="text-link" onClick={() => move(page - 1)}>
            Anterior
          </button>
        )}
        {page * 20 < total && (
          <button className="text-link" onClick={() => move(page + 1)}>
            Siguiente
          </button>
        )}
      </div>
    </>
  );
}
type Props = { create?: boolean; edit?: boolean };
export function Events(props: Props) {
  const { active } = useOrganizations();
  const location = useLocation();
  return active ? (
    <Panel key={active.id + location.key} org={active} {...props} />
  ) : (
    <h1>Selecciona una organización</h1>
  );
}
function Panel({
  org,
  create,
  edit,
}: Props & { org: { id: string; name: string; timezone: string } }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const path =
    "/api/organizations/" +
    encodeURIComponent(org.id) +
    "/events" +
    (id ? "/" + encodeURIComponent(id) : "");
  const url = id || create ? path : path + "?" + params;
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    eventsApi<Result>(url)
      .then((data) => {
        if (live) setResult(data);
      })
      .catch(() => {
        if (live)
          setError(
            "No se pudieron cargar los eventos. Comprueba tu acceso y la conexión.",
          );
      });
    return () => {
      live = false;
    };
  }, [url]);
  const item = result?.event;
  const zone = item?.timezone || org.timezone || "America/Bogota";
  const open = item?.status === "DRAFT" || item?.status === "PUBLISHED";
  const rights = result?.rights;
  async function save(
    label: string,
    operation: string,
    form?: HTMLFormElement,
  ) {
    setError("");
    try {
      const body = form ? readEvent(form, zone) : { confirm: true };
      if (!window.confirm("¿" + label + "?")) return;
      setBusy(true);
      const { event } = await eventsApi<{ event: Entry }>(
        path + operation,
        edit ? "PUT" : "POST",
        body,
      );
      if (form) navigate(base + "/" + event.id, { replace: true });
      else if (result) setResult({ ...result, event });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo guardar el evento.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page event-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span />
            {org.name}
          </div>
          <h1>
            {create
              ? "Crear evento"
              : edit
                ? "Editar evento"
                : id
                  ? item?.name || "Detalle del evento"
                  : "Eventos"}
          </h1>
        </div>
        {id || create ? (
          <Link className="text-link" to={base}>
            Todos los eventos
          </Link>
        ) : (
          rights?.create && (
            <Link to={base + "/nuevo"} className="button button-primary">
              <Plus size={16} />
              Crear evento
            </Link>
          )
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Cargando…</p>}
      {result &&
        (create || edit ? (
          (create ? rights?.create : open && rights?.update) ? (
            <Editor
              item={item}
              zone={zone}
              busy={busy}
              save={(form) =>
                save(create ? "Crear borrador" : "Guardar cambios", "", form)
              }
            />
          ) : (
            <p>No puedes realizar esta acción.</p>
          )
        ) : item ? (
          <Card className="event-box">
            <Status status={item.status} />
            <div className="form-tools">
              <Link
                className="text-link"
                to={"/app/inscripciones?evento=" + item.id}
              >
                Inscripciones del evento
              </Link>
              <Link
                className="text-link"
                to={"/app/participantes?evento=" + item.id}
              >
                Ver participantes
              </Link>
            </div>
            <Link
              className="text-link"
              to={"/app/formularios?evento=" + encodeURIComponent(item.id)}
            >
              Formularios del evento
            </Link>
            <p className="event-description">{item.description}</p>
            <dl className="event-grid">
              {Object.entries({
                Inicio: displayDate(item.startsAt, zone),
                Fin: displayDate(item.endsAt, zone),
                "Zona horaria": zone,
                Modalidad: modes[item.mode],
                Ubicación: item.location,
                "Capacidad máxima": item.capacity ?? "Sin límite",
              }).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {open && (
              <div className="event-actions">
                {rights?.update && (
                  <>
                    <Link
                      className="text-link"
                      to={base + "/" + id + "/editar"}
                    >
                      Editar evento
                    </Link>
                    {item.status === "DRAFT" ? (
                      <button
                        className="button button-primary"
                        disabled={busy}
                        onClick={() => save("Publicar el evento", "/publish")}
                      >
                        Publicar
                      </button>
                    ) : (
                      <button
                        className="button button-primary"
                        disabled={busy}
                        onClick={() =>
                          save(
                            "Finalizar el evento de forma permanente",
                            "/complete",
                          )
                        }
                      >
                        Finalizar
                      </button>
                    )}
                  </>
                )}
                {rights?.cancel && (
                  <button
                    className="text-link"
                    disabled={busy}
                    onClick={() =>
                      save("Cancelar el evento de forma permanente", "/cancel")
                    }
                  >
                    Cancelar evento
                  </button>
                )}
              </div>
            )}
          </Card>
        ) : (
          <Listing {...result} />
        ))}
    </div>
  );
}

export function UpcomingEvents({ organizationId }: { organizationId: string }) {
  const [items, setItems] = useState<Entry[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    eventsApi<Result>(
      "/api/organizations/" +
        encodeURIComponent(organizationId) +
        "/events?upcoming=true",
    )
      .then((data) => {
        if (live) setItems(data.items);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [organizationId]);
  if (failed)
    return <p>No se pudo consultar la agenda de esta organización.</p>;
  if (!items) return <p>Cargando agenda…</p>;
  return items.length ? (
    items.map((item) => (
      <Link key={item.id} className="event-row" to={base + "/" + item.id}>
        <strong>{item.name}</strong>
        <p>
          {displayDate(item.startsAt, item.timezone)} · {item.timezone}
        </p>
      </Link>
    ))
  ) : (
    <EmptyState
      icon={CalendarDays}
      title="Sin próximos eventos"
      description="Aquí aparecerán los eventos publicados que aún no han comenzado."
    />
  );
}
