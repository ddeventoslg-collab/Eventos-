import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import type { Definition } from "../../../api/src/modules/formSchema";
import { FormPreview } from "./FormPreview";
import { displayDate, eventsApi, modes } from "./eventData";
import { Card } from "../ui/Primitives";
import "./forms.css";
import "./registrations.css";

type PublicEvent = {
  organization: string;
  name: string;
  description: string | null;
  mode: keyof typeof modes;
  timezone: string;
  startsAt: string;
  endsAt: string;
  full: boolean;
  versionId: string;
  definition: Definition;
  consent: string;
};
export function RegistrationPortal() {
  const { slug } = useParams();
  return (
    <main className="form-page form-stack registration-portal">
      <span className="eyebrow">EventFlow QR · Inscripciones</span>
      <PublicForm
        key={slug}
        path={"/api/portal/" + encodeURIComponent(slug || "")}
      />
    </main>
  );
}
function PublicForm({ path }: { path: string }) {
  const [event, setEvent] = useState<PublicEvent>();
  const [failed, setFailed] = useState(false);
  const [receipt, setReceipt] = useState<{
    confirmation: string;
    id: string;
  }>();
  useEffect(() => {
    let live = true;
    eventsApi<PublicEvent>(path)
      .then((data) => {
        if (live) setEvent(data);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [path]);
  if (failed)
    return <h1>Las inscripciones no están disponibles en este momento.</h1>;
  if (!event) return <p>Cargando evento…</p>;
  return (
    <>
      <Card className="form-block">
        <strong>{event.organization}</strong>
        <h1>{event.name}</h1>
        <p>{event.description}</p>
        <strong>
          {modes[event.mode]} · {event.timezone}
        </strong>
        <p>
          {displayDate(event.startsAt, event.timezone)} —{" "}
          {displayDate(event.endsAt, event.timezone)}
        </p>
      </Card>
      {receipt ? (
        <Card className="form-block">
          <h2>Inscripción recibida</h2>
          <p role="status">{receipt.confirmation}</p>
          <small>Referencia · {receipt.id}</small>
        </Card>
      ) : event.full ? (
        <strong>Aforo completo</strong>
      ) : (
        <FormPreview
          data={event.definition}
          consent={event.consent}
          promotions
          save={async (person, promo) => {
            setReceipt(
              await eventsApi(path, "POST", {
                ...person,
                versionId: event.versionId,
                consent: true,
                promo,
              }),
            );
          }}
        />
      )}
    </>
  );
}
