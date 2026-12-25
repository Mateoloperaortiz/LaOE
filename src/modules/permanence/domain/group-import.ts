import { requireFound } from "@/db/rows";
import type { Actor } from "@/db/tx";
import { findMembersByEmails } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { getGroupDetail } from "./group-reads";
import { addMembersAs } from "./groups";
import { parseGroupCsv } from "./groups-pure";

// Importación de miembros a un grupo desde un CSV de correos.

interface ImportPreviewRow {
  email: string;
  personId: string | null;
  name: string;
  outcome: "ADD" | "ALREADY" | "INACTIVE" | "UNKNOWN";
}

interface ImportPreview {
  rows: ImportPreviewRow[];
  add: number;
  already: number;
  inactive: number;
  unknown: number;
}

function withCounts(rows: ImportPreviewRow[]): ImportPreview {
  const countOf = (outcome: ImportPreviewRow["outcome"]) =>
    rows.filter((row) => row.outcome === outcome).length;
  return {
    rows,
    add: countOf("ADD"),
    already: countOf("ALREADY"),
    inactive: countOf("INACTIVE"),
    unknown: countOf("UNKNOWN"),
  };
}

/** Lee el CSV (columna CORREO), cruza con el roster y clasifica cada fila; no escribe nada. */
export async function previewMemberImport(
  groupId: string,
  csvText: string,
): Promise<ImportPreview> {
  const emails = parseGroupCsv(csvText);
  if (emails.length === 0) {
    throw new DomainError(t("T-755"));
  }
  const detail = requireFound(await getGroupDetail(groupId));
  const current = new Set(
    detail.members.filter((member) => member.leftAt === null).map((member) => member.personId),
  );
  const found = await findMembersByEmails(emails);
  const rows = emails.map((email): ImportPreviewRow => {
    const person = found.get(email);
    if (!person) {
      return { email, personId: null, name: "", outcome: "UNKNOWN" };
    }
    const outcomeIfAbsent = person.status === "ACTIVE" ? "ADD" : "INACTIVE";
    return {
      email,
      personId: person.id,
      name: person.fullName,
      outcome: current.has(person.id) ? "ALREADY" : outcomeIfAbsent,
    };
  });
  return withCounts(rows);
}

/** Aplica la vista previa: solo las filas ADD. Devuelve la vista con lo que de verdad entró. */
export async function applyMemberImportAs(actor: Actor, groupId: string, csvText: string) {
  const preview = await previewMemberImport(groupId, csvText);
  const ids = preview.rows.flatMap((row) =>
    row.outcome === "ADD" && row.personId ? [row.personId] : [],
  );
  if (ids.length === 0) {
    return { ...preview, added: 0 };
  }
  const result = await addMembersAs(actor, groupId, ids);
  // Quien entró por otro lado entre la vista previa y el clic ya estaba: la pantalla lo dice así.
  const already = new Set(result.already);
  const rows = preview.rows.map((row) =>
    row.personId !== null && already.has(row.personId)
      ? { ...row, outcome: "ALREADY" as const }
      : row,
  );
  return { ...withCounts(rows), added: result.added };
}
