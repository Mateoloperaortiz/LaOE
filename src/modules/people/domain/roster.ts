import { createId } from "@paralleldrive/cuid2";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { personImported } from "@/domain-events/people";
import { getEnv } from "@/env";
import {
  createImportJob,
  getImportJob,
  type ImportJobRow,
  type ImportJobType,
  requirePrivacyPolicyVersion,
  takeImportJobApplied,
  takeImportJobInPreview,
  updateImportJob,
} from "@/modules/system";
import { conventionalTermDates, createTerm, getTerm, listAllTerms } from "@/modules/terms";
import { getObject, putObject } from "@/shared/adapters/storage";
import { t, tLabels } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import {
  committee,
  committeeMembership,
  committeeRole,
  committeeRoleAssignment,
  membership,
  membershipTerm,
  person,
} from "../schema";
import {
  type CommitteeRoleRow,
  listCommitteeRoles,
  setCommitteeMembershipsIfChanged,
} from "./committee-memberships";
import { listAllCommittees } from "./committees";
import { isNewAfterReturn, lacksCandidacyApproval, leadershipContext } from "./inhabilities";
import {
  type HeldRole,
  INHABILITY_CODES,
  type InhabilityCode,
  inhabilities,
  inhabilityLabels,
} from "./inhabilities-pure";
import { leaveWindow } from "./leave-pure";
import {
  changeMembershipStatus,
  endMembership,
  honoraryBlockedAmong,
  reactivateMembership,
} from "./membership";
import { createCommitteeRole } from "./roles";
import { ROSTER_MAX_BYTES, readRosterCells, rosterFormat } from "./roster-file";
import {
  committeesToWrite,
  type DiffGroup,
  detectMapping,
  diffRoster,
  type ExistingPerson,
  emailOf,
  PERSON_FIELDS,
  ROSTER_COLUMNS,
  type RosterColumn,
  type RosterStatus,
  rowsFromCells,
  staysInactive,
  validateRoster,
} from "./roster-pure";
import { lockMembershipCycleByEmail, lockMembershipCycles } from "./wallet-member";

// El asistente del roster (13-importacion-del-roster.md, ADR-034): el archivo se guarda en el bucket, la
// vista previa vive en un ImportJob y confirmar aplica todo en una transacción, idempotente por correo.

/** Un trabajo de otro tipo no existe para el roster, esté en el estado que esté (ADR-116). */
const ROSTER_JOB: ImportJobType = "ROSTER";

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
  status: z.enum(["ACTIVE", "ON_LEAVE", "HONORARY", "INACTIVE"]).optional(),
  probation: z.boolean().optional(),
  transferSlug: z.string().nullable().optional(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
  group: z.enum(["NEW", "CHANGED", "UNCHANGED", "ERROR"]),
  changes: z.array(z.enum(ROSTER_COLUMNS)),
});

export const leaderProposalSchema = z.object({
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
  format: z.enum(["csv", "xlsx"]),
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

type LockedPerson = Pick<typeof person.$inferSelect, "id" | (typeof PERSON_FIELDS)[number]>;

const PERSON_COLUMNS = {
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
        personId: committeeMembership.personId,
        slug: committee.slug,
        roleCode: committeeMembership.roleCode,
        transferredIn: committeeMembership.transferredIn,
        leftAt: committeeMembership.leftAt,
      })
      .from(committeeMembership)
      .innerJoin(committee, eq(committee.id, committeeMembership.committeeId))
      .where(
        and(inArray(committeeMembership.personId, ids), eq(committeeMembership.termId, termId)),
      ),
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
  const assignments = await db
    .select({
      personId: committeeRoleAssignment.personId,
      slug: committee.slug,
      roleCode: committeeRoleAssignment.roleCode,
      coDirector: committeeRoleAssignment.coDirector,
    })
    .from(committeeRoleAssignment)
    .innerJoin(committee, eq(committee.id, committeeRoleAssignment.committeeId))
    .where(
      and(
        inArray(committeeRoleAssignment.personId, ids),
        eq(committeeRoleAssignment.termId, termId),
        isNull(committeeRoleAssignment.endedAt),
      ),
    );
  for (const { id, email, firstTermId, ...known } of people) {
    map.set(email, {
      ...known,
      personId: id,
      entryTerm: terms.find((term) => term.id === firstTermId)?.code ?? null,
      probation: probations.some((item) => item.personId === id && item.probation),
      honoraryBlocked: honoraryBlocked.has(id),
      committees: committees
        .filter((item) => item.personId === id && item.leftAt === null)
        .map((item) => ({
          slug: item.slug,
          roleCode: item.roleCode,
          roles: assignments
            .filter((role) => role.personId === id && role.slug === item.slug)
            .map((role) => ({ roleCode: role.roleCode, coDirector: role.coDirector })),
          transferredIn: item.transferredIn,
        })),
    });
  }
  return map;
}

interface BuiltPreview {
  headers: string[];
  mapping: Array<RosterColumn | null>;
  validation: ReturnType<typeof validateRoster>;
  rows: PreviewRow[];
  proposals: LeaderProposal[];
}

type RowCommittees = NonNullable<PreviewRow["committees"]>;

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
function proposalName(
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
function leaderProposalsOf(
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

async function buildPreview(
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
    roles: roles.map((role) => ({
      code: role.code,
      label: role.label,
      retired: role.retired,
      replacedByCode: role.replacedByCode,
    })),
    termCodes: terms.map((term) => term.code),
    domains: getEnv().INSTITUTIONAL_EMAIL_DOMAINS,
    existing,
    ...(rejected ? { rejected } : {}),
  });
  const rows: PreviewRow[] = diffRoster(validation.rows, existing).map(
    ({ row, group, changes }) => ({ ...row, values: { ...row.values }, group, changes }),
  );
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
  return { headers, mapping: resolvedMapping, validation, rows, proposals };
}

function payloadOf(built: BuiltPreview, format: "csv" | "xlsx") {
  return {
    headers: built.headers,
    mapping: built.mapping,
    format,
    updateMode: built.validation.updateMode,
    missingRequired: built.validation.missingRequired,
    missingTerms: built.validation.missingTerms,
    unknownRoles: built.validation.unknownRoles,
    rows: built.rows,
    proposals: built.proposals,
  };
}

function countGroups(rows: PreviewRow[]): Record<DiffGroup, number> {
  const counts: Record<DiffGroup, number> = { NEW: 0, CHANGED: 0, UNCHANGED: 0, ERROR: 0 };
  for (const row of rows) {
    counts[row.group] += 1;
  }
  return counts;
}

export interface CreatePreviewInput {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
  termId: string;
}

function fileKeyFor(jobId: string, format: "csv" | "xlsx", now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `imports/${year}/${month}/${jobId}.${format}`;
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
      payload: payloadOf(built, format),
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
async function readRosterJob(jobId: string) {
  const job = await getImportJob(jobId);
  if (!job?.fileKey || !job.termId) {
    throw new DomainError(t("T-032"));
  }
  const { format } = parsePayload(job.payload);
  const cells = await readRosterCells(await getObject(job.fileKey), format);
  return { termId: job.termId, format, cells };
}

function parsePayload(payload: unknown): z.infer<typeof previewPayloadSchema> {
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
      payload: payloadOf(built, format),
      summary: countGroups(built.rows),
    });
  });
}

export interface ApplySummary {
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  termsCreated: string[];
  rolesCreated: string[];
  proposals: LeaderProposal[];
}

async function ensureTerms(ctx: CommandContext, codes: string[]): Promise<Map<string, string>> {
  const terms = await listAllTerms();
  const byCode = new Map(terms.map((term) => [term.code, term.id]));
  for (const code of codes) {
    if (byCode.has(code)) {
      continue;
    }
    const created = await createTerm(ctx, {
      code,
      ...conventionalTermDates(code),
      requiredOrdinaryAssemblies: 1,
      permanenceGeneralNominal: 50,
      permanenceCommitteeNominal: 60,
    });
    byCode.set(code, created.id);
  }
  return byCode;
}

async function ensureRoles(ctx: CommandContext, rows: PreviewRow[]): Promise<string[]> {
  const known = new Set(
    (await ctx.tx.select({ code: committeeRole.code }).from(committeeRole)).map((r) => r.code),
  );
  const created: string[] = [];
  const assigned = rows.flatMap((row) => row.committees ?? []).flatMap((item) => item.roles);
  for (const { roleCode, newLabel } of assigned) {
    if (newLabel === undefined || known.has(roleCode)) {
      continue;
    }
    await createCommitteeRole(ctx, {
      code: roleCode,
      label: newLabel,
      isLeadership: false,
      required: false,
      capabilities: [],
      retired: false,
      replacedByCode: null,
      sortOrder: 50,
    });
    known.add(roleCode);
    created.push(newLabel);
  }
  return created;
}

/**
 * El roster no trae regreso previsto: una licencia importada vence al fin del término importado,
 * dentro de la ventana de un año desde hoy (Est. art. 5.4; ADR-060).
 */
async function rosterLeaveUntil(
  ctx: CommandContext,
  status: RosterStatus,
  termId: string,
): Promise<{ leaveUntil?: string }> {
  if (status !== "ON_LEAVE") {
    return {};
  }
  const rosterTerm = await getTerm(termId, ctx.tx);
  const { min, max } = leaveWindow(todayKey());
  const endsOn = rosterTerm?.endsOn ?? min;
  if (endsOn < min) {
    return { leaveUntil: min };
  }
  return { leaveUntil: endsOn > max ? max : endsOn };
}

/**
 * La membresía que crea el roster. Si nace en licencia lleva su fecha de regreso: sin ella nunca vence
 * ni abre la tarea de licencia vencida.
 */
async function insertRosterMembership(
  ctx: CommandContext,
  input: {
    personId: string;
    status: RosterStatus;
    entryTermId: string;
    termId: string;
  },
): Promise<void> {
  const { personId, status, entryTermId, termId } = input;
  await ctx.tx.insert(membership).values({
    personId,
    status,
    firstTermId: entryTermId,
    ...(await rosterLeaveUntil(ctx, status, termId)),
    ...(status === "INACTIVE"
      ? { endedAt: new Date(), endReason: "OTHER" as const, lastTermId: termId }
      : {}),
  });
}

/**
 * La persona de un correo, tomada en el orden del ciclo de membresía (ADR-120): primero el consultivo
 * `wallet-member:<persona>` y después su fila. Si mientras se esperaba el correo dejó de ser de esa
 * persona, se vuelve a buscar.
 *
 * La fila va con `for no key update` y no con `for update`: el comando de GH sobre otra persona
 * referencia por clave foránea a quien actúa, y con el candado fuerte los dos se quedaban esperando.
 */
async function lockPersonByEmail(
  ctx: CommandContext,
  email: string,
): Promise<LockedPerson | undefined> {
  const personId = await lockMembershipCycleByEmail(ctx.tx, email);
  if (personId === null) {
    return undefined;
  }
  const [locked] = await ctx.tx
    .select(PERSON_COLUMNS)
    .from(person)
    .where(and(eq(person.id, personId), eq(person.email, email)))
    .for("no key update");
  return locked ?? lockPersonByEmail(ctx, email);
}

type PersonPatch = Partial<Pick<typeof person.$inferInsert, (typeof PERSON_FIELDS)[number]>>;

/** Vacíos en el archivo se borran; de los demás se conserva lo que ya se sabe (ADR-046). */
const CLEARABLE_FIELDS: ReadonlySet<string> = new Set(["phone", "program", "personalEmail"]);

/**
 * Escribe lo que la fila de verdad le cambia a la persona, comparado con su fila ya tomada: alguien
 * pudo editarla después del diff. Responde si había algo.
 */
async function updateRosterPerson(
  ctx: CommandContext,
  current: LockedPerson,
  row: PreviewRow,
): Promise<boolean> {
  const changes: PersonPatch = {};
  for (const field of PERSON_FIELDS) {
    const value = row[field];
    if (value === undefined || (value === "" && !CLEARABLE_FIELDS.has(field))) {
      continue;
    }
    if ((value || null) !== current[field]) {
      Object.assign(changes, { [field]: value || null });
    }
  }
  if (Object.keys(changes).length === 0) {
    return false;
  }
  await ctx.tx.update(person).set(changes).where(eq(person.id, current.id));
  return true;
}

async function createRosterPerson(
  ctx: CommandContext,
  email: string,
  row: PreviewRow,
  stage: "ALUMNI" | "MEMBER",
): Promise<string> {
  const [created] = await ctx.tx
    .insert(person)
    .values({
      email,
      firstName: row.firstName ?? "",
      lastName: row.lastName ?? "",
      phone: row.phone || null,
      program: row.program || null,
      personalEmail: row.personalEmail || null,
      documentType: row.documentType || null,
      documentNumber: row.documentNumber || null,
      epikId: row.epikId || null,
      birthDate: row.birthDate || null,
      stage,
      source: "ROSTER",
    })
    .returning({ id: person.id });
  if (!created) {
    throw new Error("No se pudo crear la persona");
  }
  return created.id;
}

/** Pasa una membresía que ya existe al estado de la fila, que es distinto del que tiene. */
async function changeRosterStatus(
  ctx: CommandContext,
  personId: string,
  current: Pick<typeof membership.$inferSelect, "status" | "endReason">,
  status: RosterStatus,
  { termId, reason }: RosterRun,
): Promise<void> {
  if (status === "INACTIVE") {
    await endMembership(ctx, personId, {
      endReason: "OTHER",
      note: reason,
      memorialConsent: false,
      contactConsent: false,
    });
    return;
  }
  if (current.status === "INACTIVE") {
    // Quien fue expulsado no vuelve por el roster (Regl. art. 62.3; ADR-060): la vista previa ya lo avisó.
    if (current.endReason === "EXPULSION") {
      return;
    }
    await reactivateMembership(ctx, personId, { reason });
    if (status === "ACTIVE") {
      return;
    }
  }
  await changeMembershipStatus(ctx, personId, {
    to: status,
    reason,
    ...(await rosterLeaveUntil(ctx, status, termId)),
  });
}

/** Escribe la prueba y el motivo del término, y responde si había algo distinto que escribir. */
async function writeTermProbation(
  ctx: CommandContext,
  personId: string,
  probation: boolean,
  { termId, reason }: RosterRun,
): Promise<boolean> {
  const [held] = await ctx.tx
    .select({ probation: membershipTerm.probation, reason: membershipTerm.reason })
    .from(membershipTerm)
    .where(
      and(
        eq(membershipTerm.personId, personId),
        eq(membershipTerm.termId, termId),
        isNull(membershipTerm.committeeId),
      ),
    );
  if (held && held.probation === probation && held.reason === reason) {
    return false;
  }
  await ctx.tx
    .insert(membershipTerm)
    .values({ personId, termId, probation, reason, decidedById: ctx.actor.personId })
    .onConflictDoUpdate({
      target: [membershipTerm.personId, membershipTerm.termId],
      targetWhere: isNull(membershipTerm.committeeId),
      set: { probation, reason },
    });
  return true;
}

/** Lo que comparten todas las filas de una importación. */
interface RosterRun {
  jobId: string;
  termId: string;
  termCode: string;
  termsByCode: Map<string, string>;
  /** Motivo con el que queda todo lo que la importación cambia. */
  reason: string;
}

/** Lo que una fila dejó hecho al aplicarse. */
interface AppliedRow {
  outcome: "created" | "updated" | "unchanged";
  /** El nombre de la persona para su propuesta de líder, con la persona que esta fila tomó. */
  personName: string;
  /** La lista que aceptó el comando de los comités, haya escrito o no; `null` si no se lo llamó. */
  committeesWritten: RowCommittees | null;
}

const NOTHING_APPLIED: AppliedRow = {
  outcome: "unchanged",
  personName: "",
  committeesWritten: null,
};

async function applyRow(ctx: CommandContext, row: PreviewRow, run: RosterRun): Promise<AppliedRow> {
  const { jobId, termId, termCode, termsByCode, reason } = run;
  if (!row.email) {
    return NOTHING_APPLIED;
  }
  const existing = await lockPersonByEmail(ctx, row.email);
  const entryTermId = row.entryTerm ? termsByCode.get(row.entryTerm) : undefined;
  if (!existing && !entryTermId) {
    return NOTHING_APPLIED;
  }
  const status = row.status ?? "ACTIVE";
  const stage = status === "INACTIVE" ? "ALUMNI" : "MEMBER";
  // La fila se cuenta por lo que escribe acá, y no solo por lo que anotó el diff sin candados.
  let changed = row.group !== "UNCHANGED";
  if (existing && (await updateRosterPerson(ctx, existing, row))) {
    changed = true;
  }
  const [current] = existing
    ? await ctx.tx
        .select({ status: membership.status, endReason: membership.endReason })
        .from(membership)
        .where(eq(membership.personId, existing.id))
    : [];
  const personId = existing?.id ?? (await createRosterPerson(ctx, row.email, row, stage));
  if (!current) {
    await insertRosterMembership(ctx, {
      personId,
      status,
      entryTermId: entryTermId ?? termId,
      termId,
    });
    if (existing) {
      await ctx.tx.update(person).set({ stage }).where(eq(person.id, personId));
    }
    changed = true;
  } else if (row.status !== undefined && current.status !== status) {
    await changeRosterStatus(ctx, personId, current, status, run);
  }
  // A quien sigue de baja no se le toca la fila del término: conserva la prueba y el motivo que tuviera.
  if (
    row.probation !== undefined &&
    !staysInactive(current, row.status) &&
    (await writeTermProbation(ctx, personId, row.probation, run))
  ) {
    changed = true;
  }
  // El comando vuelve a leer la membresía con su candado y responde T-3246 si no está vigente: la
  // importación cae entera antes que dejar a alguien de baja en un comité.
  const committeesWritten = committeesToWrite(current, row);
  if (committeesWritten) {
    await setCommitteeMembershipsIfChanged(
      ctx,
      personId,
      termId,
      committeesWritten.map((item) => ({
        committeeId: item.committeeId,
        roleCode: item.roleCode,
        roles: item.roles.map((role) => ({ roleCode: role.roleCode, coDirector: role.coDirector })),
        transferredIn: row.transferSlug === item.slug,
      })),
      new Date(),
      // Inhabilidades: el roster de ADMIN las fuerza y quedan auditadas con su motivo.
      { reason },
    );
  }
  const personName = proposalName(row, existing);
  if (!changed) {
    return { outcome: "unchanged", personName, committeesWritten };
  }
  const outcome = existing ? "updated" : "created";
  await ctx.audit({
    action: "person.imported",
    entityType: "person",
    entityId: personId,
    after: { jobId, termCode, outcome, changes: row.changes },
  });
  await ctx.emit(
    eventOf(personImported, {
      actorId: ctx.actor.personId,
      personId,
      termCode,
      jobId,
      outcome,
      changes: row.changes,
      notes: row.notes ?? null,
    }),
  );
  return { outcome, personName, committeesWritten };
}

/**
 * Toma, antes de aplicar la primera fila, el consultivo del ciclo de membresía de cada persona del
 * archivo que ya existe, de menor a mayor `id` (ADR-122): en el orden de las filas se cruzaba con
 * quien toma dos de esas personas por `id`. `lockPersonByEmail` lo vuelve a pedir en cada fila, y ahí
 * se toma el de quien recibió ese correo después de esta lectura.
 */
async function lockRosterMembers(ctx: CommandContext, rows: readonly PreviewRow[]): Promise<void> {
  const emails = rows.flatMap((row) => (row.group !== "ERROR" && row.email ? [row.email] : []));
  if (emails.length === 0) {
    return;
  }
  const people = await ctx.tx
    .select({ id: person.id })
    .from(person)
    .where(inArray(person.email, emails));
  await lockMembershipCycles(
    ctx.tx,
    people.map((row) => row.id),
  );
}

/** Las filas que una validación dejó en error, con lo que les dijo, por número de fila. */
function rejectedIn(rows: readonly PreviewRow[]): Map<number, string[]> {
  return new Map(
    rows.flatMap((row) => (row.group === "ERROR" ? [[row.row, row.errors] as const] : [])),
  );
}

/**
 * Paso 3: relee el archivo, vuelve a validar contra la base de hoy y aplica todo en una transacción.
 *
 * Valida dos veces: la primera pasada, sin candados, dice de quién tomar el consultivo y qué términos
 * y cargos crear; la segunda, con los consultivos tomados, decide qué filas se aplican. Las propuestas
 * de líder no salen de ninguna de las dos, sino de los comités que cada fila escribió (`applyRow`).
 */
export async function applyRosterImportAs(actor: Actor, jobId: string): Promise<ApplySummary> {
  const { cells, format, termId } = await readRosterJob(jobId);
  const termCode = (await getTerm(termId))?.code ?? "";
  return runCommand(actor, async (ctx) => {
    // Las columnas son las del trabajo ya tomado: un cambio que confirmó después de leerlo es el que vale.
    const taken = await takeImportJobInPreview(ctx, jobId, ROSTER_JOB);
    const { mapping } = parsePayload(taken.payload);
    // Los términos y los cargos se crean antes de tomar a ninguna persona: el candado del calendario va
    // antes que el consultivo de cualquiera.
    const prepared = await buildPreview(cells, mapping, termId);
    await requirePrivacyPolicyVersion(ctx, "admin");
    const termsByCode = await ensureTerms(ctx, prepared.validation.missingTerms);
    const rolesCreated = await ensureRoles(ctx, prepared.rows);
    await lockRosterMembers(ctx, prepared.rows);
    const decided = await buildPreview(cells, mapping, termId, rejectedIn(prepared.rows));
    const summary: ApplySummary = {
      created: 0,
      updated: 0,
      unchanged: 0,
      skipped: 0,
      // Los que de verdad se crearon, también los que solo pedía una fila que la segunda pasada sacó.
      termsCreated: prepared.validation.missingTerms,
      rolesCreated,
      proposals: [],
    };
    const run: RosterRun = { jobId, termId, termCode, termsByCode, reason: `roster ${termCode}` };
    for (const row of decided.rows) {
      if (row.group === "ERROR") {
        summary.skipped += 1;
        continue;
      }
      const applied = await applyRow(ctx, row, run);
      summary[applied.outcome] += 1;
      summary.proposals.push(
        ...leaderProposalsOf(row, applied.personName, applied.committeesWritten),
      );
    }
    await updateImportJob(ctx, jobId, {
      status: "APPLIED",
      appliedAt: new Date(),
      payload: { ...payloadOf(decided, format), proposals: summary.proposals },
      summary: { ...summary, leaders: { granted: [], failed: [] } },
    });
    return summary;
  });
}

export async function discardRosterImportAs(actor: Actor, jobId: string): Promise<void> {
  await runCommand(actor, async (ctx) => {
    await takeImportJobInPreview(ctx, jobId, ROSTER_JOB);
    await updateImportJob(ctx, jobId, { status: "DISCARDED" });
  });
}

/**
 * Los permisos de líder se otorgan después del commit, uno por uno; el resultado queda en el resumen
 * del trabajo, que tiene que estar aplicado (ADR-114).
 */
export async function recordLeaderGrantsAs(
  actor: Actor,
  jobId: string,
  result: { granted: string[]; failed: string[] },
): Promise<void> {
  await runCommand(actor, async (ctx) => {
    const job = await takeImportJobApplied(ctx, jobId, ROSTER_JOB);
    await updateImportJob(ctx, jobId, { summary: { ...job.summary, leaders: result } });
  });
}
