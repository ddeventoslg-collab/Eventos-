import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Brand } from "../ui/Brand";

type Mode = "recover" | "resend" | "reset" | "verify";
export function LocalMailboxLink() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    fetch("/api/dev/mailbox", {
      headers: { "X-EventFlow-Local-Mailbox": "1" },
      cache: "no-store",
    })
      .then((response) => setAvailable(response.status === 200))
      .catch(() => {});
  }, []);
  return available ? (
    <p>
      <Link to="/buzon-local">Abrir buzón local de pruebas</Link>
    </p>
  ) : null;
}
export function AccountFlows({ mode }: { mode: Mode }) {
  const [token] = useState(() => window.location.hash.slice(1));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (window.location.hash)
      window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const title = {
    recover: "Recupera tu acceso.",
    resend: "Verifica tu correo.",
    reset: "Elige una nueva contraseña.",
    verify: "Confirma tu correo.",
  }[mode];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    const form = new FormData(event.currentTarget);
    const path = {
      recover: "password/request",
      resend: "verification/request",
      reset: "password/reset",
      verify: "verification/confirm",
    }[mode];
    const body =
      mode === "recover" || mode === "resend"
        ? { email: form.get("email") }
        : mode === "verify"
          ? { token }
          : {
              token,
              password: form.get("password"),
              confirmPassword: form.get("confirmPassword"),
            };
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
      if (response.status !== 200)
        throw new Error(payload.error || "No se pudo completar la solicitud.");
      setMessage(payload.message || "Operación completada.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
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
            Volver al inicio
          </Link>
        </header>
        <main className="auth-card">
          <span className="eyebrow">
            <span /> TU CUENTA EVENTFLOW
          </span>
          <h1>{title}</h1>
          <p>
            {mode === "verify"
              ? "Confirma la dirección usando el enlace recibido."
              : mode === "reset"
                ? "Utiliza al menos 12 caracteres."
                : "Te enviaremos instrucciones si la cuenta cumple los requisitos."}
          </p>
          {message && <p role="status">{message}</p>}
          {error && <p role="alert">{error}</p>}
          {!message && (
            <form onSubmit={submit}>
              {(mode === "recover" || mode === "resend") && (
                <label>
                  Correo electrónico
                  <input name="email" type="email" required />
                </label>
              )}
              {mode === "reset" && (
                <>
                  <label>
                    Nueva contraseña
                    <input
                      name="password"
                      type="password"
                      minLength={12}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                  <label>
                    Confirmar contraseña
                    <input
                      name="confirmPassword"
                      type="password"
                      minLength={12}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                </>
              )}
              {(mode === "reset" || mode === "verify") && !token && (
                <p role="alert">El enlace no contiene un código válido.</p>
              )}
              <button
                className="button button-primary auth-submit"
                disabled={
                  busy || ((mode === "reset" || mode === "verify") && !token)
                }
              >
                {busy
                  ? "Procesando..."
                  : mode === "verify"
                    ? "Verificar correo"
                    : mode === "reset"
                      ? "Actualizar contraseña"
                      : "Enviar enlace"}
              </button>
            </form>
          )}
          <p>
            <Link to="/iniciar-sesion">Volver a iniciar sesión</Link>
          </p>
          <LocalMailboxLink />
        </main>
      </div>
      <aside className="auth-side">
        <div className="auth-side-art">
          <span>✳</span>
          <p>
            Las mejores historias
            <br />
            <em>nos encuentran.</em>
          </p>
        </div>
      </aside>
    </div>
  );
}
type LocalMessage = {
  id: string;
  to: string;
  subject: string;
  text: string;
  link?: string;
};
export function LocalMailbox() {
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [error, setError] = useState("");
  async function load() {
    try {
      const response = await fetch("/api/dev/mailbox", {
        headers: { "X-EventFlow-Local-Mailbox": "1" },
        cache: "no-store",
      });
      if (response.status !== 200)
        throw new Error("El buzón local no está disponible.");
      setMessages(
        ((await response.json()) as { messages: LocalMessage[] }).messages
          .slice()
          .reverse(),
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    }
  }
  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);
  return (
    <main className="page">
      <Brand />
      <h1>Buzón local de pruebas</h1>
      <p>
        Los mensajes permanecen solo en memoria y no se envían a destinatarios
        reales.
      </p>
      {error && <p role="alert">{error}</p>}
      <button className="button button-secondary" onClick={() => void load()}>
        Actualizar buzón
      </button>
      {messages.map((item) => (
        <section className="card security-card" key={item.id}>
          <h2>{item.subject}</h2>
          <p>Para: {item.to}</p>
          {item.link ? (
            <a href={item.link}>Abrir enlace de prueba</a>
          ) : (
            <p>{item.text}</p>
          )}
        </section>
      ))}
      <p>
        <Link to="/iniciar-sesion">Volver a inicio de sesión</Link>
      </p>
    </main>
  );
}
