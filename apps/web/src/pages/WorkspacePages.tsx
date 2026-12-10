import {
  Activity,
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Mail,
  Plus,
  ScanLine,
  Sparkles,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Link, useOutletContext } from "react-router-dom";
import type { User } from "../auth/api";
import type { NavigationItem } from "../navigation";
import { Badge, Card, EmptyState, TextLink } from "../ui/Primitives";
import { useOrganizations } from "../organizations/state";

const metrics: { label: string; icon: LucideIcon; color: string }[] = [
  { label: "Eventos activos", icon: CalendarDays, color: "blue" },
  { label: "Participantes registrados", icon: UsersRound, color: "violet" },
  { label: "Asistencias", icon: CheckCircle2, color: "green" },
  { label: "Certificados emitidos", icon: Award, color: "orange" },
  { label: "Correos enviados", icon: Mail, color: "pink" },
];
const quickLinks = [
  {
    label: "Explorar eventos",
    note: "Organiza cada detalle",
    icon: CalendarDays,
    to: "/app/eventos",
    color: "blue",
  },
  {
    label: "Ver participantes",
    note: "Conoce a tu comunidad",
    icon: UsersRound,
    to: "/app/participantes",
    color: "violet",
  },
  {
    label: "Escanear QR",
    note: "Agiliza los accesos",
    icon: ScanLine,
    to: "/app/escaner",
    color: "green",
  },
  {
    label: "Certificados",
    note: "Reconoce cada logro",
    icon: Award,
    to: "/app/certificados/plantillas",
    color: "orange",
  },
];

export function DashboardPage({ welcome = false }: { welcome?: boolean }) {
  const { active } = useOrganizations();
  const { user } = useOutletContext<{ user: User | null }>();
  return (
    <div className="page dashboard-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span /> TU ESPACIO, TUS EVENTOS
          </div>
          <h1>
            {welcome
              ? `Bienvenido a EventFlow${user?.displayName ? `, ${user.displayName}` : ""}`
              : "Tu dashboard"}
            <span className="heading-sparkle">✳</span>
          </h1>
          <p>
            Espacio activo: {active?.name}. Todo lo que necesitas para crear
            experiencias que conectan.
          </p>
        </div>
        <Link className="button button-primary" to="/app/eventos/nuevo">
          <Plus size={17} /> Crear evento
        </Link>
      </div>
      <Card className="welcome-banner">
        <div className="banner-content">
          <Badge tone="accent">
            <Sparkles size={13} /> UN NUEVO COMIENZO
          </Badge>
          <h2>De la idea al último aplauso.</h2>
          <p>
            Un lugar para organizar, conectar y hacer que cada evento fluya.
          </p>
          <Link className="button button-dark" to="/app/eventos">
            Explorar eventos <ArrowRight size={16} />
          </Link>
        </div>
        <div className="banner-art" aria-hidden="true">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-ticket">
            <span>
              EVENTFLOW <b>✳</b>
            </span>
            <div className="art-lines">
              <i />
              <i />
              <i />
            </div>
            <div className="art-code">▦</div>
            <small>GOOD THINGS HAPPEN HERE</small>
          </div>
          <div className="art-star">✳</div>
          <div className="art-circle" />
        </div>
      </Card>
      <div className="section-title">
        <div>
          <h2>Tu actividad de un vistazo</h2>
          <p>Un resumen de lo que sucede en tu espacio.</p>
        </div>
        <Badge>Datos pendientes</Badge>
      </div>
      <div className="metrics-grid">
        {metrics.map(({ label, icon: Icon, color }) => (
          <Card className="metric-card" key={label}>
            <div className="metric-top">
              <span className={`metric-icon ${color}`}>
                <Icon size={17} />
              </span>
              <span className="metric-dash">—</span>
            </div>
            <span className="metric-label">{label}</span>
            <strong className="metric-value">—</strong>
            <small>Disponible próximamente</small>
          </Card>
        ))}
      </div>
      <div className="dashboard-grid">
        <Card className="events-card">
          <div className="card-heading">
            <div>
              <h2>Próximos eventos</h2>
              <p>Tus próximas experiencias, en un solo lugar.</p>
            </div>
            <TextLink to="/app/eventos">Ver todos</TextLink>
          </div>
          <EmptyState
            icon={CalendarDays}
            title="Tus próximos eventos aparecerán aquí"
            description="Cuando la gestión de eventos esté disponible, podrás consultar su programación desde este espacio."
          />
        </Card>
        <Card className="activity-card">
          <div className="card-heading">
            <div>
              <h2>Actividad reciente</h2>
              <p>Lo último en tu espacio.</p>
            </div>
            <Activity size={18} className="muted-icon" />
          </div>
          <EmptyState
            icon={ClipboardList}
            title="Todo en calma por aquí"
            description="La actividad de tu organización aparecerá cuando esté disponible."
          />
        </Card>
      </div>
      <div className="dashboard-grid lower-grid">
        <Card className="insights-card">
          <div className="card-heading">
            <div>
              <h2>Resumen de participación</h2>
              <p>Visualiza cómo crece tu comunidad.</p>
            </div>
            <Badge>Pendiente</Badge>
          </div>
          <div className="chart-empty">
            <div className="chart-grid" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
            <div className="chart-message">
              <span className="empty-icon">
                <Activity size={20} />
              </span>
              <strong>Los datos contarán la historia</strong>
              <p>Las estadísticas estarán disponibles con tus eventos.</p>
            </div>
          </div>
        </Card>
        <Card className="quick-card">
          <div className="card-heading">
            <div>
              <h2>Accesos rápidos</h2>
              <p>Encuentra lo que necesitas.</p>
            </div>
          </div>
          <div className="quick-list">
            {quickLinks.map(({ label, note, icon: Icon, to, color }) => (
              <Link to={to} className="quick-link" key={to}>
                <span className={`metric-icon ${color}`}>
                  <Icon size={17} />
                </span>
                <span>
                  <strong>{label}</strong>
                  <small>{note}</small>
                </span>
                <ArrowRight size={15} />
              </Link>
            ))}
          </div>
        </Card>
      </div>
      <div className="section-end">
        <span>✳</span> Cada gran evento comienza con una buena idea.
      </div>
    </div>
  );
}

export function WorkspacePage({ item }: { item: NavigationItem }) {
  const Icon = item.icon ?? CalendarDays;
  const accounts = item.path === "/app/correos/cuentas";
  const events = item.path === "/app/eventos";
  const templates = item.path === "/app/certificados/plantillas";
  return (
    <div className="page workspace-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span /> ESPACIO DE TRABAJO
          </div>
          <h1>{item.label}</h1>
          <p>{item.description}</p>
        </div>
        {events && (
          <Link className="button button-primary" to="/app/eventos/nuevo">
            <Plus size={17} /> Crear evento
          </Link>
        )}
        {templates && (
          <Link className="button button-primary" to="/app/certificados/editor">
            Explorar editor <ArrowRight size={16} />
          </Link>
        )}
      </div>
      <Card className="workspace-intro">
        <span className="workspace-hero-icon">
          <Icon size={25} />
        </span>
        <Badge tone="accent">En preparación</Badge>
        <h2>Un espacio para {item.label.toLocaleLowerCase("es")}</h2>
        <p>
          {accounts
            ? "Los correos de cada evento se enviarán desde una cuenta autorizada por su organizador. Las conexiones con Google, Microsoft y otros proveedores se implementarán más adelante."
            : "Estamos preparando esta sección. Sus herramientas y datos estarán disponibles en una próxima fase de EventFlow QR."}
        </p>
        <div className="workspace-info">
          <Sparkles size={17} />
          <span>
            Esta vista es una estructura inicial; todavía no realiza operaciones
            ni muestra datos reales.
          </span>
        </div>
      </Card>
      {accounts && (
        <div className="provider-grid">
          {["Google / Gmail", "Microsoft / Outlook", "Otro proveedor SMTP"].map(
            (provider) => (
              <Card className="provider-card" key={provider}>
                <span className="provider-symbol">{provider[0]}</span>
                <div>
                  <strong>{provider}</strong>
                  <p>Conexión disponible próximamente</p>
                </div>
                <Badge>Pendiente</Badge>
              </Card>
            ),
          )}
        </div>
      )}
      <div className="back-link">
        <TextLink to="/app">Volver al inicio</TextLink>
      </div>
    </div>
  );
}
