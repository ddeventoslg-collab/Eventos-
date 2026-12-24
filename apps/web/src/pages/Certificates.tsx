import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useOrganizations } from "../organizations/state";
import { kinds } from "../../../api/src/modules/certificateDesign";
import { eventsApi, displayDate } from "./eventData";
import { Card } from "../ui/Primitives";
import { Editor } from "./CertificateEditor";
import { blank, type Template } from "./certificateDefaults";
import "./certificates.css";
type Catalog = {
  events: { id: string; name: string; startsAt: string; timezone: string }[];
  templates: { id: string; revision: number; title: string; series: string }[];
  revoke: boolean;
};
type Policy = {
  kind: string;
  threshold: number;
  templateId: string;
  hours: number;
  revision: number;
};
type Issued = {
  id: string;
  kind: string;
  registrationId: string;
  code: string;
  revokedAt: string | null;
  issuedAt: string;
  templateId: string;
  percent: number;
  threshold: number;
  exception: string | null;
  reason: string | null;
};
type Person = {
  id: string;
  name: string;
  percent: number;
  status: string;
  certificates: Issued[];
};
type Data = {
  threshold: number;
  status: string;
  fields: { id: string; label: string }[];
  policies: Policy[];
  rows: Person[];
};
async function binary(base: string, op: string, body: object) {
  const res = await fetch(base + "/" + op, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok)
    throw Error((await res.json()).error || "No se pudo generar el documento.");
  return res.blob();
}
function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export default function Certificates({ studio = false }: { studio?: boolean }) {
  const { active } = useOrganizations();
  return (
    <div className="page form-page form-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span />
            {active?.name}
          </div>
          <h1>{studio ? "Editor de certificados" : "Certificados emitidos"}</h1>
        </div>
        <Link
          className="button button-primary"
          to={"/app/certificados/" + (studio ? "emitidos" : "plantillas")}
        >
          {studio ? "Emisión y vista previa" : "Editar plantillas"}
        </Link>
      </div>
      {active && (
        <Workspace
          key={active.id + studio}
          studio={studio}
          base={"/api/organizations/" + active.id + "/certificates"}
        />
      )}
    </div>
  );
}
function Workspace({ base, studio }: { base: string; studio: boolean }) {
  const [catalog, list] = useState<Catalog>(),
    [event, pick] = useState(""),
    [data, show] = useState<Data>(),
    [error, tell] = useState(""),
    [template, load] = useState<Template>(blank),
    [id, choose] = useState(""),
    [tick, refresh] = useState(0),
    [notice, say] = useState("");
  const [busy, lock] = useState(false);
  useEffect(() => {
    eventsApi<Catalog>(base)
      .then(list)
      .catch((e) => tell(e.message));
  }, [base, tick]);
  useEffect(() => {
    let live = true;
    if (event)
      eventsApi<Data>(base + "/event/" + event)
        .then((r) => {
          if (live) show(r);
        })
        .catch((e) => {
          if (live) tell(e.message);
        });
    return () => {
      live = false;
    };
  }, [event, base, tick]);
  const open = async (key: string) => {
    lock(true);
    try {
      const d = key
        ? await eventsApi<Template>(base + "/templates/" + key)
        : blank();
      choose(key);
      load(d);
      tell("");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  };
  const update = () => refresh((n) => n + 1);
  const label = (t: Catalog["templates"][number]) =>
    t.title + " · v" + t.revision;
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {catalog && (
        <>
          <div className="form-tools">
            {studio && (
              <label>
                Plantilla
                <select
                  disabled={busy}
                  value={id}
                  onChange={(e) => {
                    say("");
                    void open(e.target.value);
                  }}
                >
                  <option value="">Nueva plantilla</option>
                  {catalog.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {label(t)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {studio
                ? "Evento para campos personalizados"
                : "Evento de certificación"}
              <select
                disabled={busy}
                value={event}
                onChange={(e) => {
                  tell("");
                  pick(e.target.value);
                  show(undefined);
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
          </div>
          {notice && <p role="status">{notice}</p>}
          {studio ? (
            <Editor
              key={id}
              initial={template}
              base={base}
              fields={data?.fields ?? []}
              onSave={(key) => {
                say("Plantilla guardada");
                update();
                void open(key);
              }}
            />
          ) : data ? (
            <Desk
              key={event}
              {...{ event, base, catalog, data, update, lock, busy }}
            />
          ) : (
            <p>
              Selecciona el evento para configurar la emisión y consultar su
              historial.
            </p>
          )}
        </>
      )}
    </>
  );
}
type Props = {
  base: string;
  event: string;
  catalog: Catalog;
  data: Data;
  update: () => void;
  busy: boolean;
  lock: (v: boolean) => void;
};
function Desk(props: Props) {
  const { base, catalog, data, event, update, lock, busy } = props;
  const [kind, set] = useState<string>(kinds[0]),
    [err, fail] = useState("");
  const policy = data.policies.find((p) => p.kind === kind);
  return (
    <>
      <Card className="form-block">
        <form
          key={kind + policy?.revision}
          className="form-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            lock(true);
            fail("");
            try {
              await eventsApi(base + "/policy", "POST", {
                eventId: event,
                kind,
                revision: policy?.revision ?? 0,
                threshold: Number(form.get("threshold")),
                hours: Number(form.get("hours")),
                templateId: form.get("template"),
              });
              update();
            } catch (e) {
              fail((e as Error).message);
            } finally {
              lock(false);
            }
          }}
        >
          <div className="form-tools">
            <label>
              Tipo de certificado
              <select
                disabled={busy}
                value={kind}
                onChange={(e) => set(e.target.value)}
              >
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Plantilla de emisión
              <select
                name="template"
                required
                defaultValue={policy?.templateId}
              >
                {catalog.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} · v{t.revision}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Asistencia mínima (%)
              <input
                name="threshold"
                type="number"
                required
                min={kind === "Asistencia" ? 1 : 0}
                max={100}
                defaultValue={policy?.threshold ?? data.threshold}
              />
            </label>
            <label>
              Intensidad (horas)
              <input
                name="hours"
                type="number"
                step=".01"
                required
                min={0}
                max={100000}
                defaultValue={policy?.hours ?? 1}
              />
            </label>
            <button
              className="button button-primary"
              disabled={busy || !catalog.templates.length}
            >
              Guardar criterios
            </button>
          </div>
          {!catalog.templates.length && <p>Crea primero una plantilla.</p>}
          {policy && (
            <p>
              En uso ·{" "}
              {catalog.templates.find((t) => t.id === policy.templateId)?.title}{" "}
              · mínimo {policy.threshold}% · {policy.hours} h. Guarda cualquier
              cambio antes de emitir.
            </p>
          )}
          {err && <p role="alert">{err}</p>}
        </form>
      </Card>
      {policy && (
        <Roster key={kind + policy.revision} {...props} policy={policy} />
      )}
    </>
  );
}
function Roster({
  base,
  event,
  catalog,
  data,
  update,
  policy,
  busy,
  lock,
}: Props & { policy: Policy }) {
  const [q, search] = useState(""),
    [filter, choose] = useState(""),
    [selected, select] = useState<string[]>([]),
    [note, tell] = useState(""),
    [preview, show] = useState<Blob>();
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  const { kind, revision, threshold } = policy;
  const current = (r: Person) => r.certificates.find((c) => c.kind === kind);
  const enabled = ["PUBLISHED", "COMPLETED"].includes(data.status);
  const eligible = (r: Person) =>
    enabled && r.status === "CONFIRMED" && r.percent >= threshold;
  const pending = (r: Person) => r.status === "CONFIRMED" && !current(r);
  const matches = data.rows.filter(
    (r) =>
      (r.name + " " + r.id + " " + (current(r)?.code ?? ""))
        .toLowerCase()
        .includes(q.trim().toLowerCase()) &&
      (!filter ||
        (filter === "pending"
          ? pending(r)
          : filter === "eligible"
            ? eligible(r)
            : filter === "active"
              ? current(r) && !current(r)?.revokedAt
              : current(r)?.revokedAt)),
  );
  const checked = matches.filter((r) => selected.includes(r.id));
  const pendingList = checked.filter((r) => eligible(r) && pending(r)),
    downloadList = checked.filter((r) => current(r) && !current(r)?.revokedAt);
  const issueBody = (r: Person, preview: boolean, exception?: string) => ({
    kind,
    revision,
    registrationId: r.id,
    preview,
    exception,
    eventId: event,
    previous: current(r)?.id,
  });
  const pdf = (c: Issued) => binary(base, "download", { id: c.id });
  async function run(task: () => Promise<string>, reload = false) {
    lock(true);
    tell("");
    stop.current = false;
    try {
      tell(await task());
    } catch (e) {
      tell((e as Error).message);
    } finally {
      if (reload) update();
      lock(false);
    }
  }
  async function batch(zip: boolean) {
    const rows = zip ? downloadList : pendingList;
    if (
      !confirm(
        (zip ? "Descargar " : "Emitir ") +
          rows.length +
          " certificados de " +
          kind +
          "?",
      )
    )
      return;
    await run(async () => {
      let count = 0,
        failed = 0,
        bytes = 0,
        part = 1,
        files: Record<string, Uint8Array> = {};
      const flush = async () => {
        const { zipSync } = await import("fflate");
        const file = zipSync(files, { level: 0 });
        download(
          new Blob([new Uint8Array(file)], { type: "application/zip" }),
          "Certificados-" + part++ + ".zip",
        );
        files = {};
        bytes = 0;
      };
      for (const row of rows) {
        if (stop.current) break;
        tell("Procesando " + (count + failed + 1) + " de " + rows.length);
        try {
          if (zip) {
            const c = current(row)!;
            const file = await pdf(c);
            files[c.code + ".pdf"] = new Uint8Array(await file.arrayBuffer());
            bytes += file.size;
            if (bytes > 24000000) await flush();
          } else
            await eventsApi(base + "/issue", "POST", issueBody(row, false));
          count++;
        } catch {
          failed++;
          if (failed >= 3) break;
        }
        if (rows.length > 1)
          await new Promise((resolve) => setTimeout(resolve, 650));
      }
      if (bytes) await flush();
      select([]);
      return (
        count +
        " de " +
        rows.length +
        (zip ? " descargados" : " emitidos") +
        " · " +
        failed +
        " errores. " +
        (failed ? "Revisa los pendientes antes de reintentar." : "")
      );
    }, !zip);
  }
  function issue(row: Person) {
    const exception = eligible(row)
      ? undefined
      : prompt(
          "Justifica la excepción de asistencia (mínimo 5 caracteres)",
        )?.trim();
    if (!eligible(row) && !exception) return;
    if (!confirm("¿Emitir certificado de " + kind + " para " + row.name + "?"))
      return;
    void run(async () => {
      await eventsApi(
        base + "/issue",
        "POST",
        issueBody(row, false, exception),
      );
      return "Certificado emitido";
    }, true);
  }
  function revoke(c: Issued) {
    const reason = prompt("Motivo de revocación (mínimo 5 caracteres)")?.trim();
    if (reason)
      void run(async () => {
        await eventsApi(base + "/revoke", "POST", { id: c.id, reason });
        return "Certificado revocado";
      }, true);
  }
  return (
    <Card className="form-block">
      <h2>
        {data.rows.filter(eligible).length} elegibles ·{" "}
        {data.rows.filter((r) => current(r) && !current(r)?.revokedAt).length}{" "}
        vigentes · {data.rows.filter(pending).length} pendientes
      </h2>
      <div className="form-tools">
        <label>
          Buscar participante
          <input
            placeholder="Nombre, inscripción o código"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label>
          Filtrar
          <select value={filter} onChange={(e) => choose(e.target.value)}>
            <option value="">Todos</option>
            <option value="pending">Pendientes</option>
            <option value="eligible">Elegibles</option>
            <option value="active">Vigentes</option>
            <option value="revoked">Revocados sin reemplazo</option>
          </select>
        </label>
        <button
          className="button"
          onClick={() => select(matches.map((r) => r.id))}
        >
          Seleccionar visibles
        </button>
        <button className="text-link" onClick={() => select([])}>
          Limpiar
        </button>
      </div>
      <div className="form-tools">
        <button
          className="button button-primary"
          disabled={busy || !pendingList.length}
          onClick={() => void batch(false)}
        >
          Emitir elegibles ({pendingList.length})
        </button>
        <button
          className="button"
          disabled={busy || !downloadList.length}
          onClick={() => void batch(true)}
        >
          Descargar ZIP ({downloadList.length})
        </button>
        {busy && (
          <button
            className="text-link"
            onClick={() => {
              stop.current = true;
            }}
          >
            Detener lote
          </button>
        )}
      </div>
      {!enabled && (
        <p>Solo puedes emitir en eventos publicados o finalizados.</p>
      )}
      {note && <strong role="status">{note}</strong>}
      {preview && <Preview file={preview} close={() => show(undefined)} />}
      {matches.map((r) => {
        const last = current(r);
        return (
          <article key={r.id} className="form-stack cert-record">
            <div className="form-tools">
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(r.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...selected, r.id]
                        : selected.filter((i) => i !== r.id),
                    )
                  }
                />{" "}
                {r.name} · {r.id.slice(0, 8)}
              </label>
              <span>
                {r.percent}% · {eligible(r) ? "Elegible" : "No elegible"} ·{" "}
                {last ? (last.revokedAt ? "Revocado" : "Vigente") : "Pendiente"}
              </span>
              {enabled && r.status === "CONFIRMED" && (
                <>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        show(await binary(base, "issue", issueBody(r, true)));
                        return "";
                      })
                    }
                  >
                    Vista previa
                  </button>
                  {(!last || last.revokedAt) && (
                    <button
                      className="button button-primary"
                      disabled={busy}
                      onClick={() => issue(r)}
                    >
                      {last
                        ? "Reexpedir"
                        : eligible(r)
                          ? "Emitir"
                          : "Emitir con excepción"}
                    </button>
                  )}
                </>
              )}
            </div>
            {r.certificates
              .filter((c) => c.kind === kind)
              .map((c) => (
                <div key={c.id}>
                  <p>
                    {c.revokedAt ? "Revocado" : "Vigente"} ·{" "}
                    {displayDate(
                      c.issuedAt,
                      catalog.events.find((e) => e.id === event)!.timezone,
                    )}{" "}
                    · v
                    {
                      catalog.templates.find((t) => t.id === c.templateId)
                        ?.revision
                    }{" "}
                    · {c.percent}% / {c.threshold}%{" "}
                    {c.exception && " · Excepción: " + c.exception}{" "}
                    {c.reason && " · Motivo: " + c.reason}
                  </p>
                  <div className="form-tools">
                    <a
                      className="text-link"
                      href={"/verificar#" + c.code}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Verificar {c.code.slice(0, 10)}…
                    </a>
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          download(await pdf(c), c.code + ".pdf");
                          return "PDF descargado";
                        })
                      }
                    >
                      Descargar PDF
                    </button>
                    {!c.revokedAt && catalog.revoke && (
                      <button
                        className="text-link"
                        disabled={busy}
                        onClick={() => revoke(c)}
                      >
                        Revocar
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </article>
        );
      })}
    </Card>
  );
}
function Preview({ file, close }: { file: Blob; close: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null),
    anchor = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const href = URL.createObjectURL(file);
    if (frame.current) frame.current.src = href;
    if (anchor.current) anchor.current.href = href;
    return () => URL.revokeObjectURL(href);
  }, [file]);
  return (
    <div className="form-stack">
      <div className="form-tools">
        <button className="button" onClick={close}>
          Cerrar vista previa
        </button>
        <a className="text-link" ref={anchor} target="_blank" rel="noreferrer">
          Abrir PDF de muestra
        </a>
      </div>
      {
        <iframe
          title="Vista previa del certificado"
          ref={frame}
          style={{ width: "100%", height: "65vh" }}
        />
      }
    </div>
  );
}
