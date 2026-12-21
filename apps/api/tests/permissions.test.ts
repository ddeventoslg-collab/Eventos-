import { describe, expect, it } from "vitest";
import {
  authorizeMembership,
  canAssignRole,
  hasPermission,
} from "../src/security/permissions.js";

describe("política de permisos por organización", () => {
  const membership = {
    organizationId: "org-ficticia-a",
    userId: "usuario-ficticio",
    role: "ADMIN" as const,
    isActive: true,
    organization: { status: "ACTIVE" as const },
  };
  it("solo autoriza la membresía activa y coincidente con la organización y usuario", () => {
    expect(
      authorizeMembership(
        membership,
        "usuario-ficticio",
        "org-ficticia-a",
        "members:manage",
      ),
    ).toBe(true);
    expect(
      authorizeMembership(
        membership,
        "usuario-ficticio",
        "org-ficticia-b",
        "members:manage",
      ),
    ).toBe(false);
    expect(
      authorizeMembership(
        membership,
        "otro-usuario",
        "org-ficticia-a",
        "members:manage",
      ),
    ).toBe(false);
    expect(
      authorizeMembership(
        { ...membership, isActive: false },
        "usuario-ficticio",
        "org-ficticia-a",
        "members:manage",
      ),
    ).toBe(false);
    expect(
      authorizeMembership(
        { ...membership, organization: { status: "SUSPENDED" } },
        "usuario-ficticio",
        "org-ficticia-a",
        "members:manage",
      ),
    ).toBe(false);
  });
  it("impide asignar propiedad y escalar al nivel de administrador", () => {
    expect(canAssignRole("ADMIN", "OWNER")).toBe(false);
    expect(canAssignRole("ADMIN", "ADMIN")).toBe(false);
    expect(canAssignRole("ADMIN", "ORGANIZER")).toBe(true);
    expect(canAssignRole("ORGANIZER", "ADMIN")).toBe(false);
    expect(canAssignRole("OWNER", "OWNER")).toBe(false);
  });
});

describe("permisos de membresía", () => {
  it("niega permisos de colaboradores salvo concesión explícita y respeta límites del rol", () => {
    expect(hasPermission("COLLABORATOR", "events:read", null)).toBe(false);
    expect(hasPermission("COLLABORATOR", "events:read", ["events:read"])).toBe(
      true,
    );
    expect(
      hasPermission("COLLABORATOR", "members:manage", ["members:manage"]),
    ).toBe(false);
    expect(
      hasPermission("PARTICIPANT", "organization:read", ["organization:read"]),
    ).toBe(false);
    expect(hasPermission("ORGANIZER", "events:read", ["members:manage"])).toBe(
      false,
    );
    expect(hasPermission("ADMIN", "events:read", "malformado")).toBe(false);
  });

  it("impide que administradores deleguen propiedad o se eleven", () => {
    expect(canAssignRole("ADMIN", "OWNER")).toBe(false);
    expect(canAssignRole("ADMIN", "ADMIN")).toBe(false);
    expect(canAssignRole("OWNER", "ADMIN")).toBe(true);
  });
});
