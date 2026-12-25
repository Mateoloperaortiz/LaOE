import ExcelJS from "exceljs";
import { t } from "@/shared/copy";
import { parseCsv } from "@/shared/lib/csv";
import { DomainError } from "@/shared/lib/errors";

// Lee el archivo del roster (CSV o la primera hoja de un XLSX) como celdas de texto.

export const ROSTER_MAX_BYTES = 5 * 1024 * 1024;

export const ROSTER_FORMATS = ["csv", "xlsx"] as const;
export type RosterFormat = (typeof ROSTER_FORMATS)[number];

export function rosterFormat(filename: string, contentType: string): RosterFormat | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".xlsx") || contentType.includes("spreadsheetml")) {
    return "xlsx";
  }
  if (lower.endsWith(".csv") || contentType.includes("csv") || contentType === "text/plain") {
    return "csv";
  }
  return null;
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) throw new DomainError(t("T-2082"));
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "object") {
    if ("richText" in value) {
      return value.richText.map((part) => part.text).join("");
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text;
    }
    if ("result" in value) {
      return cellText(value.result);
    }
    return "";
  }
  return String(value);
}

export async function readRosterCells(
  bytes: Uint8Array,
  format: RosterFormat,
): Promise<string[][]> {
  if (format === "csv") {
    return parseCsv(new TextDecoder("utf-8").decode(bytes));
  }
  const workbook = new ExcelJS.Workbook();
  const buffer = Buffer.from(bytes) as unknown as Parameters<typeof workbook.xlsx.load>[0];
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return [];
  }
  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells = Array.isArray(row.values) ? row.values.slice(1) : [];
    // ExcelJS deja huecos en las celdas vacías: Array.from los recorre y .map no.
    rows.push(Array.from(cells, (value) => cellText(value).trim()));
  });
  return rows;
}
