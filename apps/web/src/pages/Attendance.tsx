import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { useOrganizations } from "../organizations/state";
import { Card } from "../ui/Primitives";
import {
  eventsApi,
  localTime,
  utc,
  displayDate,
  statuses,
  type Entry,
} from "./eventData";
import "./attendance.css";

const modes = {
  SINGLE: "Registro único",
  PAIR: "Entrada y salida",
  DAY: "Por días",
  SESSION: "Por jornadas o sesiones",
};
type Slot = { label: string; start: string; end: string };
type Plan = {
  version: number;
  mode: keyof typeof modes;
  threshold: number;
  slots: Slot[];
};
type Revision = {
  revision: number;
  slot: number;
  entered: string | null;
  exited: string | null;
  createdAt: string;
  actorId: string;
  source: string;
  reason: string | null;
};
type Row = {
  name: string;
  id: string;
  current: (Revision | null)[];
  history?: Revision[];
  attended: boolean;
  present: boolean;
  eligible: boolean;
  percent: number;
};
type Data = { plan: Plan | null; rows: Row[]; admin: boolean };
type Save = (action: string, body: unknown) => Promise<boolean>;
export default function Attendance() {
  const { active } = useOrganizations();
  return (
    <div className="page form-page form-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span />
            {active?.name}
          </div>
          <h1>Asistencias</h1>
          <p>Supervisa el acceso y consulta el avance de cada participante.</p>
        </div>
        <Link className="button button-primary" to="/app/escaner">
          Escáner QR
        </Link>
      </div>
      {active && (
        <Picker
          key={active.id}
          base={"/api/organizations/" + active.id + "/attendance"}
        />
      )}
    </div>
  );
}
function Picker({ base }: { base: string }) {
  const [events, list] = useState<Entry[]>([]),
    [id, select] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    eventsApi<{ events: Entry[] }>(base)
      .then((data) => list(data.events))
      .catch(() =>
        fail("Consulta con tu administrador el permiso de asistencia."),
      );
  }, [base]);
  const event = events.find((e) => e.id === id);
  return (
    <>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <label>
          Evento de asistencia
          <select value={id} onChange={(e) => select(e.target.value)}>
            <option value="">Selecciona un evento</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {displayDate(e.startsAt, e.timezone)} ·{" "}
                {statuses[e.status]}
              </option>
            ))}
          </select>
        </label>
      )}
      {event && <Panel key={id} event={event} path={base + "/" + id} />}
    </>
  );
}
function Panel({ event, path }: { event: Entry; path: string }) {
  const [data, show] = useState<Data>(),
    [notice, tell] = useState(""),
    [refresh, reload] = useState(0),
    [busy, wait] = useState(false);
  const sequence = useRef(0);
  useEffect(() => {
    let live = true;
    async function load() {
      const n = ++sequence.current;
      try {
        const d = await eventsApi<Data>(path);
        if (live && n === sequence.current) show(d);
      } catch {
        if (live && n === sequence.current) show(undefined);
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 20000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [path, refresh]);
  const save: Save = async (action, body) => {
    wait(true);
    tell("");
    try {
      await eventsApi(path + "/" + action, "POST", body);
      tell(
        action === "plan"
          ? "Configuración guardada"
          : action === "manual"
            ? "Marca registrada"
            : "Corrección guardada",
      );
      return true;
    } catch (err) {
      tell((err as Error).message);
      return false;
    } finally {
      sequence.current++;
      reload((n) => n + 1);
      wait(false);
    }
  };
  if (!data)
    return (
      <p role="status">
        Consultando asistencia… Si no se actualiza, revisa tu conexión y
        permisos.
      </p>
    );
  const { plan, admin, rows } = data;
  const count = rows.filter((r) => r.attended).length;
  const metrics = [
    ["Confirmados", rows.length],
    ["Asistentes", count],
    ["Ausentes", rows.length - count],
    [
      "Asistencia",
      (rows.length ? (100 * count) / rows.length : 0).toFixed(1) + "%",
    ],
    ["Elegibles", rows.filter((r) => r.eligible).length],
  ];
  if (plan?.mode === "PAIR")
    metrics.push(["Presentes ahora", rows.filter((r) => r.present).length]);
  return (
    <>
      <div className="attendance-metrics">
        {metrics.map(([label, value]) => (
          <Card className="form-block" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </Card>
        ))}
      </div>
      <fieldset disabled={busy} className="attendance-body form-stack">
        {admin && ["DRAFT", "PUBLISHED"].includes(event.status) && (
          <Settings
            key={plan?.version ?? 0}
            event={event}
            plan={plan}
            save={save}
          />
        )}
        {notice && (
          <p className="attendance-notice" role="status">
            {notice}
          </p>
        )}
        {plan ? (
          <Roster
            key={plan.version}
            rows={rows}
            admin={admin}
            event={event}
            plan={plan}
            save={save}
          />
        ) : (
          <p>Configura los horarios antes de registrar asistencia.</p>
        )}
      </fieldset>
    </>
  );
}
function Settings({
  event,
  plan,
  save,
}: {
  event: Entry;
  plan: Plan | null;
  save: Save;
}) {
  const tz = event.timezone;
  const [mode, setMode] = useState<Plan["mode"]>(plan?.mode ?? "SINGLE");
  const [size, resize] = useState(plan?.slots.length ?? 1),
    [error, fail] = useState("");
  const several = mode === "DAY" || mode === "SESSION";
  return (
    <Card className="form-block">
      <details open={!plan}>
        <summary>Configurar asistencia · {tz}</summary>
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            fail("");
            const form = new FormData(e.currentTarget),
              read = (k: string) => String(form.get(k));
            try {
              const slots = Array.from(
                { length: several ? size : 1 },
                (_, i) => ({
                  label: read("label" + i),
                  start: utc(read("start" + i), tz),
                  end: utc(read("end" + i), tz),
                }),
              );
              void save("plan", {
                mode,
                threshold: Number(read("threshold")),
                slots,
                version: plan?.version ?? 0,
              });
            } catch (err) {
              fail((err as Error).message);
            }
          }}
        >
          <p>
            {displayDate(event.startsAt, tz)} — {displayDate(event.endsAt, tz)}.
            Usa bloques ordenados dentro del evento, sin solapamientos. El
            cierre es exclusivo. Tras la primera marca solo podrás cambiar el
            mínimo.
          </p>
          <div className="form-tools">
            <label>
              Modalidad de asistencia
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as Plan["mode"])}
              >
                {Object.entries(modes).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Mínimo para certificado (%)
              <input
                name="threshold"
                type="number"
                min="1"
                max="100"
                required
                defaultValue={plan?.threshold ?? 80}
              />
            </label>
          </div>
          {mode === "DAY" && (
            <p>
              Usa un bloque por fecha. Para un día completo, cierra a las 00:00
              del día siguiente.
            </p>
          )}
          {Array.from({ length: several ? size : 1 }, (_, i) => {
            const s = plan?.slots[i];
            return (
              <div className="form-tools" key={i}>
                <label>
                  Bloque {i + 1}
                  <input
                    required
                    maxLength={80}
                    name={"label" + i}
                    defaultValue={s?.label ?? "Bloque " + (i + 1)}
                  />
                </label>
                <label>
                  Desde
                  <input
                    type="datetime-local"
                    required
                    name={"start" + i}
                    defaultValue={localTime(
                      s?.start ?? (!i ? event.startsAt : null),
                      tz,
                    )}
                  />
                </label>
                <label>
                  Hasta
                  <input
                    type="datetime-local"
                    required
                    name={"end" + i}
                    defaultValue={localTime(
                      s?.end ?? (!i ? event.endsAt : null),
                      tz,
                    )}
                  />
                </label>
              </div>
            );
          })}
          <div className="form-tools">
            {several && (
              <>
                <button
                  type="button"
                  className="button"
                  disabled={size >= 100}
                  onClick={() => resize(size + 1)}
                >
                  Añadir bloque
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={size <= 1}
                  onClick={() => resize(size - 1)}
                >
                  Quitar último
                </button>
              </>
            )}
            <button className="button button-primary">
              Guardar configuración
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
      </details>
    </Card>
  );
}
const time = (iso: string | null | undefined, tz: string) =>
  iso ? localTime(iso, tz).replace("T", " ") : "—";
function exportRows(rows: Row[], plan: Plan, tz: string) {
  const lines = [
    [
      "Inscripción",
      "Nombre",
      "Asistió",
      "Porcentaje",
      "Elegible",
      "Bloque",
      "Entrada " + tz,
      "Salida " + tz,
    ],
    ...rows.flatMap((r) =>
      plan.slots.map((s, i) => [
        r.id,
        r.name,
        r.attended ? "Sí" : "No",
        String(r.percent).replace(".", ","),
        r.eligible ? "Sí" : "No",
        s.label,
        time(r.current[i]?.entered, tz),
        time(r.current[i]?.exited, tz),
      ]),
    ),
  ];
  const csv = lines
    .map((line) =>
      line
        .map(
          (value) =>
            '"' +
            (/^[\s\p{Cc}\p{Cf}]*[=+@-]/u.test(value) ? "'" : "") +
            value.replaceAll('"', '""') +
            '"',
        )
        .join(";"),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "asistencia.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Roster({
  rows,
  event,
  admin,
  plan,
  save,
}: {
  rows: Row[];
  event: Entry;
  admin: boolean;
  plan: Plan;
  save: Save;
}) {
  const [q, search] = useState(""),
    [filter, choose] = useState(""),
    [order, sort] = useState("name"),
    [slot, pick] = useState(0);
  const tz = event.timezone,
    pair = plan.mode === "PAIR";
  const list = rows
    .filter(
      (r) =>
        (r.name + " " + r.id).toLowerCase().includes(q.trim().toLowerCase()) &&
        (!filter ||
          (filter === "yes"
            ? r.attended
            : filter === "no"
              ? !r.attended
              : filter === "eligible"
                ? r.eligible
                : filter === "here"
                  ? r.present
                  : filter === "in"
                    ? r.current[slot]?.entered
                    : !r.current[slot]?.entered)),
    )
    .sort((a, b) =>
      order === "percent"
        ? b.percent - a.percent
        : order === "time"
          ? (b.current[slot]?.entered ?? "").localeCompare(
              a.current[slot]?.entered ?? "",
            )
          : a.name.localeCompare(b.name, "es"),
    );
  return (
    <Card className="form-block">
      <h2>
        {modes[plan.mode]} · Mínimo {plan.threshold}%
      </h2>
      <p>
        Actualización cada 20 s. Cuenta como asistente quien tenga una entrada.
        Para certificación{" "}
        {pair ? "se requieren entrada y salida" : "cada bloque vale lo mismo"}.
        Horas en {tz}.
      </p>
      <div className="form-tools">
        <label>
          Bloque activo
          <select value={slot} onChange={(e) => pick(+e.target.value)}>
            {plan.slots.map((s, i) => (
              <option key={i} value={i}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Buscar participante
          <input
            value={q}
            placeholder="Nombre o referencia"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label>
          Mostrar
          <select value={filter} onChange={(e) => choose(e.target.value)}>
            <option value="">Todos</option>
            <option value="yes">Asistentes</option>
            <option value="no">Ausentes</option>
            <option value="in">Con entrada al bloque</option>
            <option value="missing">Sin entrada al bloque</option>
            <option value="eligible">Elegibles</option>
            {pair && <option value="here">Presentes ahora</option>}
          </select>
        </label>
        <label>
          Ordenar por
          <select value={order} onChange={(e) => sort(e.target.value)}>
            <option value="name">Nombre</option>
            <option value="percent">Mayor avance</option>
            <option value="time">Última entrada</option>
          </select>
        </label>
        {admin && (
          <button className="button" onClick={() => exportRows(list, plan, tz)}>
            Exportar CSV
          </button>
        )}
      </div>
      <p>
        {list.length} resultados · {time(plan.slots[slot]!.start, tz)} —{" "}
        {time(plan.slots[slot]!.end, tz)}
      </p>
      {list.map((r) => {
        const mark = r.current[slot],
          base = { slot, version: plan.version, registrationId: r.id };
        return (
          <article
            key={r.id + ":" + slot}
            className="form-stack attendance-row"
          >
            <div className="form-tools">
              <div>
                <strong>{r.name}</strong>
                <p>
                  {r.id.slice(0, 8)} · {r.attended ? "Asistente" : "Ausente"}
                  {r.present ? " · Presente" : ""}
                </p>
              </div>
              <div>
                Entrada · {time(mark?.entered, tz)}
                {pair && <p>Salida · {time(mark?.exited, tz)}</p>}
              </div>
              <div>
                <strong>{r.percent}%</strong> ·{" "}
                {r.eligible ? "Elegible" : "Sin completar"}
              </div>
              {event.status === "PUBLISHED" &&
                (!mark?.entered || (pair && !mark.exited)) && (
                  <button
                    className="button button-primary"
                    onClick={() =>
                      void save("manual", {
                        ...base,
                        direction: mark?.entered ? "OUT" : "IN",
                      })
                    }
                  >
                    {mark?.entered
                      ? "Registrar salida"
                      : pair
                        ? "Registrar entrada"
                        : "Registrar asistencia"}
                  </button>
                )}
            </div>
            {admin && event.status !== "CANCELLED" && (
              <Correction
                key={mark?.revision ?? 0}
                mark={mark}
                tz={tz}
                pair={pair}
                submit={(body) => save("correct", { ...base, ...body })}
              />
            )}
            {r.history?.some((h) => h.slot === slot) && (
              <details>
                <summary>Historial del bloque</summary>
                {r.history
                  .filter((h) => h.slot === slot)
                  .map((h) => (
                    <p key={h.revision}>
                      v{h.revision} · {h.source} · {time(h.createdAt, tz)} ·
                      Responsable {h.actorId} · {time(h.entered, tz)} /{" "}
                      {time(h.exited, tz)} {h.reason}
                    </p>
                  ))}
              </details>
            )}
          </article>
        );
      })}
    </Card>
  );
}
function Correction({
  mark,
  tz,
  pair,
  submit,
}: {
  mark: Revision | null | undefined;
  tz: string;
  pair: boolean;
  submit: (body: object) => Promise<boolean>;
}) {
  const [error, fail] = useState("");
  return (
    <details>
      <summary>Corregir registro</summary>
      <p>Vacía las horas para anular una marca. Se conservará el historial.</p>
      <form
        className="form-tools"
        onSubmit={(e) => {
          e.preventDefault();
          fail("");
          const data = new FormData(e.currentTarget);
          const read = (field: "entered" | "exited") => {
            const v = String(data.get(field) ?? "");
            return !v
              ? null
              : v === localTime(mark?.[field], tz)
                ? mark?.[field]
                : utc(v, tz);
          };
          try {
            void submit({
              revision: mark?.revision ?? 0,
              entered: read("entered"),
              exited: read("exited"),
              reason: data.get("reason"),
            });
          } catch (err) {
            fail((err as Error).message);
          }
        }}
      >
        <label>
          Hora de entrada
          <input
            type="datetime-local"
            name="entered"
            defaultValue={localTime(mark?.entered, tz)}
          />
        </label>
        {pair && (
          <label>
            Hora de salida
            <input
              type="datetime-local"
              name="exited"
              defaultValue={localTime(mark?.exited, tz)}
            />
          </label>
        )}
        <label>
          Justificación
          <input required minLength={5} maxLength={500} name="reason" />
        </label>
        <button className="button">Guardar corrección</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}
