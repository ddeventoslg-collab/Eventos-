import { useState, useRef } from "react";
import { QrCode, Undo2, Redo2, Layers } from "lucide-react";
import {
  designSchema,
  variables,
  type Layer,
  type Design,
} from "../../../api/src/modules/certificateDesign";
import { Card } from "../ui/Primitives";
import { eventsApi } from "./eventData";
import { text, type Template } from "./certificateDefaults";
async function read(file: File) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 2200000
  )
    throw Error("Usa PNG, JPG o WebP de hasta 2,2 MB.");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}
const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(x, max));
export function Editor({
  initial,
  base,
  fields,
  onSave,
}: {
  initial: Template;
  base: string;
  fields: { id: string; label: string }[];
  onSave: (id: string) => void;
}) {
  const [d, change] = useState(initial.design),
    [name, rename] = useState(initial.title),
    [index, select] = useState(0),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [undo, past] = useState<Design[]>([]),
    [redo, future] = useState<Design[]>([]);
  const board = useRef<HTMLDivElement>(null);
  const selected = d.layers[index];
  function remember() {
    past([...undo.slice(-39), d]);
    future([]);
  }
  function update(p: Partial<Design>) {
    remember();
    change({ ...d, ...p });
    fail("");
  }
  function patch(i: number, p: Partial<Layer>, moving = false) {
    const layers = d.layers.map((l, n) => (n === i ? { ...l, ...p } : l));
    if (moving) change({ ...d, layers });
    else update({ layers });
  }
  function drag(e: React.PointerEvent, i: number) {
    e.preventDefault();
    select(i);
    const l = d.layers[i]!,
      rect = board.current!.getBoundingClientRect(),
      resize = (e.target as HTMLElement).tagName === "I";
    const x = e.clientX,
      y = e.clientY;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    let started = false;
    target.onpointermove = (ev) => {
      if (!started) {
        remember();
        started = true;
      }
      const dx = (100 * (ev.clientX - x)) / rect.width,
        dy = (100 * (ev.clientY - y)) / rect.height;
      patch(
        i,
        resize
          ? {
              w: clamp(l.w + dx, 2, 100 - l.x),
              h: clamp(l.h + dy, 2, 100 - l.y),
            }
          : {
              x: clamp(l.x + dx, 0, 100 - l.w),
              y: clamp(l.y + dy, 0, 100 - l.h),
            },
        true,
      );
    };
    target.onlostpointercapture = () => {
      target.onpointermove = null;
    };
  }
  function add(layer: Layer) {
    select(d.layers.length);
    update({ layers: [...d.layers, layer] });
  }
  function move(delta: number) {
    const layers = d.layers.slice();
    layers.splice(index, 1);
    layers.splice(index + delta, 0, selected!);
    select(index + delta);
    update({ layers });
  }
  async function save(copy = false) {
    wait(true);
    fail("");
    try {
      if (!name.trim() || !designSchema.safeParse(d).success)
        throw Error(
          "Revisa el título, las dimensiones y la variable {{nombre}}.",
        );
      if (new TextEncoder().encode(JSON.stringify(d)).length > 3980000)
        throw Error("Reduce las imágenes a menos de 4 MB en total.");
      const { id } = await eventsApi<{ id: string }>(
        base + "/template",
        "POST",
        {
          title: copy ? name.slice(0, 111) + " · copia" : name,
          revision: copy ? 0 : initial.revision,
          series: copy ? undefined : initial.series,
          design: d,
        },
      );
      onSave(id);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const vertical = d.width < d.height;
  const upload = (type: Layer["type"] | "Fondo") => (
    <label className="button cert-upload" key={type}>
      + {type}
      <input
        aria-label={"Subir " + type}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const src = await read(file);
            if (type === "Fondo") update({ background: src });
            else add({ ...text("", 25, 14), src, type, x: 35, w: 30, h: 25 });
          } catch (e) {
            fail((e as Error).message);
          }
        }}
      />
    </label>
  );
  return (
    <div className="form-stack">
      <div className="form-tools">
        <label>
          Nombre de plantilla
          <input
            maxLength={120}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <button
          className="button"
          disabled={busy}
          onClick={() => void save(true)}
        >
          Duplicar
        </button>
        <button
          className="button button-primary"
          disabled={busy}
          onClick={() => void save()}
        >
          Guardar plantilla
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="cert-grid">
        <div className="form-stack">
          <div className="form-tools">
            <button
              className="button"
              aria-label="Deshacer"
              disabled={!undo.length}
              onClick={() => {
                future([...redo, d]);
                past(undo.slice(0, -1));
                change(undo.at(-1)!);
                select(0);
              }}
            >
              <Undo2 size={17} />
            </button>
            <button
              className="button"
              aria-label="Rehacer"
              disabled={!redo.length}
              onClick={() => {
                past([...undo, d]);
                future(redo.slice(0, -1));
                change(redo.at(-1)!);
                select(0);
              }}
            >
              <Redo2 size={17} />
            </button>
            <button
              className="button"
              onClick={() => add(text("Nuevo texto", 38, 17))}
            >
              + Texto
            </button>
            {upload("Imagen")}
            {upload("Logo")}
            {upload("Firma")}
            {upload("Fondo")}
            {d.background && (
              <button
                className="text-link"
                onClick={() => update({ background: "" })}
              >
                Quitar fondo
              </button>
            )}
          </div>
          <div className="cert-mat">
            <div
              className="cert-sheet"
              style={{ maxWidth: vertical ? "490px" : "100%" }}
            >
              <div
                className="cert-board"
                ref={board}
                style={{
                  aspectRatio: d.width + "/" + (d.height - 24),
                  backgroundImage: d.background
                    ? "url(" + d.background + ")"
                    : undefined,
                }}
              >
                {d.layers.map((l, i) => (
                  <div
                    key={i}
                    className={"cert-layer " + (i === index ? "chosen" : "")}
                    onPointerDown={(e) => drag(e, i)}
                    style={{
                      left: l.x + "%",
                      top: l.y + "%",
                      width: l.w + "%",
                      height: l.h + "%",
                      fontFamily:
                        l.font === "Times"
                          ? "Times New Roman"
                          : l.font === "Helvetica"
                            ? "Arial"
                            : "Courier New",
                      fontSize: ((l.size * 25.4) / 72 / d.width) * 100 + "cqw",
                      textAlign: l.align,
                      fontWeight: l.bold ? 700 : 400,
                      color: l.color,
                    }}
                  >
                    {l.src ? (
                      <img draggable={false} alt={l.type} src={l.src} />
                    ) : (
                      <span>{l.text}</span>
                    )}
                    {i === index && <i />}
                  </div>
                ))}
              </div>
              <div
                className="cert-foot"
                style={{ aspectRatio: d.width + "/24" }}
              >
                <span>EventFlow QR · Código y enlace de verificación</span>
                <QrCode />
              </div>
            </div>
          </div>
          <p>
            Arrastra el elemento o su esquina. La franja de verificación ocupa
            24 mm. El PDF ajusta las líneas al espacio disponible. Para
            verificar el resultado exacto, guarda y abre la vista previa de un
            participante.
          </p>
          <div className="form-tools">
            <button
              className="button"
              onClick={() =>
                update({
                  width: vertical ? 210 : 297,
                  height: vertical ? 297 : 210,
                })
              }
            >
              A4
            </button>
            <button
              className="button"
              onClick={() =>
                update({
                  width: vertical ? 215.9 : 279.4,
                  height: vertical ? 279.4 : 215.9,
                })
              }
            >
              Carta
            </button>
            <button
              className="button"
              onClick={() => update({ width: d.height, height: d.width })}
            >
              {vertical ? "Cambiar a horizontal" : "Cambiar a vertical"}
            </button>
            {(["width", "height"] as const).map((k) => (
              <label key={k}>
                {k === "width" ? "Ancho" : "Alto"} (mm)
                <input
                  type="number"
                  min={100}
                  max={600}
                  step=".1"
                  key={d[k]}
                  defaultValue={d[k]}
                  onBlur={(e) => {
                    const n = clamp(+e.target.value, 100, 600);
                    e.target.value = String(n);
                    if (n !== d[k]) update({ [k]: n });
                  }}
                />
              </label>
            ))}
          </div>
        </div>
        <Card className="form-block">
          <label>
            <Layers size={16} /> Capas · última al frente
            <select value={index} onChange={(e) => select(+e.target.value)}>
              {d.layers.map((l, i) => (
                <option key={i} value={i}>
                  {i + 1} · {l.text.slice(0, 24) || l.type}
                </option>
              ))}
            </select>
          </label>
          {selected && (
            <>
              <div className="form-tools">
                <button
                  className="text-link"
                  disabled={!index}
                  onClick={() => move(-1)}
                >
                  Atrás
                </button>
                <button
                  className="text-link"
                  disabled={index === d.layers.length - 1}
                  onClick={() => move(1)}
                >
                  Adelante
                </button>
                <button
                  className="text-link"
                  onClick={() => {
                    select(0);
                    update({ layers: d.layers.filter((_, i) => i !== index) });
                  }}
                >
                  Eliminar
                </button>
              </div>
              {selected.type === "Texto" && (
                <>
                  <label>
                    Contenido
                    <textarea
                      rows={3}
                      maxLength={1600}
                      value={selected.text}
                      onChange={(e) => patch(index, { text: e.target.value })}
                    />
                  </label>
                  <label>
                    Insertar variable
                    <select
                      value=""
                      onChange={(e) =>
                        patch(index, {
                          text: selected.text + "{{" + e.target.value + "}}",
                        })
                      }
                    >
                      <option value="" disabled>
                        Elige un campo
                      </option>
                      {variables.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                      {fields.map((f) => (
                        <option key={f.id} value={"campo:" + f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="cert-pair">
                    <label>
                      Fuente
                      <select
                        value={selected.font}
                        onChange={(e) =>
                          patch(index, {
                            font: e.target.value as Layer["font"],
                          })
                        }
                      >
                        {["Helvetica", "Times", "Courier"].map((f) => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Puntos
                      <input
                        type="number"
                        min={5}
                        max={160}
                        value={selected.size}
                        onChange={(e) =>
                          patch(index, { size: +e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Alineación
                      <select
                        value={selected.align}
                        onChange={(e) =>
                          patch(index, {
                            align: e.target.value as Layer["align"],
                          })
                        }
                      >
                        <option value="left">Izquierda</option>
                        <option value="center">Centro</option>
                        <option value="right">Derecha</option>
                      </select>
                    </label>
                    <label>
                      Color
                      <input
                        type="color"
                        value={selected.color}
                        onChange={(e) =>
                          patch(index, { color: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.bold}
                      onChange={(e) => patch(index, { bold: e.target.checked })}
                    />{" "}
                    Negrita
                  </label>
                </>
              )}
              <div className="cert-pair">
                {(["x", "y", "w", "h"] as const).map((k) => (
                  <label key={k}>
                    {{ x: "X", y: "Y", w: "Ancho", h: "Alto" }[k]} (%)
                    <input
                      type="number"
                      step="0.1"
                      value={+selected[k].toFixed(2)}
                      onChange={(e) =>
                        patch(index, {
                          [k]: clamp(
                            +e.target.value,
                            k === "x" || k === "y" ? 0 : 2,
                            100 -
                              selected[
                                ({ x: "w", y: "h", w: "x", h: "y" } as const)[k]
                              ],
                          ),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
