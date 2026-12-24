import { useEffect, useState } from "react";
import { eventsApi } from "./eventData";

type Pass = { id: string; registrationId: string; code: string };
async function png(code: string) {
  const qr = await import("qrcode");
  return qr.toDataURL(code, {
    width: 512,
    margin: 4,
    errorCorrectionLevel: "M",
  });
}
function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}
export function ParticipantPass({ path }: { path: string }) {
  const [pass, set] = useState<Pass | null>();
  const [image, show] = useState("");
  const [busy, lock] = useState(false);
  const [error, report] = useState("");
  useEffect(() => {
    let live = true;
    eventsApi<{ pass: Pass | null }>(path, "POST", { operation: "view" })
      .then(async (result) => {
        const url = result.pass ? await png(result.pass.code) : "";
        if (live) {
          set(result.pass);
          show(url);
        }
      })
      .catch(() => {
        if (live)
          report(
            "No se pudo consultar el QR. Verifica que el evento esté vigente.",
          );
      });
    return () => {
      live = false;
    };
  }, [path]);
  async function run(operation: string) {
    if (
      ["regenerate", "revoke"].includes(operation) &&
      !confirm("¿Invalidar el código actual de forma permanente?")
    )
      return;
    lock(true);
    report("");
    try {
      const result = await eventsApi<{ pass: Pass | null }>(path, "POST", {
        operation,
        previous: pass?.id ?? null,
      });
      if (operation === "download" && result.pass) {
        download(
          await png(result.pass.code),
          "QR-" + result.pass.registrationId + ".png",
        );
        return;
      }
      set(result.pass);
      show(result.pass ? await png(result.pass.code) : "");
    } catch {
      set(undefined);
      show("");
      report("No se pudo completar la operación. Vuelve a abrir la ficha.");
    } finally {
      lock(false);
    }
  }
  return (
    <section className="form-stack">
      <h3>Código QR</h3>
      {pass && image && (
        <>
          <img
            width={240}
            height={240}
            src={image}
            alt="Código QR del participante"
          />
          <label>
            Identificador QR
            <input
              readOnly
              value={pass.code}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className="form-tools">
            <button
              disabled={busy}
              className="button button-primary"
              onClick={() => run("download")}
            >
              Descargar PNG
            </button>
            <button
              className="text-link"
              disabled={busy}
              onClick={() => run("regenerate")}
            >
              Regenerar QR
            </button>
            <button
              className="text-link"
              disabled={busy}
              onClick={() => run("revoke")}
            >
              Revocar QR
            </button>
          </div>
        </>
      )}
      {pass === null && (
        <button
          className="text-link"
          disabled={busy}
          onClick={() => run("generate")}
        >
          Generar QR
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function BulkPasses({ path }: { path: string }) {
  const [note, setNote] = useState("");
  const [busy, lock] = useState(false);
  async function generate() {
    lock(true);
    try {
      let count = 0,
        more = true;
      while (more) {
        const result = await eventsApi<{ issued: number; more: boolean }>(
          path,
          "POST",
          { operation: "generate" },
        );
        count += result.issued;
        more = result.more;
        setNote("Códigos nuevos · " + count);
      }
    } catch {
      setNote("No se pudo completar la generación. Revisa el evento.");
    } finally {
      lock(false);
    }
  }
  async function exportCodes() {
    lock(true);
    setNote("Preparando archivo…");
    try {
      const { passes } = await eventsApi<{ passes: Pass[] }>(path, "POST", {
        operation: "download",
      });
      if (!passes.length) {
        setNote("No hay códigos activos.");
        return;
      }
      const files: Record<string, Uint8Array> = {};
      for (const p of passes) {
        const url = await png(p.code);
        files["QR-" + p.registrationId + ".png"] = Uint8Array.from(
          atob(url.split(",")[1]!),
          (c) => c.charCodeAt(0),
        );
      }
      const { zipSync } = await import("fflate");
      const blob = new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
        type: "application/zip",
      });
      const url = URL.createObjectURL(blob);
      download(url, "codigos-qr.zip");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNote("Códigos incluidos · " + passes.length);
    } catch {
      setNote("No se pudo exportar el ZIP.");
    } finally {
      lock(false);
    }
  }
  return (
    <div className="form-stack">
      <div className="form-tools">
        <button className="text-link" disabled={busy} onClick={generate}>
          Generar QR faltantes
        </button>
        <button className="text-link" disabled={busy} onClick={exportCodes}>
          Descargar ZIP de QR
        </button>
      </div>
      <small>
        Todo el evento · Solo confirmados. Los códigos revocados se regeneran
        individualmente.
      </small>
      {note && <p role="status">{note}</p>}
    </div>
  );
}
