import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { navigation } from "../navigation";
import { Brand } from "../ui/Brand";
import { useTheme } from "../ui/themeContext";
import { currentUser, type User } from "../auth/api";
import { useOrganizations } from "../organizations/state";

export function AppShell() {
  const { active, organizations, select } = useOrganizations();
  const [organizationError, setOrganizationError] = useState("");
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    let active = true;
    currentUser()
      .then((value) => {
        if (active) setUser(value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menu, setMenu] = useState<
    "profile" | "notifications" | "organization" | null
  >(null);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const { theme, toggle } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const canReadMembers =
    active?.role === "OWNER" ||
    (active?.role === "ADMIN" &&
      (active.permissions == null ||
        active.permissions.includes("members:read")));
  const items = navigation
    .flatMap((section) => section.items)
    .filter((item) => item.path !== "/app/usuarios" || canReadMembers);
  const current = items.find((item) => item.path === location.pathname);
  const currentLabel =
    current?.label ??
    (location.pathname.endsWith("/nuevo")
      ? "Crear evento"
      : "Editor de certificados");
  const normalized = search.trim().toLocaleLowerCase("es");
  const results = normalized
    ? items.filter((item) =>
        `${item.label} ${item.description}`
          .toLocaleLowerCase("es")
          .includes(normalized),
      )
    : [];
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setMenu(null);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const choose = (path: string) => {
    navigate(path);
    setSearch("");
    setSearchOpen(false);
    setMobileOpen(false);
  };
  return (
    <div className={`app-shell ${collapsed ? "is-collapsed" : ""}`}>
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      {mobileOpen && (
        <button
          className="mobile-backdrop"
          aria-label="Cerrar navegación"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`sidebar ${mobileOpen ? "mobile-open" : ""}`}
        aria-label="Navegación principal"
      >
        <div className="sidebar-top">
          <Brand compact={collapsed && !mobileOpen} />
          <button
            className="icon-button collapse-button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expandir menú" : "Plegar menú"}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
          <button
            className="icon-button mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Cerrar menú"
          >
            <X size={18} />
          </button>
        </div>
        <div className="sidebar-scroll">
          <nav>
            {navigation.map((section) => (
              <div className="nav-section" key={section.label}>
                <div className="nav-heading">{section.label}</div>
                {section.items
                  .filter(
                    (item) => item.path !== "/app/usuarios" || canReadMembers,
                  )
                  .map(({ label, path, icon: Icon }) => (
                    <NavLink
                      key={path}
                      to={path}
                      end
                      className={({ isActive }) =>
                        `nav-link ${isActive ? "active" : ""}`
                      }
                      title={label}
                      onClick={() => setMobileOpen(false)}
                    >
                      {Icon && <Icon size={17} strokeWidth={1.8} />}
                      <span>{label}</span>
                    </NavLink>
                  ))}
              </div>
            ))}
            {user?.isSuperAdmin && (
              <NavLink
                to="/app/plataforma"
                className="nav-link"
                onClick={() => setMobileOpen(false)}
              >
                <span>Administración global</span>
              </NavLink>
            )}
          </nav>
        </div>
        <div className="sidebar-bottom">
          <span className="sidebar-bottom-icon">
            <QrIcon />
          </span>
          <div className="sidebar-bottom-copy">
            <strong>Organiza con intención.</strong>
            <small>Las grandes experiencias comienzan aquí.</small>
          </div>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="Abrir navegación"
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={20} />
          </button>
          <div className="breadcrumbs">
            <Link to="/app">Espacio de trabajo</Link>
            <ChevronRight size={14} />
            <span>{currentLabel}</span>
          </div>
          <div className="top-actions">
            <div className="search-wrap">
              <Search size={16} />
              <input
                ref={searchRef}
                value={search}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && results[0]) choose(results[0].path);
                }}
                placeholder="Buscar en EventFlow"
                aria-label="Buscar navegación"
                aria-expanded={searchOpen && Boolean(normalized)}
                aria-controls="search-results"
              />
              <kbd>Ctrl K</kbd>
              {searchOpen && normalized && (
                <div
                  className="search-results"
                  id="search-results"
                  role="region"
                  aria-label="Resultados de búsqueda"
                >
                  {results.length ? (
                    results.map((item) => (
                      <button key={item.path} onClick={() => choose(item.path)}>
                        {item.icon && <item.icon size={16} />}
                        <span>{item.label}</span>
                        <ChevronRight size={14} />
                      </button>
                    ))
                  ) : (
                    <p>No encontramos secciones para “{search}”.</p>
                  )}
                </div>
              )}
            </div>
            <button
              className="icon-button"
              onClick={toggle}
              aria-label={
                theme === "light" ? "Activar modo oscuro" : "Activar modo claro"
              }
            >
              {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <div className="popover-anchor">
              <button
                className="icon-button"
                aria-label="Notificaciones"
                aria-expanded={menu === "notifications"}
                onClick={() =>
                  setMenu(menu === "notifications" ? null : "notifications")
                }
              >
                <Bell size={18} />
              </button>
              {menu === "notifications" && (
                <div className="popover notification-popover">
                  <strong>Notificaciones</strong>
                  <p>
                    El centro de notificaciones estará disponible próximamente.
                  </p>
                </div>
              )}
            </div>
            <span className="top-divider" />
            <div className="popover-anchor">
              <button
                className="profile-button"
                aria-label="Menú de perfil"
                aria-expanded={menu === "profile"}
                onClick={() => setMenu(menu === "profile" ? null : "profile")}
              >
                <span className="avatar">EF</span>
                <span className="profile-copy">
                  <strong>{user?.displayName || "Tu cuenta"}</strong>
                  <small>
                    {user?.emailVerifiedAt
                      ? "Correo verificado"
                      : "Correo sin verificar"}
                  </small>
                </span>
                <ChevronDown size={14} />
              </button>
              {menu === "profile" && (
                <div className="popover profile-popover">
                  <strong>Tu cuenta</strong>
                  <p>{user?.email}</p>
                  <Link to="/app/perfil" onClick={() => setMenu(null)}>
                    Ver perfil
                  </Link>
                  <button
                    className="text-link"
                    onClick={async () => {
                      const response = await fetch("/api/auth/logout", {
                        method: "POST",
                        credentials: "same-origin",
                      });
                      if (response.ok)
                        navigate("/iniciar-sesion", { replace: true });
                    }}
                  >
                    Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="workspace-bar">
          <div className="popover-anchor">
            <button
              className="organization-button"
              aria-expanded={menu === "organization"}
              onClick={() =>
                setMenu(menu === "organization" ? null : "organization")
              }
            >
              <span className="organization-icon">
                {active?.logo ? (
                  <img
                    src={active.logo}
                    alt=""
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "contain",
                    }}
                  />
                ) : (
                  (active?.name[0] ?? "E")
                )}
              </span>
              <span>
                <small>ESPACIO DE TRABAJO</small>
                <strong>{active?.name ?? "Sin organización"}</strong>
              </span>
              <ChevronsUpDown size={15} />
            </button>
            {menu === "organization" && (
              <div className="popover org-popover">
                <strong>Organizaciones</strong>
                {organizations.map((organization) => (
                  <button
                    key={organization.id}
                    className="org-choice"
                    onClick={() => {
                      void select(organization.id)
                        .then(() => {
                          setMenu(null);
                          setOrganizationError("");
                          navigate("/app");
                        })
                        .catch(() =>
                          setOrganizationError("Organización no disponible."),
                        );
                    }}
                  >
                    {organization.name} · {organization.role}
                    {organization.id === active?.id ? " ✓" : ""}
                  </button>
                ))}
                {organizationError && <p role="alert">{organizationError}</p>}
                <Link to="/app/organizaciones" onClick={() => setMenu(null)}>
                  Configurar organización
                </Link>
                <Link
                  to="/app/organizaciones/nueva"
                  onClick={() => setMenu(null)}
                >
                  Crear organización
                </Link>
              </div>
            )}
          </div>
          <div className="workspace-status">
            <span className="status-dot" /> Vista de preparación
          </div>
        </div>
        <main id="contenido" className="content" tabIndex={-1}>
          <Outlet context={{ user }} />
        </main>
        <footer className="app-footer">
          <span>© EventFlow QR · Hecho para conectar personas</span>
          <span>
            Organiza experiencias memorables <span aria-hidden="true">✳</span>
          </span>
        </footer>
      </div>
    </div>
  );
}
function QrIcon() {
  return <span aria-hidden="true">✳</span>;
}
