import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

type Session = {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  userAgent: string | null;
  current: boolean;
};
type Activity = { id: string; action: string; createdAt: string };
const labels: Record<string, string> = {
  "auth.login": "Inicio de sesión",
  "auth.login_failed": "Intento de acceso fallido",
  "auth.logout": "Cierre de sesión",
  "auth.session_revoked": "Sesión revocada",
  "auth.other_sessions_revoked": "Otras sesiones cerradas",
  "auth.all_sessions_revoked": "Todas las sesiones cerradas",
  "auth.token_reuse": "Reutilización de token detectada",
};
export function SecurityPage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const load = useCallback(async () => {
    try {
      const [s, a] = await Promise.all([
        fetch("/api/auth/sessions"),
        fetch("/api/auth/security-activity"),
      ]);
      if (s.status === 401 || a.status === 401) {
        navigate("/iniciar-sesion", { replace: true });
        return;
      }
      if (!s.ok || !a.ok) throw new Error();
      setSessions(((await s.json()) as { sessions: Session[] }).sessions);
      setActivities(((await a.json()) as { items: Activity[] }).items);
      setError("");
    } catch {
      setError("No se pudo cargar la información de seguridad.");
    } finally {
      setLoading(false);
    }
  }, [navigate]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  async function action(path: string, body?: object) {
    try {
      const response = await fetch(`/api/auth/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      if (
        response.status === 401 ||
        (path === "sessions/revoke-all" && response.ok)
      ) {
        navigate("/iniciar-sesion", { replace: true });
        return;
      }
      if (!response.ok) throw new Error();
      await load();
    } catch {
      setError("No se pudo completar la operación.");
    }
  }
  return (
    <div className="page workspace-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span /> TU CUENTA
          </div>
          <h1>Seguridad y sesiones</h1>
          <p>Consulta y administra los accesos a tu cuenta.</p>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p role="status">Cargando sesiones...</p>
      ) : (
        <>
          <section className="card security-card">
            <h2>Sesiones activas</h2>
            <p>Si no reconoces una sesión, ciérrala.</p>
            {sessions.map((session) => (
              <div className="security-row" key={session.id}>
                <div>
                  <strong>
                    {session.current ? "Sesión actual" : "Otra sesión"}
                  </strong>
                  <p>{session.userAgent || "Dispositivo no identificado"}</p>
                  <small>
                    Inicio:{" "}
                    {new Date(session.createdAt).toLocaleString("es-CO")} ·
                    Última actividad:{" "}
                    {new Date(session.lastActiveAt).toLocaleString("es-CO")}
                  </small>
                </div>
                {!session.current && (
                  <button
                    className="button button-secondary"
                    onClick={() =>
                      void action("sessions/revoke", { sessionId: session.id })
                    }
                  >
                    Cerrar sesión
                  </button>
                )}
              </div>
            ))}
            <div className="security-actions">
              <button
                className="button button-secondary"
                onClick={() => {
                  if (window.confirm("¿Cerrar todas las demás sesiones?"))
                    void action("sessions/revoke-others");
                }}
              >
                Cerrar otras sesiones
              </button>
              <button
                className="button button-secondary"
                onClick={() => {
                  if (
                    window.confirm("¿Cerrar todas las sesiones, incluida esta?")
                  )
                    void action("sessions/revoke-all");
                }}
              >
                Cerrar todas las sesiones
              </button>
              <button
                className="button button-secondary"
                onClick={() => void action("renew")}
              >
                Renovar sesión
              </button>
            </div>
          </section>
          <section className="card security-card">
            <h2>Actividad reciente</h2>
            {activities.length ? (
              activities.map((item) => (
                <div className="security-row" key={item.id}>
                  <strong>
                    {labels[item.action] || "Actividad de seguridad"}
                  </strong>
                  <small>
                    {new Date(item.createdAt).toLocaleString("es-CO")}
                  </small>
                </div>
              ))
            ) : (
              <p>Aún no hay actividad registrada.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
