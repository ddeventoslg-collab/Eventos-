import { useState } from "react";
import {
  type Field,
  type Definition,
} from "../../../api/src/modules/formSchema";
import { Card } from "../ui/Primitives";
function Answer({ q }: { q: Field }) {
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
            />
            {option}
          </label>
        ))}
      </fieldset>
    );
  if (type === "accept")
    return (
      <label>
        <input type="checkbox" required={required} name={id} />
        {title}
      </label>
    );
  const props = { name: id, required };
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
export function FormPreview({ data }: { data: Definition }) {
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
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const missing = data.fields.find(
            (q) => q.type === "multiple" && q.required && !values.has(q.id),
          );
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
          {data.welcome || "Vista previa"}
        </strong>
        <h2>{data.title}</h2>
        {data.description && <p>{data.description}</p>}
        {data.instructions && <p>{data.instructions}</p>}
        {data.fields.map((q) => (
          <Answer q={q} key={q.id} />
        ))}
        <small>
          * Obligatoria · Esta prueba no registra ni envía respuestas.
        </small>
        <button
          className="button"
          style={{ background: data.primary, color: dark ? "white" : "black" }}
        >
          {data.button}
        </button>
        {message && <strong role="status">{message}</strong>}
      </form>
    </Card>
  );
}
