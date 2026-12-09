import {
  ArrowRight,
  ArrowUpRight,
  Check,
  LayoutDashboard,
  Moon,
  QrCode,
  Sparkles,
  Sun,
  Ticket,
  UsersRound,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Brand } from "../ui/Brand";
import { useTheme } from "../ui/themeContext";

export function LandingPage() {
  const { theme, toggle } = useTheme();
  return (
    <div className="landing">
      <header className="landing-header">
        <Brand />
        <nav aria-label="Navegación pública">
          <a href="#como-funciona">La plataforma</a>
          <a href="#para-quien">Para quién</a>
          <Link to="/iniciar-sesion">Iniciar sesión</Link>
          <button
            className="icon-button"
            onClick={toggle}
            aria-label={
              theme === "light" ? "Activar modo oscuro" : "Activar modo claro"
            }
          >
            {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <Link className="button button-primary" to="/app">
            Explorar plataforma <ArrowUpRight size={15} />
          </Link>
        </nav>
      </header>
      <main>
        <section className="landing-hero">
          <div>
            <div className="eyebrow">
              <span /> HECHO PARA LOS MOMENTOS QUE IMPORTAN
            </div>
            <h1>
              Las buenas ideas
              <br />
              merecen <em>grandes</em>
              <br />
              encuentros<span>.</span>
            </h1>
            <p>
              Organiza cada detalle, conecta con tu comunidad y haz que tus
              eventos fluyan de principio a fin.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary button-large" to="/app">
                Conoce EventFlow <ArrowRight size={17} />
              </Link>
              <a
                className="button button-secondary button-large"
                href="#como-funciona"
              >
                Descubrir cómo funciona
              </a>
            </div>
            <div className="hero-footnote">
              <span className="stacked-dots">
                <i />
                <i />
                <i />
              </span>{" "}
              Diseñado para reunir personas e ideas.
            </div>
          </div>
          <div className="landing-visual" aria-hidden="true">
            <div className="visual-grid" />
            <div className="visual-orbit" />
            <div className="visual-ticket">
              <div className="ticket-head">
                <span>
                  eventflow<span>qr</span>
                </span>
                <span>✳</span>
              </div>
              <div className="ticket-label">TU PRÓXIMA GRAN IDEA</div>
              <div className="ticket-title">
                Nos vemos
                <br />
                <i>pronto.</i>
              </div>
              <div className="ticket-divider" />
              <div className="ticket-bottom">
                <div>
                  <small>CREADO PARA CONECTAR</small>
                  <strong>
                    Una experiencia
                    <br />
                    que deja huella.
                  </strong>
                </div>
                <QrCode size={52} strokeWidth={1.1} />
              </div>
            </div>
            <div className="visual-float float-one">
              <span>
                <Check size={15} />
              </span>
              <div>
                <strong>Todo en su lugar</strong>
                <small>De principio a fin</small>
              </div>
            </div>
            <div className="visual-float float-two">
              <Sparkles size={20} />
              <span>
                Buenas ideas
                <br />
                <strong>grandes momentos.</strong>
              </span>
            </div>
            <span className="visual-sparkle">✳</span>
          </div>
        </section>
        <section className="landing-features" id="como-funciona">
          <div className="feature-heading">
            <div>
              <div className="eyebrow">
                <span /> TODO CONECTA
              </div>
              <h2>
                Menos vueltas.
                <br />
                <em>Más momentos.</em>
              </h2>
            </div>
            <p>
              Una plataforma pensada para acompañarte en cada etapa de tu
              evento.
            </p>
          </div>
          <div className="feature-grid">
            {[
              {
                icon: Ticket,
                title: "Organiza sin perder el hilo",
                text: "Reúne la información de tus eventos y ten cada detalle a la vista.",
              },
              {
                icon: UsersRound,
                title: "Conecta con tu comunidad",
                text: "Prepara una experiencia clara para quienes hacen posible cada encuentro.",
              },
              {
                icon: QrCode,
                title: "Haz que todo fluya",
                text: "De la inscripción a la acreditación, cada paso tiene su lugar.",
              },
            ].map(({ icon: Icon, title, text }, index) => (
              <article key={title}>
                <span className="feature-number">0{index + 1}</span>
                <Icon size={25} />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
          <p className="feature-note">
            Las herramientas de gestión se están construyendo por fases.
          </p>
        </section>
        <section className="landing-cta" id="para-quien">
          <div>
            <span>PARA QUIENES HACEN QUE LAS COSAS PASEN</span>
            <h2>
              Tu próxima gran
              <br />
              experiencia comienza aquí.
            </h2>
            <p>
              Universidades, organizaciones, equipos y personas con algo que
              compartir.
            </p>
          </div>
          <Link className="button button-light" to="/app">
            Explorar el espacio <ArrowRight size={17} />
          </Link>
        </section>
      </main>
      <footer className="landing-footer">
        <Brand />
        <span>© EventFlow QR · Hecho para conectar personas</span>
        <Link to="/app">
          Explorar plataforma <ArrowRight size={14} />
        </Link>
      </footer>
    </div>
  );
}

export function AuthPage({ mode }: { mode: "login" | "register" | "recover" }) {
  const title =
    mode === "login"
      ? "Qué bueno verte de nuevo."
      : mode === "register"
        ? "Hagamos que algo suceda."
        : "Recupera tu acceso.";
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
          <h1>{title}</h1>
          <p>
            {mode === "recover"
              ? "La recuperación de contraseña estará disponible próximamente."
              : "Pronto podrás acceder a tu espacio y empezar a crear experiencias."}
          </p>
          <div className="auth-notice">
            <Sparkles size={17} />
            <span>
              La autenticación está en desarrollo. Estas opciones aún no están
              habilitadas.
            </span>
          </div>
          {mode !== "recover" && (
            <div className="provider-buttons">
              <button type="button" disabled>
                <b>G</b> Continuar con Google
              </button>
              <button type="button" disabled>
                <b>⊞</b> Continuar con Microsoft
              </button>
              <div className="or-divider">
                <span /> o con tu correo <span />
              </div>
            </div>
          )}
          <form onSubmit={(event) => event.preventDefault()}>
            <label>
              Correo electrónico
              <input type="email" placeholder="nombre@ejemplo.com" disabled />
            </label>
            {mode !== "recover" && (
              <label>
                Contraseña
                <input type="password" placeholder="Tu contraseña" disabled />
              </label>
            )}
            {mode === "login" && (
              <Link className="auth-forgot" to="/recuperar-contrasena">
                ¿Olvidaste tu contraseña?
              </Link>
            )}
            <button
              className="button button-primary auth-submit"
              type="submit"
              disabled
            >
              {mode === "login"
                ? "Iniciar sesión"
                : mode === "register"
                  ? "Crear cuenta"
                  : "Enviar enlace"}
            </button>
          </form>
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
          <Link className="text-link" to="/app">
            <LayoutDashboard size={16} /> Explorar la interfaz{" "}
            <ArrowRight size={15} />
          </Link>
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
          <small>EVENTFLOW QR · PARA LOS MOMENTOS QUE IMPORTAN</small>
        </div>
      </aside>
    </div>
  );
}
export function NotFoundPage() {
  return (
    <main className="not-found">
      <Brand />
      <div>
        <span className="eyebrow">
          <span /> ERROR 404
        </span>
        <h1>
          Esta página tomó
          <br />
          <em>otro camino.</em>
        </h1>
        <p>No encontramos la página que buscas. Volvamos a encontrarnos.</p>
        <Link className="button button-primary" to="/">
          Volver al inicio <ArrowRight size={16} />
        </Link>
      </div>
    </main>
  );
}
