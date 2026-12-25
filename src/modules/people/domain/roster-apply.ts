import { and, eq, inArray, isNull } from "drizzle-orm";
import { writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { personImported } from "@/domain-events/people";
import {
  requirePrivacyPolicyVersion,
  takeImportJobApplied,
  takeImportJobInPreview,
  updateImportJob,
} from "@/modules/system";
import { conventionalTermDates, createTerm, getTerm, listAllTerms } from "@/modules/terms";
import { todayKey } from "@/shared/lib/dates";
import { committeeRole, membership, membershipTerm, person } from "../schema";
import type { MembershipStatus } from "./access-pure";
import { setCommitteeMembershipsIfChanged } from "./committee-memberships";
import { leaveWindow } from "./leave-pure";
import { changeMembershipStatus, endMembership, reactivateMembership } from "./membership";
import { createCommitteeRole } from "./roles";
import { committeesToWrite } from "./roster-diff-pure";
import {
  buildPreview,
  type LeaderProposal,
  leaderProposalsOf,
  PERSON_COLUMNS,
  type PreviewRow,
  parsePayload,
  proposalName,
  ROSTER_JOB,
  type RowCommittees,
  readRosterJob,
} from "./roster-preview";
import { PERSON_FIELDS, staysInactive } from "./roster-pure";
import { lockMembershipCycleByEmail, lockMembershipCycles } from "./wallet-member";

type LockedPerson = Pick<typeof person.$inferSelect, "id" | (typeof PERSON_FIELDS)[number]>;

interface ApplySummary {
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
  status: MembershipStatus,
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
    status: MembershipStatus;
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

/** Lo que comparten todas las filas de una importación. */
interface RosterRun {
  jobId: string;
  termId: string;
  termCode: string;
  termsByCode: Map<string, string>;
  /** Motivo con el que queda todo lo que la importación cambia. */
  reason: string;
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
  const created = await writtenRow(
    ctx.tx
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
      .returning({ id: person.id }),
  );
  return created.id;
}

/** Pasa una membresía que ya existe al estado de la fila, que es distinto del que tiene. */
async function changeRosterStatus(
  ctx: CommandContext,
  personId: string,
  current: Pick<typeof membership.$inferSelect, "status" | "endReason">,
  status: MembershipStatus,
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

/**
 * Deja los comités de la fila, o `null` si no le toca escribirlos. El comando vuelve a leer la
 * membresía con su candado y responde T-3246 si no está vigente: la importación cae entera antes que
 * dejar a alguien de baja en un comité.
 */
async function writeRowCommittees(
  ctx: CommandContext,
  personId: string,
  current: Pick<typeof membership.$inferSelect, "status" | "endReason"> | undefined,
  row: PreviewRow,
  { termId, reason }: RosterRun,
): Promise<RowCommittees | null> {
  const committees = committeesToWrite(current, row);
  if (committees) {
    await setCommitteeMembershipsIfChanged(
      ctx,
      personId,
      termId,
      committees.map(({ committeeId, roleCode, roles, slug }) => ({
        committeeId,
        roleCode,
        roles: roles.map((role) => ({ roleCode: role.roleCode, coDirector: role.coDirector })),
        transferredIn: row.transferSlug === slug,
      })),
      new Date(),
      // Inhabilidades: el roster de ADMIN las fuerza y quedan auditadas con su motivo.
      { reason },
    );
  }
  return committees;
}

async function applyRow(ctx: CommandContext, row: PreviewRow, run: RosterRun): Promise<AppliedRow> {
  const { jobId, termId, termCode, termsByCode } = run;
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
  // El diff se calculó sin candados: lo que se escriba acá también cuenta como cambio.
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
  const committeesWritten = await writeRowCommittees(ctx, personId, current, row, run);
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
    const termsByCode = await ensureTerms(ctx, prepared.missingTerms);
    const rolesCreated = await ensureRoles(ctx, prepared.rows);
    await lockRosterMembers(ctx, prepared.rows);
    const decided = await buildPreview(cells, mapping, termId, rejectedIn(prepared.rows));
    const summary: ApplySummary = {
      created: 0,
      updated: 0,
      unchanged: 0,
      skipped: 0,
      // Los que de verdad se crearon, también los que solo pedía una fila que la segunda pasada sacó.
      termsCreated: prepared.missingTerms,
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
      payload: { ...decided, format, proposals: summary.proposals },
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
