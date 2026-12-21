import { createContext, useContext } from "react";
export type Organization = {
  id: string;
  name: string;
  slug: string;
  shortName: string | null;
  type: string;
  description: string | null;
  country: string;
  region: string | null;
  city: string | null;
  contactEmail: string | null;
  phone: string | null;
  website: string | null;
  timezone: string;
  language: string;
  primaryColor: string;
  logo: string | null;
  role: string;
  permissions?: string[] | null;
};
type State = {
  organizations: Organization[];
  active: Organization | null;
  select: (id: string) => Promise<void>;
  refresh: (selectId?: string) => Promise<void>;
};
export const Context = createContext<State | null>(null);
export function useOrganizations() {
  const context = useContext(Context);
  if (!context) throw new Error("Contexto ausente");
  return context;
}
