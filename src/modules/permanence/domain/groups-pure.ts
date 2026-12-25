import { stripAccents } from "@/shared/lib/accents";
import { parseCsv } from "@/shared/lib/csv";

// El CSV de miembros trae una columna `CORREO` o, sin cabecera, una columna de correos (ADR-036).

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeHeader(value: string): string {
  return stripAccents(value).trim().toLowerCase();
}

export function parseGroupCsv(text: string): string[] {
  const rows = parseCsv(text);
  const [header] = rows;
  if (!header) {
    return [];
  }
  let column = header.findIndex((cell) =>
    ["correo", "email", "correo institucional", "e-mail"].includes(normalizeHeader(cell)),
  );
  let body = rows.slice(1);
  if (column === -1) {
    // Sin cabecera: la columna que parezca de correos en la primera fila.
    column = header.findIndex((cell) => EMAIL.test(cell.trim()));
    body = rows;
  }
  if (column === -1) {
    return [];
  }
  const seen = new Set<string>();
  const emails: string[] = [];
  for (const row of body) {
    const value = (row[column] ?? "").trim().toLowerCase();
    if (!EMAIL.test(value) || seen.has(value)) {
      continue;
    }
    seen.add(value);
    emails.push(value);
  }
  return emails;
}
