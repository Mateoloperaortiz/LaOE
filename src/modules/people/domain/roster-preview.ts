import { createId } from "@paralleldrive/cuid2";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, runCommand } from "@/db/tx";
import { getEnv } from "@/env";
import {
  createImportJob,
  getImportJob,
  type ImportJobRow,
  type ImportJobType,
  takeImportJobInPreview,
  updateImportJob,
} from "@/modules/system";
import { listAllTerms } from "@/modules/terms";
import { getObject, putObject } from "@/shared/adapters/storage";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import { committee, committeeMembership, membership, membershipTerm, person } from "../schema";
import { MEMBERSHIP_STATUSES } from "./access-pure";
import { type CommitteeRoleRow, listCommitteeRoles } from "./committee-memberships";
import { listLiveRolesByMembership } from "./committee-role-assignments";
import { listAllCommittees, liveCommitteeMembershipIn } from "./committees";
import { isNewAfterReturn, lacksCandidacyApproval, leadershipContext } from "./inhabilities";
import {
  type HeldRole,
  INHABILITY_CODES,
  type InhabilityCode,
  inhabilities,
  inhabilityLabels,
} from "./inhabilities-pure";
import { honoraryBlockedAmong } from "./membership";
import { committeesToWrite, DIFF_GROUPS, type DiffGroup, diffRoster } from "./roster-diff-pure";
import {
  ROSTER_FORMATS,
  ROSTER_MAX_BYTES,
  type RosterFormat,
  readRosterCells,
  rosterFormat,
} from "./roster-file";
import {
  detectMapping,
  ROSTER_COLUMNS,
  type RosterColumn,
  rowsFromCells,
} from "./roster-file-pure";
import { type ExistingPerson, emailOf, validateRoster } from "./roster-pure";

/** Un trabajo de otro tipo no existe para el roster, esté en el estado que esté (ADR-116). */
export const ROSTER_JOB: ImportJobType = "ROSTER";

const columnSchema = z.enum(ROSTER_COLUMNS).nullable();
const mappingSchema = z.array(columnSchema);
const mappingInputSchema = mappingSchema.max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") });

/** El formulario valida la cantidad antes de construir el mapeo (ADR-146). */
export const rosterColumnCountSchema = z.coerce
  .number()
  .int()
  .min(0)
  .max(MAX_INPUT_COLLECTION_ITEMS);

const previewRowSchema = z.object({
  row: z.number(),
  email: z.string().nullable(),
  values: z.record(z.string(), z.string()),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  program: z.string().optional(),
  personalEmail: z.string().optional(),
  notes: z.string().optional(),
  documentType: z.string().optional(),
  documentNumber: z.string().optional(),
  epikId: z.string().optional(),
  birthDate: z.string().optional(),
  committees: z
    .array(
      z.object({
        committeeId: z.string(),
        slug: z.string(),
        name: z.string(),
        roleCode: z.string(),
        roles: z
          .array(
            z.object({
              roleCode: z.string(),
              coDirector: z.boolean().default(false),
              newLabel: z.string().optional(),
            }),
          )
          .default([]),
        newRoleLabel: z.string().optional(),
      }),
    )
    .optional(),
  entryTerm: z.string().optional(),
  status: z.enum(MEMBERSHIP_STATUSES).optional(),
  probation: z.boolean().optional(),
  transferSlug: z.string().nullable().optional(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
  group: z.enum(DIFF_GROUPS),
  changes: z.array(z.enum(ROSTER_COLUMNS)),
});

const leaderProposalSchema = z.object({
  email: z.string(),
  personName: z.string(),
  committeeId: z.string(),
  committeeName: z.string(),
  /** La codirección de General también recibe la propuesta de líder (ADR-058). */
  coDirector: z.boolean().default(false),
});

const previewPayloadSchema = z.object({
  headers: z.array(z.string()),
  mapping: mappingSchema,
  format: z.enum(ROSTER_FORMATS),
  updateMode: z.boolean(),
  missingRequired: z.array(z.enum(ROSTER_COLUMNS)),
  missingTerms: z.array(z.string()),
  unknownRoles: z.array(z.string()),
  rows: z.array(previewRowSchema),
  proposals: z.array(leaderProposalSchema),
});

export type PreviewRow = z.infer<typeof previewRowSchema>;
export type LeaderProposal = z.infer<typeof leaderProposalSchema>;

export interface RosterPreview extends z.infer<typeof previewPayloadSchema> {
  jobId: string;
  filename: string;
  termId: string;
  termCode: string;
  status: ImportJobRow["status"];
  summary: Record<string, unknown>;
  counts: Record<DiffGroup, number>;
}

export const PERSON_COLUMNS = {
  id: person.id,
  firstName: person.firstName,
  lastName: person.lastName,
  phone: person.phone,
  program: person.program,
  personalEmail: person.personalEmail,
  documentType: person.documentType,
  documentNumber: person.documentNumber,
  epikId: person.epikId,
  birthDate: person.birthDate,
};

async function existingByEmail(
  emails: string[],
  termId: string,
): Promise<Map<string, ExistingPerson>> {
  const map = new Map<string, ExistingPerson>();
  if (emails.length === 0) {
    return map;
  }
  const db = getDb();
  const people = await db
    .select({
      ...PERSON_COLUMNS,
      email: person.email,
      firstTermId: membership.firstTermId,
      status: membership.status,
      endReason: membership.endReason,
    })
    .from(person)
    .leftJoin(membership, eq(membership.personId, person.id))
    .where(inArray(person.email, emails));
  const ids = people.map((row) => row.id);
  if (ids.length === 0) {
    return map;
  }
  const [committees, probations, terms, honoraryBlocked] = await Promise.all([
    db
      .select({
        id: committeeMembership.id,
        personId: committeeMembership.personId,
        slug: committee.slug,
        roleCode: committeeMembership.roleCode,
        transferredIn: committeeMembership.transferredIn,
      })
      .from(committeeMembership)
      .innerJoin(committee, eq(committee.id, committeeMembership.committeeId))
      .where(and(inArray(committeeMembership.personId, ids), liveCommitteeMembershipIn(termId))),
    db
      .select({ personId: membershipTerm.personId, probation: membershipTerm.probation })
      .from(membershipTerm)
      .where(
        and(
          inArray(membershipTerm.personId, ids),
          eq(membershipTerm.termId, termId),
          isNull(membershipTerm.committeeId),
        ),
      ),
    listAllTerms(),
    honoraryBlockedAmong(ids),
  ]);
  const roles = await listLiveRolesByMembership(
    db,
    committees.map((item) => item.id),
  );
  for (const { id, email, firstTermId, ...known } of people) {
    map.set(email, {
      ...known,
      personId: id,
      entryTerm: terms.find((term) => term.id === firstTermId)?.code ?? null,
      probation: probations.some((item) => item.personId === id && item.probation),
      honoraryBlocked: honoraryBlocked.has(id),
      committees: committees
        .filter((item) => item.personId === id)
        .map((item) => ({
          slug: item.slug,
          roleCode: item.roleCode,
          roles: (roles.get(item.id) ?? []).map(({ roleCode, coDirector }) => ({
            roleCode,
            coDirector,
          })),
          transferredIn: item.transferredIn,
        })),
    });
  }
  return map;
}

type BuiltPreview = Omit<z.infer<typeof previewPayloadSchema>, "format">;

export type RowCommittees = NonNullable<PreviewRow["committees"]>;

/** Las inhabilidades que la persona tendría con los cargos `wanted`, que reemplazan a los de comité. */
async function rowInhabilities(
  who: ExistingPerson | undefined,
  status: PreviewRow["status"],
  wanted: HeldRole[],
  termId: string,
  entersThisTerm: boolean,
): Promise<InhabilityCode[]> {
  if (!who) {
    return inhabilities({
      existing: [],
      wanted,
      hasBoardAppointment: false,
      isNew: entersThisTerm,
      officeBan: false,
    });
  }
  const context = await leadershipContext(getDb(), who.personId, termId);
  let isNew = context.isNew;
  if (!who.entryTerm) {
    isNew = entersThisTerm;
  } else if (status === "ACTIVE") {
    // Quien la fila vuelve a activo retoma la condición de su licencia, igual que en la aplicación.
    isNew = await isNewAfterReturn(getDb(), who.personId, termId);
  }
  return inhabilities({
    existing: context.existing.filter((role) => role.kind === "MACROEVENT"),
    wanted,
    hasBoardAppointment: context.hasBoardAppointment,
    isNew:
      isNew &&
      (await lacksCandidacyApproval(getDb(), who.personId, termId, wanted, context.existing)),
    officeBan: context.officeBan,
  });
}

/**
 * Avisa en cada fila cuyos cargos chocan con una inhabilidad (ADR-060), y deja en error la de quien
 * necesita el aval de nuevo. Quien no se conoce es nuevo si su ENTRADA es la del término; si es de
 * uno anterior, la fila avisa sin bloquear (ADR-209).
 */
async function warnInhabilities(
  rows: PreviewRow[],
  existing: Map<string, ExistingPerson>,
  roles: CommitteeRoleRow[],
  termId: string,
  termCode: string | undefined,
): Promise<void> {
  const leadership = new Set(roles.filter((role) => role.isLeadership).map((role) => role.code));
  const labels = tLabels("T-2281", INHABILITY_CODES);
  for (const row of rows) {
    if (row.group === "ERROR" || !row.email) {
      continue;
    }
    const who = existing.get(row.email);
    const wanted: HeldRole[] = (committeesToWrite(who, row) ?? []).flatMap((item) =>
      item.roles
        .filter((role) => leadership.has(role.roleCode))
        .map((role) => ({
          kind: "COMMITTEE" as const,
          scopeId: item.committeeId,
          roleCode: role.roleCode,
          coDirector: role.coDirector,
        })),
    );
    if (wanted.length === 0) {
      continue;
    }
    const entersThisTerm = !row.entryTerm || row.entryTerm === termCode;
    const codes = await rowInhabilities(who, row.status, wanted, termId, entersThisTerm);
    if (codes.includes("NEW_MEMBER")) {
      row.group = "ERROR";
      row.errors.push(t("T-5158"));
      continue;
    }
    if (codes.length > 0) {
      row.warnings.push(t("T-2285", { motivos: inhabilityLabels(codes, labels).join("; ") }));
    }
    if (!who?.entryTerm && row.entryTerm && !entersThisTerm) {
      row.warnings.push(t("T-5218", { entrada: row.entryTerm }));
    }
  }
}

/** El nombre de la fila y, donde no lo trae, el guardado (`stored`). */
export function proposalName(
  row: PreviewRow,
  stored: { firstName: string; lastName: string } | undefined,
): string {
  return `${row.firstName ?? stored?.firstName ?? ""} ${row.lastName ?? stored?.lastName ?? ""}`.trim();
}

/**
 * Las propuestas de líder de una fila: una por cada General, titular o codirección, de los comités de
 * `written` (ADR-127). La vista previa pasa lo que anuncia su lectura sin candados; la importación
 * aplicada, lo que de verdad escribió, y de ahí la acción concede el permiso.
 */
export function leaderProposalsOf(
  row: PreviewRow,
  personName: string,
  written: RowCommittees | null,
): LeaderProposal[] {
  const email = row.email;
  if (!email || !written) {
    return [];
  }
  return written.flatMap((item) =>
    item.roles
      .filter((role) => role.roleCode === "GENERAL")
      .map((role) => ({
        email,
        personName,
        committeeId: item.committeeId,
        committeeName: item.name,
        coDirector: role.coDirector,
      })),
  );
}

export async function buildPreview(
  cells: string[][],
  mapping: Array<RosterColumn | null> | null,
  termId: string,
  rejected?: ReadonlyMap<number, readonly string[]>,
): Promise<BuiltPreview> {
  const headers = cells[0] ?? [];
  const resolvedMapping = mapping ?? detectMapping(headers);
  const inputs = rowsFromCells(cells, resolvedMapping);
  const emails = inputs.flatMap((input) => emailOf(input) ?? []);
  const [committees, roles, terms, existing] = await Promise.all([
    listAllCommittees(),
    listCommitteeRoles(),
    listAllTerms(),
    existingByEmail(emails, termId),
  ]);
  const validation = validateRoster(inputs, resolvedMapping, {
    committees,
    roles,
    termCodes: terms.map((term) => term.code),
    domains: getEnv().INSTITUTIONAL_EMAIL_DOMAINS,
    existing,
    ...(rejected ? { rejected } : {}),
  });
  const rows: PreviewRow[] = diffRoster(validation.rows, existing).map(({ row, ...diff }) => ({
    ...row,
    ...diff,
  }));
  await warnInhabilities(
    rows,
    existing,
    roles,
    termId,
    terms.find((item) => item.id === termId)?.code,
  );
  const proposals = rows.flatMap((row) => {
    if (row.group === "ERROR" || !row.email) {
      return [];
    }
    const current = existing.get(row.email);
    return leaderProposalsOf(row, proposalName(row, current), committeesToWrite(current, row));
  });
  return { ...validation, headers, mapping: resolvedMapping, rows, proposals };
}

function countGroups(rows: PreviewRow[]): Record<DiffGroup, number> {
  const counts: Record<DiffGroup, number> = { NEW: 0, CHANGED: 0, UNCHANGED: 0, ERROR: 0 };
  for (const row of rows) {
    counts[row.group] += 1;
  }
  return counts;
}

interface CreatePreviewInput {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
  termId: string;
}

function fileKeyFor(fileId: string, format: RosterFormat): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `imports/${year}/${month}/${fileId}.${format}`;
}

/** Paso 1: guarda el original en el bucket, lo lee, valida y deja la vista previa en un ImportJob. */
export async function createRosterPreviewAs(
  actor: Actor,
  input: CreatePreviewInput,
): Promise<{ jobId: string }> {
  const format = rosterFormat(input.filename, input.contentType);
  if (!format || input.bytes.byteLength === 0 || input.bytes.byteLength > ROSTER_MAX_BYTES) {
    throw new DomainError(t("T-488"), "file");
  }
  const terms = await listAllTerms();
  const term = terms.find((item) => item.id === input.termId);
  if (!term) {
    throw new DomainError(t("T-260"), "termId");
  }
  let cells: string[][];
  try {
    cells = await readRosterCells(input.bytes, format);
  } catch {
    throw new DomainError(t("T-488"), "file");
  }
  if (cells.length < 2) {
    throw new DomainError(t("T-488"), "file");
  }
  const built = await buildPreview(cells, null, term.id);
  const fileKey = fileKeyFor(createId(), format);
  await putObject(
    fileKey,
    input.bytes,
    format === "csv"
      ? "text/csv"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  const job = await runCommand(actor, (ctx) =>
    createImportJob(ctx, {
      type: ROSTER_JOB,
      filename: input.filename,
      fileKey,
      termId: term.id,
      mapping: { columns: built.mapping },
      payload: { ...built, format },
      summary: countGroups(built.rows),
    }),
  );
  return { jobId: job.id };
}

export async function getRosterPreview(jobId: string): Promise<RosterPreview | null> {
  const job = await getImportJob(jobId);
  if (!job || job.type !== ROSTER_JOB || !job.termId) {
    return null;
  }
  const parsed = previewPayloadSchema.safeParse(job.payload);
  if (!parsed.success) {
    return null;
  }
  const terms = await listAllTerms();
  return {
    ...parsed.data,
    jobId: job.id,
    filename: job.filename,
    termId: job.termId,
    termCode: terms.find((term) => term.id === job.termId)?.code ?? "",
    status: job.status,
    summary: job.summary,
    counts: countGroups(parsed.data.rows),
  };
}

/** El trabajo con su archivo ya leído; T-032 si no es una vista previa del roster que se pueda leer. */
export async function readRosterJob(jobId: string) {
  const job = await getImportJob(jobId);
  if (!job?.fileKey || !job.termId) {
    throw new DomainError(t("T-032"));
  }
  const { format } = parsePayload(job.payload);
  const cells = await readRosterCells(await getObject(job.fileKey), format);
  return { termId: job.termId, format, cells };
}

export function parsePayload(payload: unknown): z.infer<typeof previewPayloadSchema> {
  const parsed = previewPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new DomainError(t("T-032"));
  }
  return parsed.data;
}

/**
 * Paso 2: el admin corrige el mapeo de columnas; se relee el archivo del bucket y se vuelve a validar.
 * Que el trabajo siga en vista previa lo decide la transacción, que lo toma antes de escribir.
 */
export async function remapRosterPreviewAs(
  actor: Actor,
  jobId: string,
  mapping: Array<RosterColumn | null>,
): Promise<void> {
  const parsedMapping = mappingInputSchema.safeParse(mapping);
  if (!parsedMapping.success) {
    throw new DomainError(t("T-260"));
  }
  const { cells, format, termId } = await readRosterJob(jobId);
  const built = await buildPreview(cells, parsedMapping.data, termId);
  await runCommand(actor, async (ctx) => {
    await takeImportJobInPreview(ctx, jobId, ROSTER_JOB);
    await updateImportJob(ctx, jobId, {
      mapping: { columns: built.mapping },
      payload: { ...built, format },
      summary: countGroups(built.rows),
    });
  });
}
