import { useEffect, useState, type FormEvent } from "react";
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Brand } from "../ui/Brand";
import { currentUser } from "./api";
import { LocalMailboxLink } from "./AccountFlows";
import { OAuthButtons } from "./OAuth";

export function Protected() {
  const location = useLocation();
  const [state, setState] = useState<
    "loading" | "authenticated" | "unauthenticated" | "error"
  >("loading");
  useEffect(() => {
    let active = true;
    currentUser()
      .then((user) => {
        if (active) setState(user ? "authenticated" : "unauthenticated");
      })
      .catch(() => {
        if (active) setState("error");
      });
    return () => {
      active = false;
    };
  }, []);
  if (state === "loading") return <p role="status">Comprobando sesión...</p>;
  if (state === "error")
    return (
      <p role="alert">
        No se pudo comprobar la sesión. Comprueba que la API esté disponible.
      </p>
    );
  if (state === "unauthenticated") {
    const invitation =
      location.pathname === "/app/invitaciones" &&
      /^#[\w-]{43}$/.test(location.hash)
        ? location.hash.slice(1)
        : "";
    return (
      <Navigate
        to={
          invitation
            ? `/iniciar-sesion#invitacion=${invitation}`
            : "/iniciar-sesion"
        }
        replace
      />
    );
  }
  return <Outlet />;
}
export function RealAuthPage({ mode }: { mode: "login" | "register" }) {
  const navigate = useNavigate();
  const [invitation] = useState(() => {
    const match =
      mode === "login"
        ? window.location.hash.match(/^#invitacion=([\w-]{43})$/)
        : null;
    return match?.[1] ?? "";
  });
  useEffect(() => {
    if (invitation)
      window.history.replaceState(null, "", window.location.pathname);
  }, [invitation]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() => {
    const result = new URLSearchParams(window.location.search).get("oauth");
    return result === "cancelado"
      ? "Acceso con proveedor cancelado."
      : result === "configuracion"
        ? "No se pudo conectar con el proveedor: revisa la configuración de la aplicación."
        : result === "error"
          ? "No se pudo iniciar sesión. Si ya tienes cuenta, accede y vincula el proveedor desde tu perfil; para crear una cuenta acepta los consentimientos en Registro."
          : "";
  });
  const [success, setSuccess] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("oauth");
    if (result) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const data = new FormData(event.currentTarget);
    const body =
      mode === "register"
        ? {
            name: data.get("name"),
            email: data.get("email"),
            password: data.get("password"),
            confirmPassword: data.get("confirmPassword"),
            termsAccepted: data.get("terms") === "on",
            privacyAccepted: data.get("privacy") === "on",
          }
        : { email: data.get("email"), password: data.get("password") };
    if (
      mode === "register" &&
      body.password !==
        (body as { confirmPassword: FormDataEntryValue | null }).confirmPassword
    ) {
      setMessage("Las contraseñas no coinciden.");
      setBusy(false);
      return;
    }
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as {
        error?: string;
        message?: string;
      };
      if (!response.ok)
        throw new Error(payload.error || "No se pudo completar la solicitud.");
      if (mode === "login")
        navigate(invitation ? `/app/invitaciones#${invitation}` : "/app", {
          replace: true,
        });
      else {
        setSuccess(true);
        setMessage(payload.message || "Cuenta creada.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Error de conexión.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-layout">
      <div className="auth-main">
        <header>
          <Brand />
          <Link className="text-link" to="/">
            Volver al inicio <ArrowRight size={15} />
          </Link>
        </header>
        <main className="auth-card">
          <span className="eyebrow">
            <span /> TU ESPACIO EVENTFLOW
          </span>
          <h1>
            {mode === "login"
              ? "Qué bueno verte de nuevo."
              : "Hagamos que algo suceda."}
          </h1>
          <p>
            {mode === "login"
              ? "Inicia sesión para acceder a tu espacio."
              : "Crea tu cuenta para comenzar."}
          </p>
          <OAuthButtons
            termsAccepted={termsAccepted}
            privacyAccepted={privacyAccepted}
            invitation={invitation}
          />
          {mode === "login" && (
            <p>
              Si ya tienes una cuenta con contraseña, inicia sesión y vincula el
              proveedor desde Perfil → Seguridad y sesiones antes de usarlo para
              acceder.
            </p>
          )}
          {mode === "register" && (
            <p>
              Para registrarte con un proveedor, acepta primero los dos
              consentimientos.
            </p>
          )}
          {message && <p role={success ? "status" : "alert"}>{message}</p>}
          {success && <LocalMailboxLink />}
          {!success && (
            <form onSubmit={submit}>
              {mode === "register" && (
                <label>
                  Nombre completo
                  <input
                    name="name"
                    autoComplete="name"
                    minLength={2}
                    maxLength={191}
                    required
                  />
                </label>
              )}
              <label>
                Correo electrónico
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                />
              </label>
              <label>
                Contraseña
                <input
                  name="password"
                  type="password"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  minLength={mode === "register" ? 12 : 1}
                  required
                />
              </label>
              {mode === "register" && (
                <>
                  <label>
                    Confirmar contraseña
                    <input
                      name="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      required
                    />
                  </label>
                  <label className="consent">
                    <input
                      name="terms"
                      type="checkbox"
                      required
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                    />{" "}
                    Acepto los términos y condiciones.
                  </label>
                  <label className="consent">
                    <input
                      name="privacy"
                      type="checkbox"
                      required
                      onChange={(e) => setPrivacyAccepted(e.target.checked)}
                    />{" "}
                    Acepto el tratamiento de datos.
                  </label>
                </>
              )}
              {mode === "login" && (
                <Link className="auth-forgot" to="/recuperar-contrasena">
                  ¿Olvidaste tu contraseña?
                </Link>
              )}
              <button
                className="button button-primary auth-submit"
                disabled={busy}
                type="submit"
              >
                {busy
                  ? "Procesando..."
                  : mode === "login"
                    ? "Iniciar sesión"
                    : "Crear cuenta"}
              </button>
            </form>
          )}
          <div className="auth-switch">
            {mode === "login" ? (
              <>
                ¿Aún no tienes cuenta?{" "}
                <Link to="/registro">Crear una cuenta</Link>
              </>
            ) : (
              <>
                ¿Ya tienes cuenta?{" "}
                <Link to="/iniciar-sesion">Iniciar sesión</Link>
              </>
            )}
          </div>
          {mode === "login" && (
            <p>
              <Link to="/reenviar-verificacion">
                Reenviar verificación de correo
              </Link>
            </p>
          )}
        </main>
        <footer>© EventFlow QR · Creado para conectar personas</footer>
      </div>
      <aside className="auth-side">
        <div className="auth-side-art">
          <span>✳</span>
          <p>
            Las mejores historias
            <br />
            empiezan cuando
            <br />
            <em>nos encontramos.</em>
          </p>
        </div>
      </aside>
    </div>
  );
}
