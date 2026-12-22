import { useCallback, useEffect, useState } from "react";

type Provider = "google" | "microsoft";
type Providers = Record<Provider, boolean>;
type Identity = {
  id: string;
  provider: "GOOGLE" | "MICROSOFT";
  emailAtProvider: string | null;
};
const names: Record<Provider, string> = {
  google: "Google",
  microsoft: "Microsoft",
};

export function OAuthButtons({
  termsAccepted,
  privacyAccepted,
  invitation,
}: {
  termsAccepted: boolean;
  privacyAccepted: boolean;
  invitation?: string;
}) {
  const [providers, setProviders] = useState<Providers>({
    google: false,
    microsoft: false,
  });
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/auth/oauth/providers")
      .then((r) => (r.ok ? r.json() : null))
      .then((value: Providers | null) => {
        if (value) setProviders(value);
      })
      .catch(() => {});
  }, []);
  async function start(provider: Provider) {
    setBusy(provider);
    setError("");
    try {
      const response = await fetch(`/api/auth/${provider}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ termsAccepted, privacyAccepted, invitation }),
      });
      const data = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !data.url)
        throw new Error(data.error || "No se pudo iniciar el acceso.");
      window.location.assign(data.url);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo iniciar el acceso.",
      );
      setBusy(null);
    }
  }
  return (
    <div className="provider-buttons">
      {(["google", "microsoft"] as const).map((provider) => (
        <button
          type="button"
          key={provider}
          disabled={!providers[provider] || Boolean(busy)}
          onClick={() => void start(provider)}
        >
          {busy === provider
            ? "Conectando..."
            : `Continuar con ${names[provider]}`}
          {!providers[provider] ? " (sin configurar)" : ""}
        </button>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function OAuthManagement() {
  const [providers, setProviders] = useState<Providers>({
    google: false,
    microsoft: false,
  });
  const [identities, setIdentities] = useState<Identity[]>([]);
  const [error, setError] = useState(() => {
    const result = new URLSearchParams(window.location.search).get("oauth");
    return result === "configuracion"
      ? "No se pudo conectar con el proveedor: revisa la configuración de la aplicación."
      : result === "error"
        ? "No se pudo vincular el proveedor."
        : "";
  });
  const [notice, setNotice] = useState(() => {
    const result = new URLSearchParams(window.location.search).get("oauth");
    return result === "vinculado"
      ? "Proveedor vinculado."
      : result === "cancelado"
        ? "Vinculación cancelada."
        : "";
  });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const [p, i] = await Promise.all([
        fetch("/api/auth/oauth/providers"),
        fetch("/api/auth/oauth/identities"),
      ]);
      if (!p.ok || !i.ok)
        throw new Error("No se pudieron consultar los proveedores.");
      setProviders((await p.json()) as Providers);
      setIdentities(
        ((await i.json()) as { identities: Identity[] }).identities,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    }
  }, []);
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("oauth");
    if (result) window.history.replaceState(null, "", window.location.pathname);
    void Promise.resolve().then(load);
  }, [load]);
  async function action(provider: Provider, operation: "link" | "unlink") {
    if (
      operation === "unlink" &&
      !window.confirm(`¿Desvincular ${names[provider]}?`)
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/auth/${provider}/${operation}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error || "No se pudo completar la operación.");
      }
      if (operation === "link") {
        const data = (await response.json()) as { url: string };
        window.location.assign(data.url);
        return;
      }
      setNotice("Proveedor desvinculado.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card security-card">
      <h2>Proveedores de acceso</h2>
      <p>
        Para vincular o desvincular, inicia sesión nuevamente si tu sesión tiene
        más de cinco minutos.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {(["google", "microsoft"] as const).map((provider) => {
        const linked = identities.filter(
          (item) => item.provider === provider.toUpperCase(),
        );
        return (
          <div className="security-row" key={provider}>
            <span>
              {names[provider]} ·{" "}
              {linked.length ? `Vinculado (${linked.length})` : "No vinculado"}
            </span>
            {linked.length ? (
              <button
                className="button button-secondary"
                disabled={busy}
                onClick={() => void action(provider, "unlink")}
              >
                Desvincular {names[provider]}
              </button>
            ) : (
              <button
                className="button button-secondary"
                disabled={busy || !providers[provider]}
                onClick={() => void action(provider, "link")}
              >
                Vincular {names[provider]}
                {!providers[provider] ? " (sin configurar)" : ""}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
