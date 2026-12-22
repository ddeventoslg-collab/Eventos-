import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../ui/Brand";
import { LocalMailboxLink } from "./AccountFlows";

export function OAuthWaiting() {
  return (
    <main className="auth-card">
      <Brand />
      <h1>Confirma tu correo</h1>
      <p>
        Abre el enlace enviado a tu correo en este mismo navegador para terminar
        el registro. El enlace vence en diez minutos.
      </p>
      <LocalMailboxLink />
      <Link to="/iniciar-sesion">Volver a inicio de sesión</Link>
    </main>
  );
}
export function OAuthCompletion() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (window.location.hash)
      window.history.replaceState(null, "", window.location.pathname);
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/oauth/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await response.json()) as { next?: string; error?: string };
      if (
        !response.ok ||
        !data.next ||
        !(
          data.next === "/app" ||
          /^\/app\/invitaciones#[\w-]{43}$/.test(data.next)
        )
      )
        throw new Error(data.error || "No se pudo completar el registro.");
      navigate(data.next, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-card">
      <Brand />
      <h1>Completa tu registro</h1>
      <p>
        Confirma que el correo y la identidad del proveedor te pertenecen. Usa
        el mismo navegador donde comenzaste.
      </p>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={submit}>
        <button className="button button-primary" disabled={busy || !token}>
          {busy ? "Procesando..." : "Confirmar registro"}
        </button>
      </form>
      <Link to="/iniciar-sesion">Volver a inicio de sesión</Link>
    </main>
  );
}
