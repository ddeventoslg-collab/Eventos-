import {
  ArrowRight,
  Award,
  CalendarDays,
  Plus,
  ScanLine,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { lazy, Suspense } from "react";
import { Link, useOutletContext } from "react-router-dom";
import type { User } from "../auth/api";
import type { NavigationItem } from "../navigation";
import { Badge, Card, TextLink } from "../ui/Primitives";
import { useOrganizations } from "../organizations/state";
const UpcomingEvents = lazy(async () => ({
  default: (await import("./Events")).UpcomingEvents,
}));
const Insights = lazy(async () => ({
  default: (await import("./Reports")).Insights,
}));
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
      <Suspense fallback={<p role="status">Cargando resumen…</p>}>
        {active && <Insights key={active.id} id={active.id} compact />}
      </Suspense>
      <div className="dashboard-grid">
        <Card className="events-card">
          <div className="card-heading">
            <div>
              <h2>Próximos eventos</h2>
              <p>Tus próximas experiencias, en un solo lugar.</p>
            </div>
            <TextLink to="/app/eventos">Ver todos</TextLink>
          </div>
          {active && (
            <Suspense fallback={<p role="status">Cargando eventos…</p>}>
              <UpcomingEvents key={active.id} organizationId={active.id} />
            </Suspense>
          )}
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
