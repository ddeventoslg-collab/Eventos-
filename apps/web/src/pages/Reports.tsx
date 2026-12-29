import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, RefreshCw } from "lucide-react";
import { useOrganizations } from "../organizations/state";
import { Card } from "../ui/Primitives";
import { eventsApi } from "./eventData";
import "./reports.css";
type Counts = Record<string, number>;
type Stat = {
  id: string;
  name: string;
  start: string;
  status: string;
  capacity: number | null;
  states?: Counts;
  registered?: number;
  active?: number;
  confirmed?: number;
  occupancy?: number | null;
  attended?: number;
  attendance?: number | null;
  eligible?: number | null;
  issued?: number;
  pending?: number | null;
  mail?: Counts;
  days?: Counts;
  policies?: {
    kind: string;
    threshold: number;
    qualified: number;
    pending: number;
  }[];
  blocks?: { label: string; day: string; count: number }[];
  answers?: {
    label: string;
    answered: number;
    total: number;
    options: Counts;
  }[];
};
type Data = {
  options: { id: string; name: string }[];
  allowed: string[];
  stats: Stat[];
  history: { date: string; values: Counts }[];
};
const statuses: Record<string, string> = {
  PUBLISHED: "Publicados",
  DRAFT: "Borradores",
  COMPLETED: "Finalizados",
  CANCELLED: "Cancelados",
};
const mailNames: Record<string, string> = {
  PENDING: "Pendientes",
  SENDING: "En proceso",
  ACCEPTED: "Aceptados",
  FAILED: "Fallidos",
  LOCAL: "Buzón local",
  PAUSED: "Pausados",
  CANCELLED: "Cancelados",
  DISABLED: "Desactivados",
  UNKNOWN: "Inciertos",
};
const names: Record<string, string> = {
  CONFIRMED: "Confirmados",
  PENDING: "Pendientes",
  REJECTED: "Rechazados",
  CANCELLED: "Cancelados",
};
const pct = (n?: number | null) =>
  n == null ? "—" : n.toLocaleString("es-CO") + " %";
function Bars({
  values,
  labels = {},
}: {
  values: Counts;
  labels?: Record<string, string>;
}) {
  const max = Math.max(1, ...Object.values(values));
  return (
    <div className="rp-bars">
      {Object.entries(values).map(([key, n]) => (
        <div key={key}>
          <span>{Object.hasOwn(labels, key) ? labels[key] : key}</span>
          <strong>{n}</strong>
          <progress value={n} max={max} />
        </div>
      ))}
    </div>
  );
}
function Trend({ history }: { history: Data["history"] }) {
  const [key, set] = useState(
    history.some((h) => h.values.registrations) ? "registrations" : "events",
  );
  const keys: Record<string, string> = {
    registrations: "Inscripciones",
    entries: "Entradas",
    events: "Eventos creados",
    certificates: "Certificados emitidos",
    jobs: "Correos en cola al crearse",
    accepted: "Correos aceptados",
  };
  const points = history
    .filter((h) => h.values[key])
    .map((h) => ({ date: h.date, n: h.values[key]! }));
  const max = points.reduce((m, p) => Math.max(m, p.n), 1);
  const chart = points.map((p, i) => ({
    x: points.length === 1 ? 300 : 8 + (584 * i) / (points.length - 1),
    y: 128 - (p.n / max) * 116,
    ...p,
  }));
  return (
    <Card className="rp-card">
      <div className="rp-head">
        <h2>Actividad por fecha</h2>
        <select
          aria-label="Indicador histórico"
          value={key}
          onChange={(e) => set(e.target.value)}
        >
          {Object.entries(keys).map(([k, n]) => (
            <option value={k} key={k}>
              {n}
            </option>
          ))}
        </select>
      </div>
      {!chart.length ? (
        <p>Sin actividad registrada para este indicador.</p>
      ) : (
        <>
          <svg
            className="rp-trend"
            viewBox="0 0 600 142"
            role="img"
            aria-label={keys[key]}
          >
            {[12, 70, 128].map((y) => (
              <path
                key={y}
                d={"M0 " + y + " H600"}
                stroke="currentColor"
                opacity=".16"
              />
            ))}
            <polyline
              points={chart.map((p) => p.x + "," + p.y).join(" ")}
              stroke="currentColor"
              fill="none"
              strokeWidth="3"
            />
            {chart.map((p) => (
              <circle key={p.date} cx={p.x} cy={p.y} r={4} fill="currentColor">
                <title>{p.date + " · " + p.n}</title>
              </circle>
            ))}
          </svg>
          <div className="rp-head">
            <small>{chart[0]?.date}</small>
            <small>Fechas con actividad · Bogotá</small>
            <small>{chart.at(-1)?.date}</small>
          </div>
          <details>
            <summary>Consultar valores diarios</summary>
            <div className="rp-days">
              {chart.map((p) => (
                <div key={p.date}>
                  {p.date} · {p.n}
                </div>
              ))}
            </div>
          </details>
        </>
      )}
    </Card>
  );
}
function Metrics({ stats }: { stats: Stat[] }) {
  const first = stats[0]!;
  const total = (
    key: "confirmed" | "registered" | "attended" | "issued" | "pending",
  ) => stats.reduce((n, s) => n + (s[key] ?? 0), 0);
  const capacity = stats.reduce((n, s) => n + (s.capacity ?? 0), 0);
  const used = stats.reduce(
    (n, s) => n + (s.capacity ? (s.active ?? 0) : 0),
    0,
  );
  const percent = (a: number, b: number) =>
    pct(b ? Math.round((1000 * a) / b) / 10 : null);
  const cells: Record<string, string | number> = {
    "Eventos creados": stats.length,
  };
  for (const [k, label] of Object.entries(statuses))
    cells[label] = stats.filter((s) => s.status === k).length;
  if (first.states)
    Object.assign(cells, {
      Inscripciones: total("registered"),
      Confirmados: total("confirmed"),
      Ocupación: percent(used, capacity),
    });
  if (first.blocks)
    Object.assign(cells, {
      Asistentes: total("attended"),
      Asistencia: percent(total("attended"), total("confirmed")),
    });
  if (first.issued != null) cells["Certificados emitidos"] = total("issued");
  if (first.pending != null)
    cells["Certificados pendientes"] = total("pending");
  if (first.mail)
    for (const k of ["ACCEPTED", "PENDING", "FAILED"])
      cells["Correos " + mailNames[k]!.toLowerCase()] = stats.reduce(
        (n, s) => n + (s.mail?.[k] ?? 0),
        0,
      );
  return (
    <div className="rp-metrics">
      {Object.entries(cells).map(([name, v]) => (
        <Card key={name}>
          <span>{name}</span>
          <strong>{v}</strong>
        </Card>
      ))}
    </div>
  );
}
function EventBreakdown({ s }: { s: Stat }) {
  const palette = ["#5576e5", "#e1a138", "#ca597a", "#8a93a5"];
  let angle = 0;
  const stops = Object.keys(names).map((k, i) => {
    const start = angle;
    angle += (360 * (s.states?.[k] ?? 0)) / (s.registered || 1);
    return palette[i] + " " + start + "deg " + angle + "deg";
  });
  return (
    <Card className="rp-card">
      <h2>{s.name}</h2>
      <p>
        {s.start || "Sin fecha"} · {statuses[s.status]}
      </p>
      {s.states && (
        <>
          <h3>Inscripciones por estado</h3>
          <div className="rp-distribution">
            <div
              className="rp-ring"
              style={{
                background: s.registered
                  ? "conic-gradient(" + stops.join(",") + ")"
                  : "var(--border)",
              }}
            >
              <strong>{s.registered}</strong>
            </div>
            <div>
              {Object.entries(names).map(([k, label], i) => (
                <div key={k}>
                  <i style={{ background: palette[i] }} />
                  {label} · {s.states?.[k] ?? 0}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {s.blocks && (
        <>
          <h3>Participación</h3>
          <Bars
            values={{
              Inscripciones: s.registered!,
              Confirmados: s.confirmed!,
              Asistentes: s.attended!,
            }}
          />
          <p>
            Ocupación {pct(s.occupancy)} · Asistencia {pct(s.attendance)}
          </p>
          <h3>Asistentes por día</h3>
          {s.days && <Bars values={s.days} />}
          <h3>Entradas por bloque</h3>
          {s.blocks.length ? (
            <Bars
              values={Object.fromEntries(
                s.blocks.map((b, i) => [
                  i + 1 + " · " + b.day + " · " + b.label,
                  b.count,
                ]),
              )}
            />
          ) : (
            <p>Sin bloques configurados.</p>
          )}
          <p>Cumplen el mínimo del plan · {s.eligible ?? "—"}</p>
        </>
      )}
      {s.issued != null && (
        <>
          <h3>Certificación</h3>
          {s.policies?.map((p) => (
            <p key={p.kind}>
              {p.kind} · Mínimo {p.threshold} % · Cumplen {p.qualified} ·
              Pendientes {p.pending}
            </p>
          ))}
          <p>
            Emitidos · {s.issued} · Pendientes · {s.pending ?? "—"}
          </p>
        </>
      )}
      {s.mail && (
        <>
          <h3>Comunicaciones</h3>
          {Object.keys(s.mail).length ? (
            <Bars values={s.mail} labels={mailNames} />
          ) : (
            <p>Sin mensajes.</p>
          )}
        </>
      )}
      {s.answers && (
        <>
          <h3>Resultados de formularios</h3>
          {!s.answers.length && <p>Sin respuestas.</p>}
          {s.answers.map((q, i) => (
            <details key={i}>
              <summary>
                {q.label} · {q.answered}/{q.total}
              </summary>
              <Bars values={q.options} />
              <p>{q.total - q.answered} sin responder</p>
            </details>
          ))}
        </>
      )}
    </Card>
  );
}
const empty = { event: "", compare: "", status: "", from: "", to: "" };
export function Insights({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  const [filters, change] = useState(empty),
    [data, set] = useState<Data>(),
    [message, tell] = useState(""),
    [tick, refresh] = useState(0);
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, v]) => v),
  );
  if (compact) query.set("summary", "1");
  const url = "/api/organizations/" + id + "/reports?" + query;
  useEffect(() => {
    let live = true;
    eventsApi<Data>(url)
      .then((r) => {
        if (live) set(r);
      })
      .catch((e) => {
        if (live) tell(e.message);
      });
    return () => {
      live = false;
    };
  }, [url, tick]);
  function apply(next: typeof filters) {
    set(undefined);
    tell("");
    change(next);
    refresh((t) => t + 1);
  }
  const [options, save] = useState<Data["options"]>([]);
  const list = data?.options ?? options;
  function update(k: keyof typeof filters, v: string) {
    save(list);
    apply({ ...filters, [k]: v, ...(k === "event" ? { compare: "" } : {}) });
  }
  return (
    <div className="reports">
      <div className="rp-head">
        <h2>{compact ? "Tu actividad de un vistazo" : "Vista general"}</h2>
        {compact ? (
          <Link className="text-link" to="/app/reportes">
            Comparar y exportar →
          </Link>
        ) : (
          <button className="button" onClick={() => apply(filters)}>
            <RefreshCw size={16} />
            Actualizar
          </button>
        )}
      </div>
      {!compact && (
        <div className="rp-controls">
          {(["event", "compare"] as const).map((k) => (
            <label key={k}>
              {k === "event" ? "Evento" : "Comparar con"}
              <select
                value={filters[k]}
                disabled={k === "compare" && !filters.event}
                onChange={(e) => update(k, e.target.value)}
              >
                <option value="">
                  {k === "event" ? "Todos los eventos" : "Sin comparar"}
                </option>
                {list
                  .filter((o) => k === "event" || o.id !== filters.event)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          <label>
            Estado del evento
            <select
              value={filters.status}
              onChange={(e) => update("status", e.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(statuses).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Inicio desde
            <input
              type="date"
              value={filters.from}
              onChange={(e) => update("from", e.target.value)}
            />
          </label>
          <label>
            Inicio hasta
            <input
              type="date"
              value={filters.to}
              onChange={(e) => update("to", e.target.value)}
            />
          </label>
          <button className="button" onClick={() => apply(empty)}>
            Limpiar filtros
          </button>
        </div>
      )}
      {message ? (
        <p role="alert">{message}</p>
      ) : !data ? (
        <p>Cargando indicadores…</p>
      ) : !data.stats.length ? (
        <Card className="rp-card">No hay eventos para esta selección.</Card>
      ) : (
        <>
          <Metrics stats={data.stats} />
          <small>
            Ocupación sobre aforos definidos · Asistencia sobre confirmados ·
            Fechas de inicio en Bogotá
          </small>
          <Trend key={url} history={data.history} />
          {!compact && (
            <>
              {data.allowed.length > 0 && (
                <Export key={url} kinds={data.allowed} url={url} />
              )}
              <div className="rp-grid">
                {data.stats.map((s) => (
                  <EventBreakdown key={s.id} s={s} />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
function Export({ url, kinds }: { url: string; kinds: string[] }) {
  const [kind, select] = useState(kinds[0]!),
    [format, choose] = useState("xlsx"),
    [busy, lock] = useState(false),
    [error, tell] = useState("");
  async function download() {
    lock(true);
    tell("");
    try {
      const response = await fetch(
        url + "&kind=" + kind + "&format=" + format,
        { cache: "no-store" },
      );
      if (!response.ok) throw Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = kind + "." + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    } catch {
      tell("No se pudo exportar. Revisa tus permisos o reduce la selección.");
    } finally {
      lock(false);
    }
  }
  return (
    <Card className="rp-card">
      <h2>Exportar reporte</h2>
      <div className="rp-controls">
        <label>
          Contenido
          <select value={kind} onChange={(e) => select(e.target.value)}>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {k[0]!.toUpperCase() + k.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Formato
          <select value={format} onChange={(e) => choose(e.target.value)}>
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="csv">CSV</option>
            <option value="pdf">PDF</option>
          </select>
        </label>
        <button
          disabled={busy}
          className="button button-primary"
          onClick={download}
        >
          <Download size={16} />
          {busy ? "Generando…" : "Descargar reporte"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </Card>
  );
}
export function Reports() {
  const { active } = useOrganizations();
  return (
    <div className="page">
      <div className="eyebrow">ANÁLISIS · {active?.name}</div>
      <h1>Reportes y estadísticas</h1>
      {active && <Insights key={active.id} id={active.id} />}
    </div>
  );
}
