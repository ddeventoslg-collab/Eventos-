import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { FileText, Plus } from "lucide-react";
import { useOrganizations, type Organization } from "../organizations/state";
import { Badge, Card, EmptyState } from "../ui/Primitives";
import { eventsApi, displayDate } from "./eventData";
import {
  definition,
  publishable,
  type Definition,
} from "../../../api/src/modules/formSchema";
import { Settings, Questions } from "./FormEditor";
import { FormPreview } from "./FormPreview";
import "./forms.css";

type Summary = {
  id: string;
  title: string;
  eventId: string;
  revision: number;
  published: number;
};
type Version = { number: number; revision: number; createdAt: string };
type Detail = Summary & { draft: Definition; versions: Version[] };
type EventOption = {
  id: string;
  name: string;
  status: string;
  startsAt: string | null;
};
type Index = { forms: Summary[]; events: EventOption[] };
const base = "/app/formularios";
const open = (event?: EventOption) =>
  event && ["DRAFT", "PUBLISHED"].includes(event.status);
function eventName(e: EventOption, zone: string) {
  return e.name + " · " + displayDate(e.startsAt, zone);
}
export function Forms() {
  const { active } = useOrganizations();
  const { formId } = useParams();
  const [query] = useSearchParams();
  const eventId = query.get("evento") || "";
  return active ? (
    <Library
      key={[active.id, formId, eventId].join("/")}
      org={active}
      id={formId}
      eventId={eventId}
    />
  ) : (
    <h1>Selecciona una organización</h1>
  );
}
function Library({
  org,
  id,
  eventId,
}: {
  org: Organization;
  id?: string;
  eventId: string;
}) {
  const url = "/api/organizations/" + encodeURIComponent(org.id) + "/forms";
  const [index, setIndex] = useState<Index>();
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState(false);
  const [selected, select] = useState(eventId);
  useEffect(() => {
    let live = true;
    Promise.all([
      eventsApi<Index>(url),
      id && id !== "nuevo"
        ? eventsApi<Detail>(url + "/" + encodeURIComponent(id))
        : undefined,
    ])
      .then(([list, item]) => {
        if (live) {
          setDetail(item);
          setIndex(list);
        }
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [url, id]);
  const event = index?.events.find(
    (e) => e.id === (detail?.eventId || selected),
  );
  const forms = index?.forms.filter((f) => !selected || f.eventId === selected);
  return (
    <div className="page form-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span />
            {org.name}
          </div>
          <h1>{id ? "Constructor de formularios" : "Formularios"}</h1>
        </div>
        {id && (
          <Link className="text-link" to={base}>
            Mis formularios
          </Link>
        )}
      </div>
      {error ? (
        <p role="alert">
          No se pudo acceder. Comprueba tu conexión y los permisos de
          formularios y eventos.
        </p>
      ) : !index ? (
        <p>Cargando…</p>
      ) : id ? (
        event ? (
          <Builder org={org} url={url} event={event} detail={detail} />
        ) : (
          <Link className="text-link" to={base}>
            Selecciona un evento para empezar
          </Link>
        )
      ) : (
        <>
          <Card className="form-block">
            <div className="form-tools">
              <label>
                Evento
                <select
                  value={selected}
                  onChange={(e) => select(e.target.value)}
                >
                  <option value="">Todos los eventos</option>
                  {index.events.map((e) => (
                    <option value={e.id} key={e.id}>
                      {eventName(e, org.timezone)}
                      {open(e) ? "" : " · Cerrado"}
                    </option>
                  ))}
                </select>
              </label>
              {open(event) ? (
                <Link
                  className="button button-primary"
                  to={base + "/nuevo?evento=" + selected}
                >
                  <Plus size={16} />
                  Crear formulario
                </Link>
              ) : (
                <Link className="text-link" to="/app/eventos/nuevo">
                  Crear evento
                </Link>
              )}
            </div>
            <p>
              Elige un evento en borrador o publicado para crear un formulario.
            </p>
          </Card>
          {forms?.length ? (
            <Card>
              {forms.map((form) => (
                <Link
                  key={form.id}
                  className="form-tools form-line"
                  to={base + "/" + form.id}
                >
                  <FileText size={20} />
                  <div>
                    <strong>{form.title}</strong>
                    <p>
                      {index.events.find((e) => e.id === form.eventId)?.name}
                    </p>
                  </div>
                  <Badge tone={form.published ? "success" : "neutral"}>
                    {form.published
                      ? "Publicación v" + form.published
                      : "Borrador"}
                  </Badge>
                </Link>
              ))}
            </Card>
          ) : (
            <EmptyState
              title="Sin formularios"
              description="Los formularios guardados aparecerán aquí."
              icon={FileText}
            />
          )}
        </>
      )}
    </div>
  );
}
function Builder({
  org,
  url,
  event,
  detail,
}: {
  org: Organization;
  url: string;
  event: EventOption;
  detail?: Detail;
}) {
  const navigate = useNavigate();
  const [data, setData] = useState<Definition>(
    detail?.draft ?? {
      title: event.name,
      description: "",
      instructions: "",
      welcome: "",
      confirmation: "Gracias por tu respuesta.",
      button: "Enviar",
      primary: org.primaryColor || "#3859dd",
      accent: "#8155ce",
      logo: org.logo || "",
      header: "",
      fields: [],
    },
  );
  const [saved, setSaved] = useState(detail);
  const [dirty, setDirty] = useState(!detail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{
    definition: Definition;
    number?: number;
  }>();
  const editable = open(event);
  const path = saved ? url + "/" + saved.id : url;
  function patch(changes: Partial<Definition>) {
    setData((old) => ({ ...old, ...changes }));
    setDirty(true);
    setError("");
  }
  async function act(action: "save" | "publish" | "preview" | number) {
    setError("");
    const result = (action === "publish" ? publishable : definition).safeParse(
      data,
    );
    if (typeof action !== "number" && !result.success) {
      const issue = result.error.issues[0]!;
      setError(
        (issue.path[0] === "fields" && typeof issue.path[1] === "number"
          ? "Elemento " + (issue.path[1] + 1) + ". "
          : "") +
          (issue.message.startsWith("Too")
            ? "Revisa la longitud de los textos y las opciones."
            : issue.message),
      );
      return;
    }
    if (action === "preview") {
      setPreview({ definition: result.data! });
      return;
    }
    if (
      action === "publish" &&
      !window.confirm("¿Publicar una versión permanente de este formulario?")
    )
      return;
    setBusy(true);
    try {
      if (typeof action === "number") {
        setPreview(await eventsApi(path + "/versions/" + action));
        return;
      }
      if (action === "publish" && saved) {
        await eventsApi(path + "/publish", "POST", {
          revision: saved.revision,
          confirm: true,
        });
      } else {
        const item = await eventsApi<Summary>(
          path,
          saved ? "PUT" : "POST",
          saved
            ? { draft: data, revision: saved.revision }
            : { draft: data, eventId: event.id },
        );
        if (!saved) {
          navigate(base + "/" + item.id, { replace: true });
          return;
        }
      }
      const current = await eventsApi<Detail>(path);
      setSaved(current);
      setData(current.draft);
      setDirty(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo completar la operación.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="form-stack">
      <strong>{eventName(event, org.timezone)}</strong>
      <div className="form-tools">
        {preview ? (
          <>
            <Badge tone="accent">
              {preview.number ? "Versión " + preview.number : "Vista previa"}
            </Badge>
            <button className="text-link" onClick={() => setPreview(undefined)}>
              Volver al constructor
            </button>
          </>
        ) : (
          <>
            <Badge tone={dirty ? "neutral" : "success"}>
              {dirty ? "Cambios sin guardar" : "Borrador guardado"}
            </Badge>
            <button
              className="text-link"
              disabled={busy}
              onClick={() => act("preview")}
            >
              Vista previa
            </button>
            {editable && (
              <>
                <button
                  className="button button-secondary"
                  disabled={!dirty || busy}
                  onClick={() => act("save")}
                >
                  Guardar borrador
                </button>
                <button
                  className="button button-primary"
                  disabled={
                    busy ||
                    dirty ||
                    !saved ||
                    saved.versions.some((v) => v.revision === saved.revision)
                  }
                  onClick={() => act("publish")}
                >
                  Publicar versión
                </button>
              </>
            )}
          </>
        )}
      </div>
      {!editable && <p>Evento cerrado. Solo consulta.</p>}
      {error && <p role="alert">{error}</p>}
      {preview ? (
        <FormPreview data={preview.definition} />
      ) : (
        <>
          {saved && saved.versions.length > 0 && (
            <div className="form-tools">
              <strong>Publicaciones</strong>
              {saved.versions.map((v) => (
                <button
                  key={v.number}
                  disabled={busy}
                  className="text-link"
                  onClick={() => act(v.number)}
                >
                  Versión {v.number} · {displayDate(v.createdAt, org.timezone)}
                </button>
              ))}
            </div>
          )}
          <fieldset disabled={busy || !editable} className="form-columns">
            <Settings data={data} patch={patch} logo={org.logo} />
            <Questions
              items={data.fields}
              change={(fields) => patch({ fields })}
            />
          </fieldset>
        </>
      )}
    </div>
  );
}
