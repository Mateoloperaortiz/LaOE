import { stripAccents } from "@/shared/lib/accents";

// Reglas puras del roster (13-importacion-del-roster.md, ADR-029, ADR-034): lectura del CSV, mapeo de
// columnas, validación fila por fila y diff contra lo existente. Sin I/O.

export const ROSTER_COLUMNS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "program",
  "committees",
  "entry",
  "status",
  "role",
  "transfer",
  "personalEmail",
  "notes",
  "documentType",
  "documentNumber",
  "epikId",
  "birthDate",
] as const;

export type RosterColumn = (typeof ROSTER_COLUMNS)[number];

/** Cabeceras que se reconocen (ya normalizadas: mayúsculas, sin tildes); la primera es el nombre oficial. */
export const HEADER_ALIASES: Record<RosterColumn, string[]> = {
  firstName: ["NOMBRE", "NOMBRES"],
  lastName: ["APELLIDO", "APELLIDOS"],
  email: ["CORREO", "CORREO INSTITUCIONAL", "EMAIL", "E-MAIL"],
  phone: ["CELULAR", "TELEFONO", "CEL"],
  program: ["PREGRADO", "PROGRAMA", "CARRERA"],
  committees: ["COMITES", "COMITE"],
  entry: ["ENTRADA A LA OE", "ENTRADA", "SEMESTRE DE INGRESO", "INGRESO", "INGRESO A LA OE"],
  status: ["ESTADO"],
  role: ["CARGO", "CARGOS"],
  transfer: ["TRANSFERENCIA"],
  personalEmail: ["CORREO PERSONAL", "EMAIL PERSONAL"],
  notes: ["OBSERVACIONES", "OBSERVACION", "NOTAS"],
  documentType: ["TIPO DE DOCUMENTO"],
  documentNumber: ["DOCUMENTO", "NUMERO DE DOCUMENTO"],
  epikId: ["ID EPIK", "ID DE EPIK"],
  birthDate: ["FECHA DE NACIMIENTO"],
};

export function normalizeHeader(raw: string): string {
  return stripAccents(raw)
    .replace(/[^A-Za-z0-9 -]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

export function detectMapping(headers: string[]): Array<RosterColumn | null> {
  const used = new Set<RosterColumn>();
  return headers.map((header) => {
    const normalized = normalizeHeader(header);
    for (const column of ROSTER_COLUMNS) {
      if (!used.has(column) && HEADER_ALIASES[column].includes(normalized)) {
        used.add(column);
        return column;
      }
    }
    return null;
  });
}

export interface RosterRowInput {
  row: number;
  values: Partial<Record<RosterColumn, string>>;
}

/** Filas de datos (sin la cabecera) como valores por columna mapeada; las filas vacías se saltan. */
export function rowsFromCells(
  cells: string[][],
  mapping: Array<RosterColumn | null>,
): RosterRowInput[] {
  const inputs: RosterRowInput[] = [];
  cells.slice(1).forEach((line, index) => {
    const values: Partial<Record<RosterColumn, string>> = {};
    mapping.forEach((column, position) => {
      if (column) {
        values[column] = (line[position] ?? "").trim();
      }
    });
    if (Object.values(values).some((value) => value !== "")) {
      inputs.push({ row: index + 2, values });
    }
  });
  return inputs;
}
