import { Activity, CircleAlert, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

type HealthState = "loading" | "healthy" | "unavailable";

interface HealthResponse {
  status: string;
  services: {
    api: string;
    database: string;
  };
}

export const App = () => {
  const [health, setHealth] = useState<HealthState>("loading");
  const [details, setDetails] = useState<HealthResponse | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    const checkHealth = async () => {
      try {
        const response = await fetch("/api/health", {
          signal: controller.signal,
        });
        const payload = (await response.json()) as HealthResponse;
        setDetails(payload);
        setHealth(response.ok ? "healthy" : "unavailable");
      } catch {
        if (!controller.signal.aborted) {
          setHealth("unavailable");
        }
      }
    };

    void checkHealth();
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-16 text-slate-100">
      <section className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl shadow-blue-950/30">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-blue-400">
          Fase 1
        </p>
        <h1 className="text-4xl font-bold tracking-tight">EventFlow QR</h1>
        <p className="mt-3 text-slate-300">
          Base técnica inicial para la gestión segura de eventos
          multi-organización.
        </p>

        <div className="mt-8 rounded-xl border border-slate-700 bg-slate-950/60 p-5">
          {health === "loading" && (
            <p className="flex items-center gap-3 text-slate-300">
              <LoaderCircle className="size-5 animate-spin text-blue-400" />{" "}
              Comprobando comunicación con la API...
            </p>
          )}
          {health === "healthy" && (
            <p className="flex items-center gap-3 text-emerald-300">
              <Activity className="size-5" /> API y MariaDB responden
              correctamente.
            </p>
          )}
          {health === "unavailable" && (
            <p className="flex items-center gap-3 text-amber-300">
              <CircleAlert className="size-5" /> La API o MariaDB no están
              disponibles. Revisa la configuración local.
            </p>
          )}
          {details && (
            <p className="mt-3 font-mono text-xs text-slate-400">
              API: {details.services.api} · Base de datos:{" "}
              {details.services.database}
            </p>
          )}
        </div>
      </section>
    </main>
  );
};
