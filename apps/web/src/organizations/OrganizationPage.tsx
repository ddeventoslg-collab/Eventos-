import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useOrganizations, type Organization } from "./state";

const types = [
  ["UNIVERSITY", "Universidad"],
  ["STUDENT_ASSOCIATION", "Asociación estudiantil"],
  ["EDUCATION", "Institución educativa"],
  ["COMPANY", "Empresa"],
  ["FOUNDATION", "Fundación"],
  ["RELIGIOUS", "Organización religiosa"],
  ["INDEPENDENT", "Organizador independiente"],
  ["OTHER", "Otra organización"],
];
const labels: Array<[keyof Organization, string, string]> = [
  ["name", "Nombre", "text"],
  ["shortName", "Nombre abreviado", "text"],
  ["slug", "Identificador (slug)", "text"],
  ["description", "Descripción", "text"],
  ["country", "País", "text"],
  ["region", "Departamento o región", "text"],
  ["city", "Ciudad", "text"],
  ["contactEmail", "Correo de contacto", "email"],
  ["phone", "Teléfono", "tel"],
  ["website", "Página web", "url"],
  ["timezone", "Zona horaria", "text"],
  ["language", "Idioma", "text"],
  ["primaryColor", "Color institucional", "color"],
];
export function OrganizationForm({ create = false }: { create?: boolean }) {
  const { active, refresh } = useOrganizations();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const initial = create ? null : active;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved("");
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries([
      ...labels.map(([key]) => [key, form.get(key) ?? ""]),
      ["type", form.get("type")],
    ]);
    try {
      const response = await fetch(
        create
          ? "/api/organizations"
          : `/api/organizations/${encodeURIComponent(active!.id)}`,
        {
          method: create ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        organization?: Organization;
      };
      if (!response.ok || !result.organization)
        throw new Error(result.error || "No se pudo guardar.");
      await refresh(create ? result.organization.id : undefined);
      if (create) navigate("/app", { replace: true });
      else setSaved("Cambios guardados.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    } finally {
      setBusy(false);
    }
  }
  async function logo(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !active) return;
    if (
      file.size > 300000 ||
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      setError("Selecciona un PNG, JPEG o WebP de hasta 300 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const response = await fetch(
          `/api/organizations/${encodeURIComponent(active.id)}/logo`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data: reader.result }),
          },
        );
        if (!response.ok) throw new Error("No se pudo guardar el logotipo.");
        await refresh();
        setSaved("Logotipo actualizado.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error de conexión.");
      }
    };
    reader.readAsDataURL(file);
  }
  async function archive() {
    if (
      !active ||
      !window.confirm(
        "¿Archivar esta organización? Dejará de estar disponible.",
      )
    )
      return;
    try {
      const response = await fetch(
        `/api/organizations/${encodeURIComponent(active.id)}/archive`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      if (!response.ok) throw new Error("No se pudo archivar.");
      await refresh();
      navigate("/app");
    } catch {
      setError("No se pudo archivar la organización.");
    }
  }
  return (
    <div className="page workspace-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span /> ESPACIO DE TRABAJO
          </div>
          <h1>
            {create ? "Crea tu organización" : "Configuración de organización"}
          </h1>
          <p>
            {create
              ? "Configura un espacio para reunir a tu equipo y tus eventos."
              : "Actualiza la información de tu espacio de trabajo."}
          </p>
        </div>
      </div>
      <section className="card security-card">
        {create && (
          <p>
            ¿Tienes una invitación?{" "}
            <Link to="/app/invitaciones">Introduce el código</Link>. Tu correo
            debe estar verificado.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">{saved}</p>}
        <form
          className="organization-form"
          onSubmit={submit}
          key={initial?.id ?? "new"}
        >
          {labels.map(([key, label, type]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                type={type}
                required={
                  key === "name" ||
                  key === "slug" ||
                  key === "country" ||
                  key === "timezone" ||
                  key === "language"
                }
                defaultValue={
                  (initial?.[key] as string | null) ??
                  (key === "country"
                    ? "Colombia"
                    : key === "timezone"
                      ? "America/Bogota"
                      : key === "language"
                        ? "es"
                        : key === "primaryColor"
                          ? "#385de4"
                          : "")
                }
              />
            </label>
          ))}
          <label>
            Tipo de organización
            <select name="type" defaultValue={initial?.type ?? "OTHER"}>
              {types.map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="button button-primary"
            disabled={busy}
            type="submit"
          >
            {busy
              ? "Guardando..."
              : create
                ? "Crear organización"
                : "Guardar cambios"}
          </button>
        </form>
        {!create && active && (
          <div className="organization-extra">
            <label>
              Logotipo (PNG, JPEG o WebP; máximo 300 KB)
              <input
                aria-label="Logotipo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void logo(e)}
              />
            </label>
            <p>El correo de contacto no autoriza envíos desde esa cuenta.</p>
            {active.role === "OWNER" && (
              <button
                className="button button-secondary"
                onClick={() => void archive()}
              >
                Archivar organización
              </button>
            )}
            <Link className="text-link" to="/app/organizaciones/nueva">
              Crear otra organización
            </Link>
          </div>
        )}
      </section>
      <ArchivedOrganizations />
    </div>
  );
}

function ArchivedOrganizations() {
  const { refresh } = useOrganizations();
  const navigate = useNavigate();
  const [items, setItems] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/organizations/archived", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            "No se pudieron consultar las organizaciones archivadas.",
          );
        return (await response.json()) as {
          organizations: Array<{ id: string; name: string }>;
        };
      })
      .then((result) => {
        if (active) setItems(result.organizations);
      })
      .catch(() => {
        if (active)
          setError("No se pudieron consultar las organizaciones archivadas.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function restore(item: { id: string; name: string }) {
    if (!window.confirm(`¿Restaurar la organización ${item.name}?`)) return;
    setBusy(item.id);
    setError("");
    try {
      const response = await fetch(
        `/api/organizations/${encodeURIComponent(item.id)}/restore`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirm: true }),
        },
      );
      if (!response.ok)
        throw new Error("No se pudo restaurar la organización.");
      await refresh(item.id);
      navigate("/app");
    } catch {
      setError(
        "No se pudo restaurar la organización. Comprueba que siga disponible.",
      );
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="card security-card">
      <h2>Organizaciones archivadas</h2>
      <p>
        Solo puedes restaurar organizaciones que archivó su propietario. Las
        suspensiones administrativas requieren revisión de la plataforma.
      </p>
      {loading && <p role="status">Cargando organizaciones archivadas...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !items.length && !error && (
        <p>No tienes organizaciones disponibles para restaurar.</p>
      )}
      {items.map((item) => (
        <div className="security-row" key={item.id}>
          <span>{item.name}</span>
          <button
            className="button button-secondary"
            disabled={Boolean(busy)}
            onClick={() => void restore(item)}
          >
            {busy === item.id ? "Restaurando..." : "Restaurar organización"}
          </button>
        </div>
      ))}
    </section>
  );
}
