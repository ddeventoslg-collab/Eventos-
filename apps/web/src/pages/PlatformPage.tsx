import { useCallback, useEffect, useState } from "react";

type Organization = {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
};
type User = {
  id: string;
  displayName: string | null;
  email: string;
  isActive: boolean;
  isSuperAdmin: boolean;
};
type Audit = {
  id: string;
  action: string;
  organizationId: string | null;
  actorId: string | null;
  subjectType: string;
  subjectId: string | null;
  createdAt: string;
};

export function PlatformPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [orgPage, setOrgPage] = useState(0);
  const [userPage, setUserPage] = useState(0);
  const [auditPage, setAuditPage] = useState(0);
  const [more, setMore] = useState({
    organizations: false,
    users: false,
    audit: false,
  });
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    try {
      const responses = await Promise.all(
        [
          `organizations?offset=${orgPage * 100}`,
          `users?offset=${userPage * 100}`,
          `audit?offset=${auditPage * 100}`,
          "settings",
        ].map((path) => fetch(`/api/platform/${path}`, { cache: "no-store" })),
      );
      if (responses.some((response) => !response.ok))
        throw new Error("No tienes acceso a la administración global.");
      const [org, people, history, settings] = await Promise.all(
        responses.map((response) => response.json()),
      );
      setOrganizations(
        (org as { organizations: Organization[] }).organizations,
      );
      setUsers((people as { users: User[] }).users);
      setAudit((history as { items: Audit[] }).items);
      setMore({
        organizations: (org as { hasMore: boolean }).hasMore,
        users: (people as { hasMore: boolean }).hasMore,
        audit: (history as { hasMore: boolean }).hasMore,
      });
      setRegistrationEnabled(
        (settings as { registrationEnabled: boolean }).registrationEnabled,
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    }
  }, [orgPage, userPage, auditPage]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  async function change(path: string, method: string, body: object) {
    if (!window.confirm("¿Confirmas esta operación global?")) return;
    try {
      const response = await fetch(`/api/platform/${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error || "No se pudo completar la operación.");
      }
      setNotice("Cambio aplicado.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h1>Administración global</h1>
          <p>Supervisión y configuración de la plataforma.</p>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <section className="card security-card">
        <h2>Configuración</h2>
        <p>
          Registro público:{" "}
          {registrationEnabled ? "habilitado" : "deshabilitado"}.
        </p>
        <button
          className="button button-secondary"
          onClick={() =>
            void change("settings", "PUT", {
              registrationEnabled: !registrationEnabled,
            })
          }
        >
          {registrationEnabled ? "Deshabilitar registro" : "Habilitar registro"}
        </button>
      </section>
      <section className="card security-card">
        <h2>Organizaciones</h2>
        <p>Hasta 100 organizaciones por página.</p>
        {organizations.map((item) => (
          <div className="security-row" key={item.id}>
            <span>
              {item.name} · {item.slug} ·{" "}
              {item.status === "ACTIVE" ? "Activa" : "Suspendida"}
            </span>
            <button
              className="button button-secondary"
              onClick={() =>
                void change(
                  `organizations/${encodeURIComponent(item.id)}/status`,
                  "PATCH",
                  { status: item.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
                )
              }
            >
              {item.status === "ACTIVE" ? "Suspender" : "Reactivar"}
            </button>
          </div>
        ))}
        <Pagination
          page={orgPage}
          hasMore={more.organizations}
          onChange={setOrgPage}
          label="organizaciones"
        />
      </section>
      <section className="card security-card">
        <h2>Usuarios</h2>
        <p>
          Hasta 100 usuarios por página. Las cuentas propietarias y los
          superadministradores están protegidos.
        </p>
        {users.map((item) => (
          <div className="security-row" key={item.id}>
            <span>
              {item.displayName || "Sin nombre"} · {item.email} ·{" "}
              {item.isActive ? "Activo" : "Suspendido"}
              {item.isSuperAdmin ? " · Superadministrador" : ""}
            </span>
            {!item.isSuperAdmin && (
              <button
                className="button button-secondary"
                onClick={() =>
                  void change(
                    `users/${encodeURIComponent(item.id)}/status`,
                    "PATCH",
                    { isActive: !item.isActive },
                  )
                }
              >
                {item.isActive ? "Suspender" : "Reactivar"}
              </button>
            )}
          </div>
        ))}
        <Pagination
          page={userPage}
          hasMore={more.users}
          onChange={setUserPage}
          label="usuarios"
        />
      </section>
      <section className="card security-card">
        <h2>Auditoría global</h2>
        <p>Hasta 100 registros por página.</p>
        {audit.map((item) => (
          <p key={item.id}>
            {item.action} · actor: {item.actorId ?? "sistema"} · organización:{" "}
            {item.organizationId ?? "global"} · {item.subjectType}{" "}
            {item.subjectId} ·{" "}
            {new Date(item.createdAt).toLocaleString("es-CO", {
              timeZone: "America/Bogota",
            })}
          </p>
        ))}
        <Pagination
          page={auditPage}
          hasMore={more.audit}
          onChange={setAuditPage}
          label="auditoría"
        />
      </section>
    </div>
  );
}

function Pagination({
  page,
  hasMore,
  onChange,
  label,
}: {
  page: number;
  hasMore: boolean;
  onChange: (page: number) => void;
  label: string;
}) {
  return (
    <div className="security-actions">
      <button
        className="button button-secondary"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
        aria-label={`Página anterior de ${label}`}
      >
        Anterior
      </button>
      <span>Página {page + 1}</span>
      <button
        className="button button-secondary"
        disabled={!hasMore}
        onClick={() => onChange(page + 1)}
        aria-label={`Página siguiente de ${label}`}
      >
        Siguiente
      </button>
    </div>
  );
}
