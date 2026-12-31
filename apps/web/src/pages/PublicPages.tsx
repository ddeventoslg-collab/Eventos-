import {
  ArrowRight,
  ArrowUpRight,
  Check,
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
                <span /> TODO CONECTADO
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
