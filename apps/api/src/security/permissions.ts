import { z } from "zod";

export const memberRoles = [
  "OWNER",
  "ADMIN",
  "ORGANIZER",
  "ACCREDITATION_OPERATOR",
] as const;
export type MemberRole = (typeof memberRoles)[number];
export const permissionSchema = z.enum([
  "organization:read",
  "organization:manage",
  "members:read",
  "members:manage",
  "events:manage",
  "participants:manage",
  "certificates:manage",
  "communications:manage",
  "accreditations:operate",
]);
export type Permission = z.infer<typeof permissionSchema>;

const rolePermissions: Record<MemberRole, readonly Permission[]> = {
  OWNER: permissionSchema.options,
  ADMIN: permissionSchema.options,
  ORGANIZER: [
    "organization:read",
    "events:manage",
    "participants:manage",
    "certificates:manage",
    "communications:manage",
  ],
  ACCREDITATION_OPERATOR: ["organization:read", "accreditations:operate"],
};

export function hasPermission(
  role: MemberRole,
  permission: Permission,
): boolean {
  return rolePermissions[role].includes(permission);
}

/** Authorization requires a membership obtained from the database, not caller-supplied role data. */
export function authorizeMembership(
  membership: {
    organizationId: string;
    userId: string;
    role: MemberRole;
    isActive: boolean;
    organization: { status: "ACTIVE" | "SUSPENDED" };
  } | null,
  userId: string,
  organizationId: string,
  permission: Permission,
): boolean {
  return Boolean(
    membership &&
    membership.userId === userId &&
    membership.organizationId === organizationId &&
    membership.isActive &&
    membership.organization.status === "ACTIVE" &&
    hasPermission(membership.role, permission),
  );
}

export function canAssignRole(actor: MemberRole, target: MemberRole): boolean {
  if (actor === "OWNER") return target !== "OWNER";
  if (actor === "ADMIN")
    return target === "ORGANIZER" || target === "ACCREDITATION_OPERATOR";
  return false;
}
