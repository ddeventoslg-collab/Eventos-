import { z } from "zod";

export const memberRoles = [
  "OWNER",
  "ADMIN",
  "ORGANIZER",
  "ACCREDITATION_OPERATOR",
  "COLLABORATOR",
  "PARTICIPANT",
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
  "members:invite",
  "members:update",
  "members:remove",
  "organization:audit",
  "events:create",
  "events:read",
  "events:update",
  "events:archive",
  "forms:manage",
  "registrations:manage",
  "participants:read",
  "qr:generate",
  "qr:scan",
  "attendance:manage",
  "certificates:revoke",
  "emails:send",
  "emails:manage",
  "emails:connect",
  "emails:disconnect-own",
  "emails:select-sender",
  "emails:history",
  "reports:read",
]);
export type Permission = z.infer<typeof permissionSchema>;

const rolePermissions: Record<MemberRole, readonly Permission[]> = {
  OWNER: permissionSchema.options,
  ADMIN: permissionSchema.options,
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

export function hasPermission(
  role: MemberRole,
  permission: Permission,
  overrides?: unknown,
): boolean {
  if (role === "OWNER") return true;
  if (
    (overrides === null || overrides === undefined) &&
    role === "COLLABORATOR"
  )
    return false;
  if (overrides === null || overrides === undefined)
    return rolePermissions[role].includes(permission);
  const parsed = z.array(permissionSchema).safeParse(overrides);
  return (
    parsed.success &&
    parsed.data.includes(permission) &&
    rolePermissions[role].includes(permission)
  );
}

export function permittedForRole(role: MemberRole): readonly Permission[] {
  return rolePermissions[role];
}

/** Authorization requires a membership obtained from the database, not caller-supplied role data. */
export function authorizeMembership(
  membership: {
    organizationId: string;
    userId: string;
    role: MemberRole;
    isActive: boolean;
    permissions?: unknown;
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
    hasPermission(membership.role, permission, membership.permissions),
  );
}

export function canAssignRole(actor: MemberRole, target: MemberRole): boolean {
  if (actor === "OWNER") return target !== "OWNER";
  if (actor === "ADMIN")
    return [
      "ORGANIZER",
      "ACCREDITATION_OPERATOR",
      "COLLABORATOR",
      "PARTICIPANT",
    ].includes(target);
  return false;
}
