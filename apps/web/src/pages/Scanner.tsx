import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ScanLine } from "lucide-react";
import { useOrganizations } from "../organizations/state";
import { Card } from "../ui/Primitives";
import { displayDate, eventsApi } from "./eventData";
import type { Option } from "./registrationModel";
import "./scanner.css";

type ScanOption = Option & {
  attendancePlan?: {
    mode: string;
    version: number;
    slots: { label: string; start: string; end: string }[];
  };
};
const accepted = (status?: string) =>
  ["VALID", "ENTERED", "EXITED", "RECORDED"].includes(status || "");
const messages = {
  ENTERED: "Entrada registrada",
  EXITED: "Salida registrada",
  RECORDED: "Asistencia registrada",
  STALE: "La configuración cambió. Recarga la página.",
  OUTSIDE: "Fuera del horario habilitado",
  NO_ENTRY: "Sin entrada previa",
  DUPLICATE: "Ya se registró esta marca",
  VALID: "Código válido",
  INVALID: "Código inválido",
  NOT_FOUND: "Participante no encontrado",
  OTHER_EVENT: "Código de otro evento",
  REVOKED: "Código revocado",
  CANCELLED: "Inscripción cancelada",
  REJECTED: "Inscripción rechazada",
  EVENT_CLOSED: "Evento finalizado o no disponible",
  EVENT_CANCELLED: "Evento cancelado",
};
type Result = { status: keyof typeof messages; name?: string };
async function decode(
  input: HTMLVideoElement | ImageBitmap,
  width: number,
  height: number,
) {
  const scale = Math.min(1, 1440 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx || !canvas.width || !canvas.height) return;
  ctx.drawImage(input, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { default: jsQR } = await import("jsqr");
  return jsQR(pixels.data, pixels.width, pixels.height)?.data;
}
export function Scanner() {
  const { active } = useOrganizations();
  return (
    <div className="page form-page form-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span />
            {active?.name}
          </div>
          <h1>Escáner QR</h1>
          <p>Elige si quieres verificar el código o registrar una marca.</p>
        </div>
      </div>
      {active && (
        <EventPicker
          key={active.id}
          base={"/api/organizations/" + active.id + "/qr"}
        />
      )}
    </div>
  );
}
function EventPicker({ base }: { base: string }) {
  const [events, setEvents] = useState<ScanOption[]>();
  const [failed, fail] = useState(false);
  const [event, select] = useState("");
  useEffect(() => {
    let live = true;
    eventsApi<{ events: Option[] }>(base + "/events")
      .then((r) => {
        if (live) setEvents(r.events);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [base]);
  if (failed)
    return (
      <p role="alert">
        No se pudo abrir el escáner. Revisa tu acceso de verificación QR.
      </p>
    );
  return (
    <>
      <label>
        Evento a verificar
        <select value={event} onChange={(e) => select(e.target.value)}>
          <option value="">Selecciona un evento</option>
          {events?.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {displayDate(e.startsAt, e.timezone)}
            </option>
          ))}
        </select>
      </label>
      {event ? (
        <ScanMode
          key={event}
          path={base + "/" + event + "/verify"}
          event={events!.find((e) => e.id === event)!}
        />
      ) : (
        <Card className="form-block">
          <ScanLine size={32} />
          <p>
            Elige un evento para leer un código con la cámara, una imagen o el
            identificador.
          </p>
        </Card>
      )}
    </>
  );
}
function ScanMode({ path, event }: { path: string; event: ScanOption }) {
  const [choice, choose] = useState("");
  const plan = event.attendancePlan;
  const [slot, direction] = choice.split("-");
  const payload =
    choice && plan
      ? JSON.stringify({ version: plan.version, slot: Number(slot), direction })
      : "";
  return (
    <>
      {plan && (
        <label>
          Acción del escáner
          <select value={choice} onChange={(e) => choose(e.target.value)}>
            <option value="">Solo verificar</option>
            {plan.slots.map((s, i) => (
              <optgroup
                key={i}
                label={
                  s.label +
                  " · " +
                  displayDate(s.start, event.timezone) +
                  " — " +
                  displayDate(s.end, event.timezone)
                }
              >
                <option value={i + "-IN"}>
                  {plan.mode === "PAIR" ? "Entrada" : "Registrar asistencia"} ·{" "}
                  {s.label}
                </option>
                {plan.mode === "PAIR" && (
                  <option value={i + "-OUT"}>Salida · {s.label}</option>
                )}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <Reader key={payload} path={path} payload={payload} />
    </>
  );
}
function Reader({ path, payload }: { path: string; payload: string }) {
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  const [sound, toggle] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const locked = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const [manual, write] = useState("");
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      audio.current?.pause();
      audio.current = null;
    },
    [],
  );
  const verify = useCallback(
    async (code: string) => {
      if (locked.current) return;
      locked.current = true;
      setBusy(true);
      report("");
      setResult(undefined);
      window.clearTimeout(timer.current);
      try {
        const response = await eventsApi<Result>(path, "POST", {
          mark: payload ? JSON.parse(payload) : undefined,
          code: /^EF1-[A-Za-z0-9_-]{43}$/.test(code.trim()) ? code.trim() : "",
        });
        setResult(response);
        timer.current = window.setTimeout(() => setResult(undefined), 10000);
        const player = audio.current;
        if (player) {
          player.src = accepted(response.status)
            ? "/qr-ok.wav"
            : "/qr-error.wav";
          void player.play().catch((reason: unknown) => {
            if (
              audio.current === player &&
              !(reason instanceof DOMException && reason.name === "AbortError")
            ) {
              audio.current = null;
              toggle(false);
            }
          });
        }
      } catch {
        report(
          "No se pudo verificar. Revisa tu conexión y permisos o espera un minuto.",
        );
      } finally {
        locked.current = false;
        setBusy(false);
      }
    },
    [path, payload],
  );
  async function read(file: File) {
    report("");
    setResult(undefined);
    if (
      file.size > 12000000 ||
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      report("Elige un PNG, JPEG o WebP de hasta 12 MB.");
      return;
    }
    try {
      const image = await createImageBitmap(file);
      try {
        const code = await decode(image, image.width, image.height);
        if (code) await verify(code);
        else report("No se detectó un código QR en la imagen.");
      } finally {
        image.close();
      }
    } catch {
      report("No se pudo leer la imagen.");
    }
  }
  return (
    <div className="reader-grid">
      <LiveCamera verify={verify} />
      <div className="form-stack">
        <Card
          className={
            "form-block qr-result " +
            (accepted(result?.status)
              ? "qr-ok"
              : result || error
                ? "qr-warning"
                : "")
          }
        >
          <div role="status" aria-live="polite">
            <h2>
              {busy
                ? "Verificando…"
                : error ||
                  (result ? messages[result.status] : "Esperando un código")}
            </h2>
            {result?.name && <strong>{result.name}</strong>}
          </div>
          <label>
            <input
              type="checkbox"
              checked={sound}
              onChange={(e) => {
                audio.current?.pause();
                audio.current = e.target.checked ? new Audio() : null;
                toggle(e.target.checked);
              }}
            />
            Alertas sonoras
          </label>
        </Card>
        <Card className="form-block">
          <label>
            Escanear imagen
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void read(file);
              }}
            />
          </label>
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void verify(manual);
              write("");
            }}
          >
            <label>
              Identificador QR
              <input
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={100}
                placeholder="EF1-…"
                value={manual}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <button className="button button-primary" disabled={busy}>
              {payload ? "Registrar marca" : "Verificar código"}
            </button>
          </form>
        </Card>
      </div>
    </div>
  );
}
function LiveCamera({ verify }: { verify: (code: string) => Promise<void> }) {
  const video = useRef<HTMLVideoElement>(null);
  const [enabled, start] = useState(false);
  const [devices, list] = useState<MediaDeviceInfo[]>([]);
  const [device, choose] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let live = true,
      stream: MediaStream | undefined,
      timeout: number | undefined,
      last = "";
    const stop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      window.clearTimeout(timeout);
    };
    const element = video.current!;
    async function tick() {
      if (!live) return;
      try {
        if (element.readyState >= 2) {
          const code = await decode(
            element,
            element.videoWidth,
            element.videoHeight,
          );
          if (live && code && code !== last) {
            last = code;
            await verify(code);
          }
          if (!code) last = "";
        }
        if (live) timeout = window.setTimeout(tick, 350);
      } catch {
        if (live) {
          setError("No se pudo procesar la cámara.");
          start(false);
        }
      }
    }
    async function connect() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: device
            ? { deviceId: { exact: device } }
            : { facingMode: { ideal: "environment" } },
        });
        if (!live) {
          stop();
          return;
        }
        element.srcObject = stream;
        await element.play();
        const cameras = await navigator.mediaDevices.enumerateDevices();
        if (live) {
          list(cameras.filter((c) => c.kind === "videoinput"));
          void tick();
        }
      } catch {
        if (live) {
          setError(
            "No se pudo usar la cámara. Revisa permisos y usa localhost o HTTPS. También puedes cargar una imagen.",
          );
          start(false);
        }
      }
    }
    void connect();
    return () => {
      live = false;
      stop();
      element.srcObject = null;
    };
  }, [enabled, device, verify]);
  return (
    <Card className="form-block camera-panel">
      <label>
        Cámara
        <select value={device} onChange={(e) => choose(e.target.value)}>
          <option value="">Automática · Preferir trasera</option>
          {devices.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || "Cámara " + (i + 1)}
            </option>
          ))}
        </select>
      </label>
      <div className="qr-frame">
        {enabled ? (
          <video ref={video} muted playsInline />
        ) : (
          <Camera size={50} />
        )}
      </div>
      <button
        className="button button-primary"
        onClick={() => {
          setError("");
          start(!enabled);
        }}
      >
        {enabled ? "Detener cámara" : "Iniciar cámara"}
      </button>
      <p>
        Centra el QR y retíralo antes del siguiente. Las imágenes se leen en
        este dispositivo.
      </p>
      {error && <p role="alert">{error}</p>}
    </Card>
  );
}
