export interface User {
  id: string;
  displayName: string | null;
  email: string;
  emailVerifiedAt: string | null;
  isSuperAdmin?: boolean;
}
export async function currentUser(): Promise<User | null> {
  const response = await fetch("/api/auth/me", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("No se pudo comprobar la sesión.");
  return ((await response.json()) as { user: User }).user;
}
