import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, Trash2, Plus } from "lucide-react";
import {
  choices,
  decorative,
  types,
  type Kind,
  type Field,
  type Definition,
} from "../../../api/src/modules/formSchema";
import { Card, Badge } from "../ui/Primitives";

function TypeSelect({
  value,
  change,
  label,
}: {
  value: Kind;
  change: (k: Kind) => void;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change(e.target.value as Kind)}
    >
      {Object.entries(types).map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  );
}
function initial(type: Kind): Field {
  return {
    type,
    id: crypto.randomUUID(),
    required: false,
    label: "",
    options: choices(type) ? ["Opción 1", "Opción 2"] : [],
  };
}
export function Questions({
  items,
  change,
}: {
  items: Field[];
  change: (items: Field[]) => void;
}) {
  const [kind, setKind] = useState<Kind>("text");
  function move(i: number, delta: number) {
    const next = [...items];
    next.splice(i + delta, 0, ...next.splice(i, 1));
    change(next);
  }
  return (
    <div className="form-stack">
      <h2>Preguntas · {items.length}</h2>
      {items.map((q, i) => {
        const patch = (value: Partial<Field>) =>
          change(
            items.map((item) =>
              item.id === q.id ? { ...item, ...value } : item,
            ),
          );
        return (
          <Card key={q.id} className="form-block">
            <div className="form-tools">
              <Badge tone="accent">{i + 1}</Badge>
              <TypeSelect
                value={q.type}
                label={"Tipo " + (i + 1)}
                change={(type) =>
                  patch({
                    type,
                    required: decorative(type) ? false : q.required,
                    options:
                      choices(q.type) && choices(type)
                        ? q.options
                        : initial(type).options,
                  })
                }
              />
            </div>
            {q.type === "divider" ? (
              <hr />
            ) : (
              <label>
                {q.type === "heading" ? "Título de sección" : "Enunciado"}
                <input
                  value={q.label}
                  maxLength={300}
                  placeholder="Escribe aquí…"
                  onChange={(e) => patch({ label: e.target.value })}
                />
              </label>
            )}
            {choices(q.type) && (
              <label>
                Opciones · una por línea
                <textarea
                  rows={4}
                  value={q.options.join("\n")}
                  onChange={(e) =>
                    patch({ options: e.target.value.split("\n") })
                  }
                />
              </label>
            )}
            <div className="form-tools">
              {!decorative(q.type) && (
                <label>
                  <input
                    type="checkbox"
                    checked={q.required}
                    onChange={(e) => patch({ required: e.target.checked })}
                  />
                  Obligatoria
                </label>
              )}
              <button
                aria-label="Subir"
                title="Subir"
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </button>
              <button
                aria-label="Bajar"
                title="Bajar"
                disabled={i === items.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </button>
              <button
                aria-label="Duplicar"
                title="Duplicar"
                disabled={items.length >= 100}
                onClick={() =>
                  change([
                    ...items.slice(0, i + 1),
                    { ...q, id: crypto.randomUUID() },
                    ...items.slice(i + 1),
                  ])
                }
              >
                <Copy />
              </button>
              <button
                aria-label="Eliminar"
                title="Eliminar"
                onClick={() => {
                  if (window.confirm("¿Quitar este elemento del borrador?"))
                    change(items.filter((item) => item.id !== q.id));
                }}
              >
                <Trash2 />
              </button>
            </div>
          </Card>
        );
      })}
      <Card className="form-block">
        <div className="form-tools">
          <TypeSelect label="Nuevo tipo" value={kind} change={setKind} />
          <button
            className="button button-primary"
            disabled={items.length >= 100}
            onClick={() => change([...items, initial(kind)])}
          >
            <Plus size={16} />
            Añadir elemento
          </button>
        </div>
      </Card>
    </div>
  );
}
function ImagePicker({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (s: string) => void;
}) {
  const [error, setError] = useState("");
  return (
    <div>
      <label>
        {label}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            e.target.value = "";
            if (
              file.size > 295000 ||
              !["image/jpeg", "image/png", "image/webp"].includes(file.type)
            ) {
              setError("Usa PNG, JPEG o WebP de hasta 295 KB.");
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              setError("");
              change(String(reader.result));
            };
            reader.onerror = () => setError("No se pudo leer el archivo.");
            reader.readAsDataURL(file);
          }}
        />
      </label>
      {error && <span role="alert">{error}</span>}
      {value && (
        <div className="form-tools">
          <img className="form-logo" src={value} alt={label} />
          <button className="text-link" onClick={() => change("")}>
            Quitar imagen
          </button>
        </div>
      )}
    </div>
  );
}
export function Settings({
  data,
  patch,
  logo,
}: {
  data: Definition;
  patch: (v: Partial<Definition>) => void;
  logo: string | null;
}) {
  return (
    <Card className="form-block">
      <h2>Contenido y diseño</h2>
      <label>
        Título del formulario
        <input
          maxLength={160}
          value={data.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      <label>
        Descripción
        <textarea
          maxLength={2000}
          value={data.description}
          onChange={(e) => patch({ description: e.target.value })}
        />
      </label>
      <label>
        Instrucciones
        <textarea
          maxLength={2000}
          value={data.instructions}
          onChange={(e) => patch({ instructions: e.target.value })}
        />
      </label>
      <label>
        Mensaje de bienvenida
        <input
          maxLength={500}
          value={data.welcome}
          onChange={(e) => patch({ welcome: e.target.value })}
        />
      </label>
      <label>
        Mensaje de confirmación
        <textarea
          maxLength={500}
          value={data.confirmation}
          onChange={(e) => patch({ confirmation: e.target.value })}
        />
      </label>
      <label>
        Texto del botón de envío
        <input
          maxLength={60}
          value={data.button}
          onChange={(e) => patch({ button: e.target.value })}
        />
      </label>
      <div className="form-tools">
        <label>
          Principal
          <input
            type="color"
            value={data.primary}
            onChange={(e) => patch({ primary: e.target.value })}
          />
        </label>
        <label>
          Acento
          <input
            type="color"
            value={data.accent}
            onChange={(e) => patch({ accent: e.target.value })}
          />
        </label>
      </div>
      <ImagePicker
        label="Logotipo"
        value={data.logo}
        change={(value) => patch({ logo: value })}
      />
      {logo && (
        <button className="text-link" onClick={() => patch({ logo })}>
          Usar logotipo de la organización
        </button>
      )}
      <ImagePicker
        label="Imagen de encabezado"
        value={data.header}
        change={(value) => patch({ header: value })}
      />
      <small>
        PNG, JPEG o WebP. Hasta 295 KB por archivo y 410 KB para el formulario
        codificado.
      </small>
    </Card>
  );
}
