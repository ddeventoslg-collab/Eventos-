import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { OAuthManagement } from "../auth/OAuth";

type Session = {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  userAgent: string | null;
  current: boolean;
};
type Activity = { id: string; action: string; createdAt: string };
type Profile = { email: string; emailVerifiedAt: string | null };
const labels: Record<string, string> = {
  "auth.login": "Inicio de sesión",
  "auth.login_failed": "Intento de acceso fallido",
  "auth.logout": "Cierre de sesión",
  "auth.session_revoked": "Sesión revocada",
  "auth.other_sessions_revoked": "Otras sesiones cerradas",
  "auth.all_sessions_revoked": "Todas las sesiones cerradas",
  "auth.token_reuse": "Reutilización de token detectada",
  "auth.verification_requested": "Verificación solicitada",
  "auth.email_verified": "Correo verificado",
  "auth.email_changed": "Correo actualizado",
  "auth.password_reset_requested": "Recuperación solicitada",
  "auth.password_reset": "Contraseña restablecida",
};
export function SecurityPage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const load = useCallback(async () => {
    try {
      let responses: [Response, Response, Response];
      for (let attempt = 0; ; attempt += 1) {
        responses = await Promise.all([
          fetch("/api/auth/sessions"),
          fetch("/api/auth/security-activity"),
          fetch("/api/auth/me"),
        ]);
        if (!responses.some((response) => response.status === 401)) break;
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          continue;
        }
        navigate("/iniciar-sesion", { replace: true });
        return;
      }
      const [s, a, u] = responses;
      if (!s.ok || !a.ok || !u.ok) throw new Error();
      setSessions(((await s.json()) as { sessions: Session[] }).sessions);
      setActivities(((await a.json()) as { items: Activity[] }).items);
      setProfile(((await u.json()) as { user: Profile }).user);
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
      const perform = async () => {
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
        if (path === "renew") {
          const deadline = Date.now() + 2000;
          let active = false;
          while (Date.now() <= deadline) {
            const current = await fetch("/api/auth/me", { cache: "no-store" });
            if (current.ok) {
              active = true;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
          if (!active) {
            navigate("/iniciar-sesion", { replace: true });
            return;
          }
        }
        await load();
      };
      if (path === "renew" && navigator.locks)
        await navigator.locks.request("eventflow-session-renewal", perform);
      else await perform();
    } catch {
      setError("No se pudo completar la operación.");
    }
  }
  async function mailAction(path: string, body: object) {
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/auth/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as {
        message?: string;
        error?: string;
      };
      if (!response.ok)
        throw new Error(payload.error || "No se pudo completar la solicitud.");
      setNotice(payload.message || "Solicitud recibida.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    }
  }
  function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void mailAction("email/change", {
      email: data.get("email"),
      password: data.get("password"),
    });
    form.reset();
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
      {notice && <p role="status">{notice}</p>}
      {loading ? (
        <p role="status">Cargando sesiones...</p>
      ) : (
        <>
          <OAuthManagement />
          {profile && (
            <section className="card security-card">
              <h2>Correo electrónico</h2>
              <p>
                {profile.email} ·{" "}
                {profile.emailVerifiedAt ? "Verificado" : "Sin verificar"}
              </p>
              {!profile.emailVerifiedAt && (
                <button
                  className="button button-secondary"
                  onClick={() =>
                    void mailAction("verification/request", {
                      email: profile.email,
                    })
                  }
                >
                  Reenviar verificación
                </button>
              )}
              <details>
                <summary>Cambiar correo electrónico</summary>
                <p>
                  La nueva dirección se aplicará solo después de verificarla;
                  deberás iniciar sesión de nuevo.
                </p>
                <form className="organization-form" onSubmit={changeEmail}>
                  <label>
                    Nuevo correo
                    <input type="email" name="email" required />
                  </label>
                  <label>
                    Contraseña actual
                    <input
                      type="password"
                      name="password"
                      autoComplete="current-password"
                      required
                    />
                  </label>
                  <button className="button button-secondary">
                    Solicitar cambio
                  </button>
                </form>
              </details>
            </section>
          )}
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
