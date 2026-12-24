import { useState, useEffect } from "react";
import { eventsApi } from "./eventData";
import { Card } from "../ui/Primitives";
import { BadgeCheck, ShieldAlert } from "lucide-react";
type Lookup = {
  revoked: boolean;
  digest: string;
  details: {
    initials: string;
    organization: string;
    event: string;
    date: string;
    kind: string;
  };
};
export default function CertificateCheck() {
  const [code, write] = useState(location.hash.slice(1)),
    [response, set] = useState<{
      code: string;
      value?: Lookup;
      error?: string;
    }>(),
    [match, compare] = useState("");
  const result = response?.code === code ? response.value : undefined;
  const valid = /^[0-9a-f]{48}$/.test(code);
  const message = !code
    ? ""
    : !valid
      ? "Comprueba el código de 48 caracteres."
      : response?.code === code
        ? response.error
        : "Consultando…";
  useEffect(() => {
    const change = () => {
      compare("");
      write(location.hash.slice(1));
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    let live = true;
    if (valid)
      eventsApi<Lookup>("/api/verify", "POST", { code })
        .then((value) => {
          if (live) set({ code, value });
        })
        .catch((e) => {
          if (live) set({ code, error: e.message });
        });
    return () => {
      live = false;
    };
  }, [code, valid]);
  return (
    <main
      className="page form-page form-stack"
      style={{ maxWidth: 740, margin: "auto", padding: "5vh 18px" }}
    >
      <div className="eyebrow">EventFlow QR</div>
      <h1>Verificación de certificados</h1>
      <Card className="form-block">
        <label>
          Código del certificado
          <input
            value={code}
            maxLength={48}
            onChange={(e) => {
              compare("");
              write(e.target.value.trim().toLowerCase());
            }}
          />
        </label>
        {message && <p role="status">{message}</p>}
        {result && (
          <>
            <h2>
              {result.revoked ? (
                <>
                  <ShieldAlert /> Revocado
                </>
              ) : (
                <>
                  <BadgeCheck /> Vigente
                </>
              )}
            </h2>
            <h3>{result.details.event}</h3>
            <p>
              {result.details.organization} · {result.details.kind}
            </p>
            <p>
              Titular · {result.details.initials} · {result.details.date}
            </p>
            <p>
              El código identifica la emisión. Para comprobar el contenido
              exacto, selecciona el PDF original. El archivo permanece en tu
              dispositivo.
            </p>
            <label>
              Comparar PDF
              <input
                type="file"
                accept="application/pdf"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  compare("");
                  if (!file) return;
                  if (file.size > 17000000) {
                    compare("Archivo demasiado grande.");
                    return;
                  }
                  try {
                    const digest = await crypto.subtle.digest(
                      "SHA-256",
                      await file.arrayBuffer(),
                    );
                    const hex = Array.from(new Uint8Array(digest), (b) =>
                      b.toString(16).padStart(2, "0"),
                    ).join("");
                    compare(
                      hex === result.digest
                        ? "El archivo coincide con el original."
                        : "El archivo no coincide con el original.",
                    );
                  } catch {
                    compare("No se pudo comparar el archivo.");
                  }
                }}
              />
            </label>
            <strong role="status">{match}</strong>
          </>
        )}
      </Card>
    </main>
  );
}
