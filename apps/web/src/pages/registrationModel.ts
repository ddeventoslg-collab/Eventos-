import type { Definition } from "../../../api/src/modules/formSchema";
import {
  statusLabels,
  type Person,
} from "../../../api/src/modules/registrationData";
export type Row = Person & {
  id: string;
  versionId: string;
  createdAt: string;
  manual: boolean;
  status: keyof typeof statusLabels;
};
export type Option = {
  name: string;
  id: string;
  timezone: string;
  startsAt: string | null;
  status: string;
};
type Version = { id: string; number: number; definition: Definition };
export type PanelData = {
  rows: Row[];
  versions: Version[];
  version: Version | null;
  forms: { id: string; title: string; published: number }[];
  publicSlug: string;
  used: number;
  capacity: number | null;
  open: boolean;
  rights: { read: boolean; manage: boolean; configure: boolean; qr: boolean };
  settings: {
    accepting: boolean;
    uniqueEmail: boolean;
    opensAt: string | null;
    closesAt: string | null;
    registrationFormId: string | null;
  };
};
export function downloadCsv(rows: Row[], versions: Version[]) {
  const ids = new Set(rows.map((r) => r.versionId));
  const fields = versions
    .filter((v) => ids.has(v.id))
    .flatMap((v) =>
      v.definition.fields
        .filter((f) => !["heading", "divider"].includes(f.type))
        .map((f) => ({
          id: f.id,
          version: v.id,
          title: v.definition.title + " v" + v.number + " · " + f.label,
        })),
    );
  function cell(value: string) {
    const safe = /^[\s\p{Cc}\p{Cf}]*[=+@-]/u.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  const lines = [
    [
      "Referencia",
      "Nombre",
      "Correo",
      "Estado",
      "Fecha UTC",
      "Origen",
      "Versión",
      ...fields.map((f) => f.title),
    ],
    ...rows.map((r) => [
      r.id,
      r.name,
      r.email,
      statusLabels[r.status],
      r.createdAt,
      r.manual ? "Manual" : "Portal",
      r.versionId,
      ...fields.map((f) =>
        r.versionId === f.version ? r.answers[f.id]?.join(" | ") || "" : "",
      ),
    ]),
  ];
  const blob = new Blob(
    ["\uFEFF", lines.map((line) => line.map(cell).join(";")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "participantes.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
