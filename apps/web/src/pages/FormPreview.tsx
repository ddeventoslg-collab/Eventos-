import { useState } from "react";
import {
  type Field,
  type Definition,
} from "../../../api/src/modules/formSchema";
import { Card } from "../ui/Primitives";
import {
  participant,
  validateAnswers,
  type Person,
} from "../../../api/src/modules/registrationData";
function Answer({ q, values = [] }: { q: Field; values?: string[] }) {
  const { type, required, label, id, options } = q;
  const title = label + (required ? " *" : "");
  if (type === "heading") return <h2>{label}</h2>;
  if (type === "divider") return <hr />;
  if (type === "radio" || type === "multiple")
    return (
      <fieldset>
        <legend>{title}</legend>
        {options.map((option, i) => (
          <label key={i}>
            <input
              type={type === "radio" ? "radio" : "checkbox"}
              name={id}
              required={required && type === "radio"}
              value={option}
              defaultChecked={values.includes(option)}
            />
            {option}
          </label>
        ))}
      </fieldset>
    );
  if (type === "accept")
    return (
      <label>
        <input
          type="checkbox"
          required={required}
          name={id}
          defaultChecked={values.includes("on")}
        />
        {title}
      </label>
    );
  const props = { name: id, required, defaultValue: values[0] ?? "" };
  return (
    <label>
      {title}
      {type === "long" ? (
        <textarea {...props} rows={4} maxLength={4000} />
      ) : type === "select" ? (
        <select {...props}>
          <option value="">Elige una opción</option>
          {options.map((o, i) => (
            <option key={i}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          {...props}
          type={type === "identity" ? "text" : type}
          step={type === "number" ? "any" : undefined}
          maxLength={type === "identity" ? 30 : 250}
          pattern={
            type === "tel"
              ? "[+0-9 ]{7,24}"
              : type === "identity"
                ? "[a-zA-Z0-9]{3,30}"
                : undefined
          }
          title={
            type === "tel"
              ? "Usa entre 7 y 24 caracteres con dígitos, espacios o +"
              : type === "identity"
                ? "Usa entre 3 y 30 letras o números"
                : undefined
          }
        />
      )}
    </label>
  );
}
export function FormPreview({
  data,
  save,
  person,
  consent,
  action,
  promotions,
}: {
  data: Definition;
  save?: (person: Person, promo?: boolean) => Promise<void>;
  promotions?: boolean;
  person?: Person;
  consent?: string;
  action?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const rgb = data.primary
    .slice(1)
    .match(/../g)!
    .map((v) => parseInt(v, 16));
  const dark = rgb[0]! * 299 + rgb[1]! * 587 + rgb[2]! * 114 < 145000;
  return (
    <Card className="form-preview">
      {data.header && (
        <img className="form-banner" src={data.header} alt="Encabezado" />
      )}
      <form
        style={{
          borderTop: "6px solid " + data.primary,
          accentColor: data.accent,
        }}
        onChange={() => setMessage("")}
        onSubmit={async (e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const missing = data.fields.find(
            (q) => q.type === "multiple" && q.required && !values.has(q.id),
          );
          if (save && !missing) {
            const answers = Object.fromEntries(
              data.fields
                .map((q) => [
                  q.id,
                  values
                    .getAll(q.id)
                    .map(String)
                    .filter((s) => s.trim()),
                ])
                .filter(([, v]) => v?.length),
            );
            const parsed = participant.safeParse({
              name: values.get("contactName"),
              email: values.get("contactEmail"),
              answers,
            });
            if (
              !parsed.success ||
              !validateAnswers(data, parsed.data.answers)
            ) {
              setMessage(
                "Revisa los datos de contacto, el teléfono y las respuestas.",
              );
              return;
            }
            setBusy(true);
            try {
              await save(parsed.data, values.has("promo"));
            } catch (err) {
              setMessage(
                err instanceof Error ? err.message : "No se pudo guardar.",
              );
            } finally {
              setBusy(false);
            }
            return;
          }
          setMessage(
            missing
              ? "Elige al menos una opción en «" + missing.label + "»."
              : data.confirmation,
          );
        }}
      >
        {data.logo && (
          <img
            className="form-logo"
            src={data.logo}
            alt="Logotipo de la organización"
          />
        )}
        <strong
          style={{ borderLeft: "4px solid " + data.accent, paddingLeft: 12 }}
        >
          {data.welcome || (save ? "Inscripción" : "Vista previa")}
        </strong>
        <h2>{data.title}</h2>
        {data.description && <p>{data.description}</p>}
        {data.instructions && <p>{data.instructions}</p>}
        {save && (
          <>
            <label>
              Nombre del participante *
              <input
                required
                minLength={2}
                maxLength={160}
                name="contactName"
                defaultValue={person?.name}
              />
            </label>
            <label>
              Correo de contacto *
              <input
                required
                type="email"
                maxLength={191}
                name="contactEmail"
                defaultValue={person?.email}
              />
            </label>
          </>
        )}
        {data.fields.map((q) => (
          <Answer q={q} key={q.id} values={person?.answers[q.id]} />
        ))}
        {promotions && (
          <label>
            <input type="checkbox" name="promo" /> Deseo recibir promociones del
            organizador sobre este evento. Puedo darme de baja en cada mensaje.
          </label>
        )}
        {consent && (
          <label>
            <input type="checkbox" required />
            {consent} *
          </label>
        )}
        <small>
          {save
            ? "* Campo obligatorio"
            : "* Obligatoria · Esta prueba no registra ni envía respuestas."}
        </small>
        <button
          className="button"
          disabled={busy}
          style={{ background: data.primary, color: dark ? "white" : "black" }}
        >
          {busy ? "Guardando…" : action || data.button}
        </button>
        {message && <strong role="status">{message}</strong>}
      </form>
    </Card>
  );
}
