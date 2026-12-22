import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useOutletContext,
} from "react-router-dom";
import { Context, useOrganizations, type Organization } from "./state";
export function OrganizationProvider({ children }: { children: ReactNode }) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const refresh = useCallback(async (selectId?: string) => {
    const response = await fetch("/api/organizations", { cache: "no-store" });
    if (!response.ok)
      throw new Error("No se pudieron consultar las organizaciones.");
    const list = ((await response.json()) as { organizations: Organization[] })
      .organizations;
    const saved = selectId ?? sessionStorage.getItem("eventflow-organization");
    const selected = list.find((item) => item.id === saved) ?? list[0] ?? null;
    setOrganizations(list);
    setActiveId(selected?.id ?? null);
    if (selected) sessionStorage.setItem("eventflow-organization", selected.id);
    else sessionStorage.removeItem("eventflow-organization");
    setState("ready");
  }, []);
  useEffect(() => {
    void Promise.resolve()
      .then(() => refresh())
      .catch(() => setState("error"));
  }, [refresh]);
  const select = useCallback(async (id: string) => {
    const response = await fetch(
      `/api/organizations/${encodeURIComponent(id)}`,
      { cache: "no-store" },
    );
    if (!response.ok) throw new Error("Organización no disponible.");
    const { organization } = (await response.json()) as {
      organization: Organization;
    };
    setOrganizations((items) =>
      items.map((item) => (item.id === id ? organization : item)),
    );
    sessionStorage.setItem("eventflow-organization", id);
    setActiveId(id);
  }, []);
  const value = useMemo(
    () => ({
      organizations,
      active: organizations.find((item) => item.id === activeId) ?? null,
      select,
      refresh,
    }),
    [organizations, activeId, select, refresh],
  );
  if (state === "loading")
    return <p role="status">Cargando organizaciones...</p>;
  if (state === "error")
    return (
      <p role="alert">
        No se pudieron consultar las organizaciones.{" "}
        <button
          onClick={() => {
            setState("loading");
            void refresh().catch(() => setState("error"));
          }}
        >
          Reintentar
        </button>
      </p>
    );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function WorkspaceGuard() {
  const { active } = useOrganizations();
  const location = useLocation();
  const parentContext = useOutletContext();
  if (
    !active &&
    ![
      "/app/organizaciones/nueva",
      "/app/perfil",
      "/app/invitaciones",
      "/app/plataforma",
    ].includes(location.pathname)
  )
    return <Navigate to="/app/organizaciones/nueva" replace />;
  return <Outlet context={parentContext} />;
}
export function OrganizationLayout() {
  return (
    <OrganizationProvider>
      <WorkspaceGuard />
    </OrganizationProvider>
  );
}
export function InvitationNotice() {
  return (
    <p>
      ¿Tienes una invitación? La aceptación estará disponible en una próxima
      subfase. <Link to="/app/perfil">Seguridad de la cuenta</Link>
    </p>
  );
}
