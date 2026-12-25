import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type CommandContext, type Executor, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { checkinApproved, checkinPartial, scoreRecompute } from "@/domain-events/participation";
import {
  evaluationRecorded,
  permanenceRecompute,
  workGroupMembershipChanged,
} from "@/domain-events/permanence";
import { permission } from "@/modules/identity/schema";
import { creditCheckIn } from "@/modules/participation/domain/ledger";
import { newPublicId } from "@/modules/participation/domain/public-id-pure";
import { checkIn, occasion, pointEntry } from "@/modules/participation/schema";
import { membership, person } from "@/modules/people/schema";
import { createGroup } from "@/modules/permanence/domain/groups";
import { createRule } from "@/modules/permanence/domain/rules";
import {
  permanenceRule,
  permanenceTable,
  workGroup,
  workGroupMembership,
} from "@/modules/permanence/schema";
import { createImportJob, updateImportJob } from "@/modules/system/domain/imports";
import { lockOpenTermPoints } from "@/modules/terms";
import { term } from "@/modules/terms/schema";
import { t } from "@/shared/copy";
import {
  categoryFor,
  dayWindow,
  evidenceGroup,
  type GhActivity,
  GhImportError,
  type GhManifest,
  type GhPlan,
  type GhPlannedActivity,
  type GhPlannedRow,
  type GhSnapshot,
  kindFor,
  legacyKey,
  planGhImport,
  pointsFor,
} from "./ghpoints-plan";

/** La consulta y la escritura comparten el mismo recorte del término y de las personas. */
export async function readGhSnapshot(
  db: Executor,
  manifest: GhManifest,
  environment: string,
): Promise<GhSnapshot> {
  const terms = await db
    .select({
      id: term.id,
      code: term.code,
      starts_on: term.startsOn,
      ends_on: term.endsOn,
      points_closed_at: term.pointsClosedAt,
      permanence_closed_at: term.permanenceClosedAt,
    })
    .from(term)
    .where(eq(term.code, manifest.termCode));
  const selected = terms[0];
  if (!selected) throw new GhImportError("No existe el término del lote");
  const emails = [
    ...new Set(manifest.activities.flatMap((a) => a.participants.map((p) => p.email))),
  ];
  const people = await db
    .select({
      id: person.id,
      email: person.email,
      full_name: person.fullName,
      stage: person.stage,
      anonymized_at: person.anonymizedAt,
      status: membership.status,
      first_term_id: membership.firstTermId,
    })
    .from(person)
    .leftJoin(membership, eq(membership.personId, person.id))
    .where(inArray(person.email, emails));
  const ids = people.map((p) => p.id);
  const occasions = await db
    .select({
      id: occasion.id,
      legacy_id: occasion.legacyId,
      title: occasion.title,
      kind: occasion.kind,
      assembly_kind: occasion.assemblyKind,
      category: occasion.category,
      new_members_only: occasion.newMembersOnly,
      status: occasion.status,
      points: occasion.points,
      starts_at: occasion.startsAt,
      ends_at: occasion.endsAt,
    })
    .from(occasion)
    .where(eq(occasion.termId, selected.id));
  const checkIns = ids.length
    ? await db
        .select({
          id: checkIn.id,
          occasion_id: checkIn.occasionId,
          person_id: checkIn.personId,
          status: checkIn.status,
          attendance_extent: checkIn.attendanceExtent,
          attendance_list: checkIn.attendanceList,
        })
        .from(checkIn)
        .innerJoin(occasion, eq(occasion.id, checkIn.occasionId))
        .where(and(eq(occasion.termId, selected.id), inArray(checkIn.personId, ids)))
    : [];
  const entries = ids.length
    ? await db
        .select({
          id: pointEntry.id,
          person_id: pointEntry.personId,
          check_in_id: pointEntry.checkInId,
          kind: pointEntry.kind,
          points: pointEntry.points,
          reason: pointEntry.reason,
          reversal_of_id: pointEntry.reversalOfId,
        })
        .from(pointEntry)
        .where(and(eq(pointEntry.termId, selected.id), inArray(pointEntry.personId, ids)))
    : [];
  const groups = await db
    .select({ id: workGroup.id, code: workGroup.code, name: workGroup.name, kind: workGroup.kind })
    .from(workGroup)
    .where(eq(workGroup.termId, selected.id));
  const groupMemberships = ids.length
    ? await db
        .select({
          id: workGroupMembership.id,
          group_id: workGroupMembership.groupId,
          person_id: workGroupMembership.personId,
          evaluation: workGroupMembership.evaluation,
          left_at: workGroupMembership.leftAt,
        })
        .from(workGroupMembership)
        .innerJoin(workGroup, eq(workGroup.id, workGroupMembership.groupId))
        .where(and(eq(workGroup.termId, selected.id), inArray(workGroupMembership.personId, ids)))
    : [];
  const rules = await db
    .select({
      id: permanenceRule.id,
      key: permanenceRule.key,
      weight: permanenceRule.weight,
      computation: permanenceRule.computation,
      params: permanenceRule.params,
      applies_to: permanenceRule.appliesTo,
    })
    .from(permanenceRule)
    .where(and(eq(permanenceRule.termId, selected.id), eq(permanenceRule.scope, "GENERAL")));
  const [table] = await db
    .select({ lockedAt: permanenceTable.lockedAt })
    .from(permanenceTable)
    .where(and(eq(permanenceTable.termId, selected.id), eq(permanenceTable.scope, "GENERAL")));
  return {
    queriedAt: new Date().toISOString(),
    environment,
    terms: terms.map((t) => ({
      ...t,
      points_closed_at: t.points_closed_at?.toISOString() ?? null,
      permanence_closed_at: t.permanence_closed_at?.toISOString() ?? null,
    })),
    people: people.map((p) => ({ ...p, anonymized_at: p.anonymized_at?.toISOString() ?? null })),
    occasions: occasions.map((o) => ({
      ...o,
      starts_at: o.starts_at.toISOString(),
      ends_at: o.ends_at?.toISOString() ?? null,
    })),
    checkIns,
    entries,
    groups,
    groupMemberships: groupMemberships.map((g) => ({
      ...g,
      left_at: g.left_at?.toISOString() ?? null,
    })),
    rules,
    generalTableLocked: Boolean(table?.lockedAt),
  };
}

export async function previewGhImport(manifest: GhManifest, environment: string) {
  return getDb().transaction(
    async (tx) => planGhImport(manifest, await readGhSnapshot(tx, manifest, environment)),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function requireGhImportAdmin(db: Executor, actorId: string) {
  const [admin] = await db
    .select({ id: person.id })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .innerJoin(permission, eq(permission.personId, person.id))
    .where(
      and(
        eq(person.id, actorId),
        eq(person.stage, "MEMBER"),
        isNull(person.anonymizedAt),
        inArray(membership.status, ["ACTIVE", "HONORARY"]),
        eq(permission.code, "ADMIN"),
      ),
    );
  if (!admin) throw new GhImportError("La carga necesita un ADMIN vigente");
}

export interface GhApplyOptions {
  actorId: string;
  environment: string;
  planHash: string;
  skipBlocked: boolean;
  /** Objetos cuya integridad ya verificó y subió el CLI al bucket privado. */
  evidenceKeys: Record<string, string>;
  manifestKey: string;
}

/** Lo que comparten las escrituras de un lote ya revisado. Los mapas crecen con lo que se crea. */
interface ImportBatch {
  manifest: GhManifest;
  options: GhApplyOptions;
  termId: string;
  jobId: string;
  now: Date;
  groups: Map<string | null, string>;
  memberships: Map<string, GhSnapshot["groupMemberships"][number]>;
}

function requireReviewedPlan(plan: GhPlan, manifest: GhManifest, options: GhApplyOptions) {
  if (plan.planHash !== options.planHash)
    throw new GhImportError("Cambió la vista previa; regenerala antes de aplicar");
  if (
    plan.ruleChanges.some((r) => r.action === "BLOCKED") ||
    plan.activities.some((a) => a.action === "BLOCKED")
  )
    throw new GhImportError("Hay conflictos de actividades, reglas o cierre del término");
  if (plan.summary.rowsBlocked && !options.skipBlocked)
    throw new GhImportError(
      "Hay asistencias retenidas; resolvelas o seleccioná explícitamente omitirlas",
    );
  if (manifest.sources.some((s) => !options.evidenceKeys[s.key]))
    throw new GhImportError("Faltan objetos de evidencia");
}

const hasChanges = (plan: GhPlan) =>
  plan.summary.rowsToAdd > 0 ||
  plan.ruleChanges.some((r) => r.action === "CREATE") ||
  plan.activities.some((a) => a.rows.some((r) => ["ADD", "EVALUATE"].includes(r.evidenceAction)));

/** Importación administrativa histórica. Ninguna escritura se hace durante la vista previa. */
export async function applyGhImport(manifest: GhManifest, options: GhApplyOptions) {
  // Un script no tiene request: el ADMIN que lo corre va sin IP.
  return runCommand({ personId: options.actorId, ip: null }, async (ctx) => {
    // Lote administrativo acotado: bloquea escritores durante el cruce final y la carga.
    // Evita carreras con cambios de membresía, cierre, créditos y edición de las reglas.
    await ctx.tx.execute(sql`set local lock_timeout = '5s'`);
    await ctx.tx.execute(sql`set local statement_timeout = '30s'`);
    await ctx.tx.execute(
      sql`lock table term, permission, person, membership, occasion, check_in, point_entry, work_group, work_group_membership, permanence_rule, permanence_table in share row exclusive mode`,
    );
    await requireGhImportAdmin(ctx.tx, options.actorId);
    const snapshot = await readGhSnapshot(ctx.tx, manifest, options.environment);
    const plan = planGhImport(manifest, snapshot);
    requireReviewedPlan(plan, manifest, options);
    const { termId, summary } = plan;
    await lockOpenTermPoints(ctx.tx, termId);
    if (!hasChanges(plan)) return { applied: false, summary, importJobId: null };
    const job = await createImportJob(ctx, {
      type: "GHPOINTS_ATTENDANCE",
      filename: `${manifest.batchId}.json`,
      fileKey: options.manifestKey,
      termId,
      mapping: {
        batchId: manifest.batchId,
        planHash: plan.planHash,
        evidenceKeys: options.evidenceKeys,
      },
      payload: { manifest, plan },
      summary,
    });
    for (const change of plan.ruleChanges) {
      if (change.action !== "CREATE") continue;
      const input = manifest.permanenceRules.find((r) => r.key === change.key);
      if (!input) throw new GhImportError("Regla sin definición");
      await createRule(ctx, { termId, committeeId: null, scope: "GENERAL" }, input, {
        bypassLock: false,
        closed: false,
      });
    }
    const batch: ImportBatch = {
      manifest,
      options,
      termId,
      jobId: job.id,
      now: new Date(),
      groups: new Map(snapshot.groups.map((g) => [g.code, g.id])),
      memberships: new Map(
        snapshot.groupMemberships.map((m) => [`${m.group_id}:${m.person_id}`, m]),
      ),
    };
    for (const activityPlan of plan.activities) await importActivity(ctx, batch, activityPlan);
    await ctx.emit(
      eventOf(permanenceRecompute, { termId }, { dedupeKey: `permanence:${termId}:*` }),
    );
    await updateImportJob(ctx, job.id, { status: "APPLIED", appliedAt: batch.now, summary });
    return { applied: true, summary, importJobId: job.id };
  });
}

async function importActivity(ctx: CommandContext, batch: ImportBatch, plan: GhPlannedActivity) {
  const activity = batch.manifest.activities.find((a) => a.key === plan.key);
  if (!activity) throw new GhImportError("Actividad sin definición");
  const rows = plan.rows.filter((r) => r.action !== "BLOCKED");
  if (!rows.length) return;
  if (dayWindow(activity).endsAt > batch.now)
    throw new GhImportError("La importación histórica no admite actividades futuras");
  const occasionId = plan.occasionId ?? (await createOccasion(ctx, batch, activity));
  for (const row of rows) {
    const { personId } = row;
    if (!personId) throw new GhImportError("Asistencia sin persona");
    if (row.attendanceExtent === "PARTIAL" && !row.attendanceList)
      throw new GhImportError("La asistencia parcial necesita la lista acreditada");
    const attendee = { ...row, personId, evidence: rowEvidence(batch, activity, row) };
    if (row.action === "ADD") await importCheckIn(ctx, batch, activity, attendee, occasionId);
    if (row.evidenceAction !== "NONE") await importGroupEvidence(ctx, batch, activity, attendee);
  }
  if (rows.some((r) => r.action === "ADD" && r.attendanceExtent === "FULL"))
    await ctx.emit(eventOf(scoreRecompute, { occasionId }, { dedupeKey: `score:${occasionId}` }));
}

async function createOccasion(ctx: CommandContext, batch: ImportBatch, activity: GhActivity) {
  const { startsAt, endsAt } = dayWindow(activity);
  const assemblyKind = activity.assemblyKind ?? null;
  const [created] = await ctx.tx
    .insert(occasion)
    .values({
      publicId: newPublicId(),
      termId: batch.termId,
      kind: kindFor(activity.type),
      assemblyKind,
      category: categoryFor(activity.type),
      title: activity.title,
      description: t("T-2340", { inicio: activity.date, fin: activity.endDate }),
      newMembersOnly: activity.newMembersOnly,
      startsAt,
      endsAt,
      checkInOpensAt: startsAt,
      checkInClosesAt: endsAt,
      points: pointsFor(activity.type),
      approval: "MANUAL",
      status: "CLOSED",
      closedAt: batch.now,
      createdById: batch.options.actorId,
      legacyId: legacyKey(batch.manifest, activity),
    })
    .returning({ id: occasion.id });
  if (!created) throw new GhImportError("No se creó la ocasión");
  await ctx.audit({
    action: "occasion.imported",
    entityType: "occasion",
    entityId: created.id,
    after: {
      importJobId: batch.jobId,
      activityKey: activity.key,
      datePrecision: "DAY",
      date: activity.date,
      endDate: activity.endDate,
      assemblyKind,
    },
  });
  return created.id;
}

/** De dónde salió la fila: la primera lista que la respalda o, si no trae listas, la actividad. */
function rowEvidence(batch: ImportBatch, activity: GhActivity, row: GhPlannedRow) {
  const { evidenceKeys } = batch.options;
  const participant = activity.participants.find((p) => p.recordId === row.recordId);
  const lists = participant?.attendanceEvidence;
  const origin = lists?.[0] ?? { ...activity, sourceRow: participant?.sourceRow };
  return {
    importJobId: batch.jobId,
    sourceKey: origin.sourceKey,
    fileKey: evidenceKeys[origin.sourceKey],
    sourceRow: origin.sourceRow,
    sourceSheet: origin.sourceSheet ?? null,
    recordId: row.recordId,
    datePrecision: "DAY",
    attendanceExtent: row.attendanceExtent,
    attendanceList: row.attendanceList,
    attendanceEvidence: lists?.map((list) => ({ ...list, fileKey: evidenceKeys[list.sourceKey] })),
  };
}

type Attendee = GhPlannedRow & { personId: string; evidence: ReturnType<typeof rowEvidence> };

async function importCheckIn(
  ctx: CommandContext,
  { manifest, options, termId, now }: ImportBatch,
  activity: GhActivity,
  attendee: Attendee,
  occasionId: string,
) {
  const { personId, points, attendanceExtent, attendanceList } = attendee;
  const [created] = await ctx.tx
    .insert(checkIn)
    .values({
      occasionId,
      personId,
      source: "IMPORT",
      status: "APPROVED",
      attendanceExtent,
      attendanceList,
      at: dayWindow(activity).startsAt,
      decidedAt: now,
      decidedById: options.actorId,
      reason: `${manifest.batchId} / ${attendee.recordId}`,
      legacyId: `gh-import:${manifest.batchId}:${attendee.recordId}`,
    })
    .returning({ id: checkIn.id });
  if (!created) throw new GhImportError("No se creó la asistencia");
  if (attendanceExtent === "FULL")
    await creditCheckIn(ctx, {
      checkInId: created.id,
      personId,
      termId,
      points,
      reason: activity.title,
    });
  await ctx.audit({
    action: "checkin.imported",
    entityType: "check_in",
    entityId: created.id,
    after: { ...attendee.evidence, personId, occasionId, points },
  });
  const facts = {
    personId,
    occasionId,
    occasionTitle: activity.title,
    termId,
    category: categoryFor(activity.type),
    kind: kindFor(activity.type),
    points,
    source: "IMPORT",
  };
  await ctx.emit(
    attendanceExtent === "PARTIAL" && attendanceList
      ? eventOf(checkinPartial, { ...facts, attendanceExtent, attendanceList })
      : eventOf(checkinApproved, facts),
  );
}

async function importGroupEvidence(
  ctx: CommandContext,
  batch: ImportBatch,
  activity: GhActivity,
  { personId, evidence }: Attendee,
) {
  const ref = evidenceGroup(activity);
  if (!ref) return;
  const { termId, now, groups, memberships } = batch;
  const { actorId } = batch.options;
  const { kind, code } = ref;
  const groupName = t(kind === "NEW_MEMBER_TASK" ? "T-2341" : "T-2342");
  let groupId = groups.get(code);
  if (!groupId) {
    groupId = (await createGroup(ctx, { termId, kind, code, name: groupName })).id;
    groups.set(code, groupId);
  }
  const facts = { actorId, personId, termId, groupId, groupName, kind };
  let member = memberships.get(`${groupId}:${personId}`);
  if (!member) {
    const [added] = await ctx.tx
      .insert(workGroupMembership)
      .values({ groupId, personId, joinedAt: dayWindow(activity).startsAt })
      .returning();
    if (!added) throw new GhImportError("No se registró la evidencia de grupo");
    member = {
      id: added.id,
      group_id: groupId,
      person_id: personId,
      evaluation: added.evaluation,
      left_at: null,
    };
    memberships.set(`${groupId}:${personId}`, member);
    await ctx.emit(eventOf(workGroupMembershipChanged, { ...facts, change: "JOINED" }));
  }
  await ctx.audit({
    action: "work-group.evidence-imported",
    entityType: "work_group_membership",
    entityId: member.id,
    after: { ...evidence, groupId, personId, evaluation: activity.evidenceEvaluation },
  });
  if (activity.evidenceEvaluation !== "GOOD" || member.evaluation !== "PENDING") return;
  const note = t("T-2343");
  await ctx.tx
    .update(workGroupMembership)
    .set({ evaluation: "GOOD", evaluatedAt: now, evaluatedById: actorId, note })
    .where(eq(workGroupMembership.id, member.id));
  member.evaluation = "GOOD";
  await ctx.emit(eventOf(evaluationRecorded, { ...facts, evaluation: "GOOD", note }));
}
