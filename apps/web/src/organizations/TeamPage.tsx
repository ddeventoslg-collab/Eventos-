import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useOrganizations } from "./state";

type Member = {
  id: string;
  role: string;
  isActive: boolean;
  permissions: string[] | null;
  createdAt: string;
  user: { displayName: string | null; email: string };
};
type Invitation = {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
};
type Audit = {
  id: string;
  actorId: string | null;
  action: string;
  subjectType: string;
  subjectId: string | null;
  createdAt: string;
};
const roles = [
  "ADMIN",
  "ORGANIZER",
  "ACCREDITATION_OPERATOR",
  "COLLABORATOR",
  "PARTICIPANT",
];
const available: Record<string, string[]> = {
  ADMIN: [
    "organization:read",
    "organization:manage",
    "members:read",
    "members:manage",
    "members:invite",
    "members:update",
    "members:remove",
    "organization:audit",
  ],
  ORGANIZER: [
    "organization:read",
    "events:manage",
    "events:create",
    "events:read",
    "events:update",
    "events:archive",
    "forms:manage",
    "registrations:manage",
    "participants:read",
    "participants:manage",
    "qr:generate",
    "attendance:manage",
    "certificates:manage",
    "certificates:revoke",
    "communications:manage",
    "emails:send",
    "emails:connect",
    "emails:disconnect-own",
    "emails:select-sender",
    "emails:history",
    "reports:read",
  ],
  ACCREDITATION_OPERATOR: [
    "organization:read",
    "accreditations:operate",
    "qr:scan",
    "attendance:manage",
  ],
  COLLABORATOR: [
    "organization:read",
    "events:manage",
    "events:create",
    "events:read",
    "events:update",
    "events:archive",
    "forms:manage",
    "registrations:manage",
    "participants:read",
    "participants:manage",
    "qr:generate",
    "qr:scan",
    "attendance:manage",
    "accreditations:operate",
    "certificates:manage",
    "certificates:revoke",
    "communications:manage",
    "emails:send",
    "emails:connect",
    "emails:disconnect-own",
    "emails:select-sender",
    "emails:history",
    "reports:read",
  ],
  PARTICIPANT: [],
};
available.ADMIN = [
  ...new Set([
    ...available.ADMIN!,
    ...available.ORGANIZER!,
    ...available.ACCREDITATION_OPERATOR!,
    ...available.COLLABORATOR!,
    "emails:manage",
  ]),
];
const label: Record<string, string> = {
  OWNER: "Propietario",
  ADMIN: "Administrador",
  ORGANIZER: "Organizador",
  ACCREDITATION_OPERATOR: "Operador",
  COLLABORATOR: "Colaborador",
  PARTICIPANT: "Participante",
};
export function TeamRoute() {
  const { active } = useOrganizations();
  return <TeamPage key={active?.id} />;
}
export function TeamPage() {
  const { active, refresh } = useOrganizations();
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [role, setRole] = useState("ORGANIZER");
  const [selected, setSelected] = useState<string[]>([]);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const can = (permission: string) =>
    active?.role === "OWNER" ||
    (active?.role === "ADMIN" &&
      (active.permissions == null || active.permissions.includes(permission)));
  const base = `/api/organizations/${encodeURIComponent(active?.id ?? "")}/team`;
  const load = useCallback(async () => {
    if (!active) return;
    try {
      const [m, i, a] = await Promise.all([
        fetch(`${base}/members`),
        fetch(`${base}/invitations`),
        fetch(`${base}/audit`),
      ]);
      if (!m.ok || !i.ok)
        throw new Error("No tienes permiso para consultar el equipo.");
      setMembers(((await m.json()) as { members: Member[] }).members);
      setInvitations(
        ((await i.json()) as { invitations: Invitation[] }).invitations,
      );
      if (a.ok) setAudit(((await a.json()) as { items: Audit[] }).items);
      else setAudit([]);
      setError("");
    } catch (e) {
      setMembers([]);
      setInvitations([]);
      setAudit([]);
      setError(e instanceof Error ? e.message : "Error de conexión.");
    }
  }, [active, base]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  async function post(path: string, body: object, method = "POST") {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const result = (await response.json()) as { error?: string };
      throw new Error(result.error || "Operación no autorizada.");
    }
    return response;
  }
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    setNotice("");
    try {
      const response = await post("/invitations", {
        email: data.get("email"),
        role,
        permissions: selected,
      });
      const result = (await response.json()) as { token?: string };
      setToken(result.token ?? "");
      setNotice(
        result.token
          ? "Invitación creada. El código de prueba se muestra una sola vez."
          : "Invitación creada y enviada.",
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al invitar.");
    }
  }
  async function update(member: Member, values: Partial<Member>) {
    if (!window.confirm("¿Confirmas el cambio de esta membresía?")) return;
    try {
      await post(
        `/members/${encodeURIComponent(member.id)}`,
        {
          role: values.role ?? member.role,
          permissions:
            values.permissions ??
            member.permissions ??
            (member.role === "COLLABORATOR" ? [] : available[member.role]) ??
            [],
          isActive: values.isActive ?? member.isActive,
        },
        "PATCH",
      );
      setNotice("Membresía actualizada.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al actualizar.");
    }
  }
  const filtered = members.filter(
    (m) =>
      `${m.user.displayName ?? ""} ${m.user.email}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === "ALL" ||
        m.role === filter ||
        (filter === "ACTIVE" && m.isActive) ||
        (filter === "SUSPENDED" && !m.isActive)),
  );
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h1>Usuarios y colaboradores</h1>
          <p>Administra el equipo de {active?.name}.</p>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <section className="card security-card">
        <h2>Miembros</h2>
        <div className="security-actions">
          <label>
            Buscar{" "}
            <input value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label>
            Filtrar{" "}
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="ALL">Todos</option>
              <option value="ACTIVE">Activos</option>
              <option value="SUSPENDED">Suspendidos</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {label[r]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Miembro</th>
                <th>Rol</th>
                <th>Estado</th>
                <th>Incorporación</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((member) => (
                <tr key={member.id}>
                  <td>
                    {member.user.displayName || "Sin nombre"}
                    <br />
                    {member.user.email}
                  </td>
                  <td>{label[member.role] ?? member.role}</td>
                  <td>{member.isActive ? "Activo" : "Suspendido"}</td>
                  <td>
                    {new Date(member.createdAt).toLocaleDateString("es-CO")}
                  </td>
                  <td>
                    {member.role !== "OWNER" &&
                      (active?.role === "OWNER" || member.role !== "ADMIN") && (
                        <>
                          {can("members:update") && (
                            <>
                              <select
                                aria-label={`Rol de ${member.user.email}`}
                                value={member.role}
                                onChange={(e) =>
                                  void update(member, {
                                    role: e.target.value,
                                    permissions: [],
                                  })
                                }
                              >
                                {roles
                                  .filter(
                                    (r) =>
                                      active?.role === "OWNER" || r !== "ADMIN",
                                  )
                                  .map((r) => (
                                    <option key={r} value={r}>
                                      {label[r]}
                                    </option>
                                  ))}
                              </select>
                              <button
                                className="button button-secondary"
                                onClick={() =>
                                  void update(member, {
                                    isActive: !member.isActive,
                                  })
                                }
                              >
                                {member.isActive ? "Suspender" : "Reactivar"}
                              </button>
                              <MemberPermissions
                                key={`${member.id}-${JSON.stringify(member.permissions)}`}
                                member={member}
                                canGrant={can}
                                onSave={(permissions) =>
                                  void update(member, { permissions })
                                }
                              />
                            </>
                          )}
                          {can("members:remove") && (
                            <button
                              className="button button-secondary"
                              onClick={async () => {
                                if (
                                  !window.confirm(
                                    `¿Retirar a ${member.user.email} de esta organización? Su cuenta personal no se eliminará.`,
                                  )
                                )
                                  return;
                                try {
                                  await post(
                                    `/members/${encodeURIComponent(member.id)}`,
                                    {},
                                    "DELETE",
                                  );
                                  setNotice(
                                    "Miembro retirado de la organización.",
                                  );
                                  await load();
                                } catch (e) {
                                  setError(
                                    e instanceof Error
                                      ? e.message
                                      : "No se pudo retirar.",
                                  );
                                }
                              }}
                            >
                              Retirar
                            </button>
                          )}
                          {active?.role === "OWNER" && member.isActive && (
                            <TransferForm
                              member={member}
                              onTransfer={async (password) => {
                                try {
                                  await post("/transfer", {
                                    memberId: member.id,
                                    password,
                                    confirm: true,
                                  });
                                  setNotice("Propiedad transferida.");
                                  await refresh();
                                  await load();
                                } catch (e) {
                                  setError(
                                    e instanceof Error
                                      ? e.message
                                      : "No se pudo transferir.",
                                  );
                                }
                              }}
                            />
                          )}
                        </>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {can("members:invite") && (
        <section className="card security-card">
          <h2>Invitar colaborador</h2>
          <p>La aceptación requiere una cuenta con correo verificado.</p>
          <form className="organization-form" onSubmit={invite}>
            <label>
              Correo electrónico
              <input name="email" type="email" required />
            </label>
            <label>
              Rol
              <select
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setSelected([]);
                }}
              >
                {roles
                  .filter((r) => active?.role === "OWNER" || r !== "ADMIN")
                  .map((r) => (
                    <option key={r} value={r}>
                      {label[r]}
                    </option>
                  ))}
              </select>
            </label>
            <fieldset>
              <legend>Permisos a conceder</legend>
              {(available[role] ?? []).filter(can).map((permission) => (
                <label key={permission}>
                  <input
                    type="checkbox"
                    checked={selected.includes(permission)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, permission]
                          : selected.filter((p) => p !== permission),
                      )
                    }
                  />
                  {permission}
                </label>
              ))}
            </fieldset>
            <button className="button button-primary">Crear invitación</button>
          </form>
          {token && (
            <div className="auth-notice">
              <span>
                Código de prueba (se muestra una sola vez): <code>{token}</code>
              </span>
            </div>
          )}
        </section>
      )}
      <section className="card security-card">
        <h2>Invitaciones</h2>
        {invitations.length === 0 && <p>Sin invitaciones.</p>}
        {invitations.map((invitation) => (
          <div className="security-row" key={invitation.id}>
            <span>
              {invitation.email} · {label[invitation.role]} ·{" "}
              {invitation.acceptedAt
                ? "Aceptada"
                : invitation.revokedAt
                  ? "Revocada"
                  : new Date(invitation.expiresAt) < new Date()
                    ? "Expirada"
                    : "Pendiente"}
            </span>
            {can("members:invite") &&
              !invitation.acceptedAt &&
              !invitation.revokedAt && (
                <button
                  className="button button-secondary"
                  onClick={async () => {
                    if (!window.confirm("¿Revocar la invitación?")) return;
                    try {
                      await post(`/invitations/${invitation.id}/revoke`, {});
                      await load();
                    } catch {
                      setError("No se pudo revocar.");
                    }
                  }}
                >
                  Revocar
                </button>
              )}
          </div>
        ))}
      </section>
      {can("organization:audit") && (
        <section className="card security-card">
          <h2>Actividad administrativa</h2>
          {audit.map((item) => (
            <p key={item.id}>
              {item.action} · actor: {item.actorId ?? "sistema"} · recurso:{" "}
              {item.subjectType} {item.subjectId} ·{" "}
              {new Date(item.createdAt).toLocaleString("es-CO", {
                timeZone: "America/Bogota",
              })}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}

function MemberPermissions({
  member,
  canGrant,
  onSave,
}: {
  member: Member;
  canGrant: (permission: string) => boolean;
  onSave: (permissions: string[]) => void;
}) {
  const [permissions, setPermissions] = useState(
    member.permissions ??
      (member.role === "COLLABORATOR" ? [] : available[member.role]) ??
      [],
  );
  return (
    <details>
      <summary>Editar permisos</summary>
      {(available[member.role] ?? []).filter(canGrant).map((permission) => (
        <label key={permission}>
          <input
            type="checkbox"
            checked={permissions.includes(permission)}
            onChange={(event) =>
              setPermissions(
                event.target.checked
                  ? [...permissions, permission]
                  : permissions.filter((item) => item !== permission),
              )
            }
          />
          {permission}
        </label>
      ))}
      <button
        className="button button-secondary"
        onClick={() => onSave(permissions)}
      >
        Guardar permisos
      </button>
    </details>
  );
}

function TransferForm({
  member,
  onTransfer,
}: {
  member: Member;
  onTransfer: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  return (
    <details>
      <summary>Transferir propiedad</summary>
      <p>Transferir a {member.user.email} te convertirá en administrador.</p>
      <label>
        Confirma tu contraseña
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <button
        className="button button-secondary"
        disabled={!password}
        onClick={() => {
          if (window.confirm("¿Transferir definitivamente la propiedad?")) {
            void onTransfer(password);
            setPassword("");
          }
        }}
      >
        Confirmar transferencia
      </button>
    </details>
  );
}

export function AcceptInvitation() {
  const [error, setError] = useState("");
  const [initialToken] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    if (window.location.hash)
      window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const { refresh } = useOrganizations();
  const navigate = useNavigate();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = new FormData(event.currentTarget).get("token");
    const response = await fetch("/api/invitations/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (!response.ok) {
      setError("Invitación no disponible o cuenta sin verificar.");
      return;
    }
    await refresh();
    navigate("/app");
  }
  return (
    <div className="page">
      <h1>Aceptar invitación</h1>
      <p>
        Se requiere iniciar sesión con una cuenta cuyo correo haya sido
        verificado.
      </p>
      {error && <p role="alert">{error}</p>}
      <form className="organization-form" onSubmit={submit}>
        <label>
          Código de invitación
          <input
            name="token"
            required
            autoComplete="off"
            defaultValue={initialToken}
          />
        </label>
        <button className="button button-primary">Aceptar invitación</button>
      </form>
    </div>
  );
}
