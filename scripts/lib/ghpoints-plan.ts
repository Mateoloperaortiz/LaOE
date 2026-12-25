import { z } from "zod";
import { parseParams, ruleInputSchema } from "@/modules/permanence/domain/params";
import { stripAccents } from "@/shared/lib/accents";
import { sha256 } from "./sha256";

export class GhImportError extends Error {}
const key = z.string().regex(/^[A-Za-z0-9-]{2,80}$/);
const day = z.iso.date();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const source = z.object({ key, path: z.string().min(1), sha256: hash }).strict();
const attendanceEvidence = z
  .object({
    list: z.enum(["FIRST", "SECOND"]),
    sourceKey: key,
    sourceSheet: z.string().min(1).max(31).optional(),
    sourceRow: z.number().int().positive(),
  })
  .strict();
const participant = z
  .object({
    recordId: key,
    email: z.email().toLowerCase(),
    sourceRow: z.number().int().positive(),
    attendanceExtent: z.enum(["FULL", "PARTIAL"]).optional(),
    attendanceEvidence: z.array(attendanceEvidence).min(1).max(2).optional(),
  })
  .strict();
const activity = z
  .object({
    key,
    title: z.string().min(2).max(200),
    type: z.enum(["PARTIDO", "JUEGOS", "DECORACION", "ASAMBLEA"]),
    assemblyKind: z.enum(["ORDINARY", "BOARD_ELECTION", "RUNOFF"]).optional(),
    date: day,
    endDate: day,
    datePrecision: z.literal("DAY"),
    newMembersOnly: z.boolean(),
    existingOccasionId: z.string().min(1).nullable(),
    sourceKey: key,
    sourceSheet: z.string().min(1).max(31).optional(),
    evidenceEvaluation: z.enum(["PENDING", "GOOD"]).default("PENDING"),
    participants: z.array(participant).min(1).max(1000),
  })
  .strict();
export type GhActivity = z.infer<typeof activity>;
type GhParticipant = GhActivity["participants"][number];

/** Una asamblea dura un día y declara su tipo; las demás actividades no lo llevan. */
const assemblyShapeIsValid = (a: GhActivity) =>
  a.type === "ASAMBLEA"
    ? a.assemblyKind !== undefined && !a.newMembersOnly && a.endDate === a.date
    : a.assemblyKind === undefined;

/** Solo las asambleas llevan listas: las dos si se asistió completa, una si fue parcial. */
function attendanceMatchesLists(a: GhActivity, p: GhParticipant, sources: Set<string>) {
  const partial = p.attendanceExtent === "PARTIAL";
  const evidence = p.attendanceEvidence;
  if (!evidence) return !partial;
  return (
    a.type === "ASAMBLEA" &&
    evidence.length === (partial ? 1 : 2) &&
    new Set(evidence.map((e) => e.list)).size === evidence.length &&
    evidence.every((e) => sources.has(e.sourceKey))
  );
}

export const ghManifestSchema = z
  .object({
    format: z.literal("oe-ghpoints/2"),
    batchId: key,
    termCode: z.string().regex(/^\d{4}-[12]$/),
    targetTermId: z.string().min(1),
    allowOnLeavePoints: z.boolean(),
    permanenceRules: z.array(ruleInputSchema).max(100).default([]),
    sources: z.array(source).min(1).max(100),
    confirmations: z.array(z.string()).default([]),
    activities: z.array(activity).min(1).max(100),
  })
  .strict()
  .superRefine((m, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const keys = new Set<string>();
    const sources = new Set(m.sources.map((s) => s.key));
    const records = new Set<string>();
    const assemblyDates = new Set<string>();
    if (m.activities.filter((a) => a.assemblyKind === "BOARD_ELECTION").length > 1)
      issue("El lote repite la elección de junta del término");
    if (sources.size !== m.sources.length) issue("Fuentes repetidas");
    if (new Set(m.permanenceRules.map((r) => r.key)).size !== m.permanenceRules.length)
      issue("Reglas de permanencia repetidas");
    for (const a of m.activities) {
      if (
        keys.has(a.key) ||
        a.endDate < a.date ||
        !sources.has(a.sourceKey) ||
        (a.type === "DECORACION" && !a.newMembersOnly)
      )
        issue("Actividad repetida, fechas/fuente inválidas o decoración abierta a veteranos");
      keys.add(a.key);
      if (a.type === "ASAMBLEA") {
        if (assemblyDates.has(a.date)) issue("Conciliá las asambleas repetidas del mismo día");
        assemblyDates.add(a.date);
      }
      if (!assemblyShapeIsValid(a)) issue("Tipo o período de asamblea inválido");
      const emails = new Set<string>();
      for (const p of a.participants) {
        if (emails.has(p.email) || records.has(p.recordId))
          issue("Participante o registro repetido");
        if (!attendanceMatchesLists(a, p, sources))
          issue("La asistencia completa o parcial no coincide con sus listas y fuentes");
        emails.add(p.email);
        records.add(p.recordId);
      }
    }
  });
export type GhManifest = z.infer<typeof ghManifestSchema>;

export interface GhSnapshot {
  queriedAt: string;
  environment: string;
  projectId?: string;
  terms: {
    id: string;
    code: string;
    starts_on: string;
    ends_on: string;
    points_closed_at: string | null;
    permanence_closed_at: string | null;
  }[];
  people: {
    id: string;
    email: string;
    full_name: string | null;
    stage: string;
    anonymized_at: string | null;
    status: string | null;
    first_term_id: string | null;
  }[];
  occasions: {
    id: string;
    legacy_id: string | null;
    title: string;
    kind: string;
    assembly_kind?: string | null;
    category: string;
    new_members_only: boolean;
    status: string;
    points: number;
    starts_at: string;
    ends_at: string | null;
  }[];
  checkIns: {
    id: string;
    occasion_id: string;
    person_id: string;
    status: string;
    /** Las consultas privadas anteriores no incluían estos campos. */
    attendance_extent?: "FULL" | "PARTIAL" | null;
    attendance_list?: "FIRST" | "SECOND" | null;
  }[];
  entries: {
    id: string;
    person_id: string;
    check_in_id: string | null;
    kind: string;
    points: number;
    reason: string;
    reversal_of_id: string | null;
  }[];
  groups: { id: string; code: string | null; name: string; kind: string }[];
  groupMemberships: {
    id: string;
    group_id: string;
    person_id: string;
    evaluation: string;
    left_at: string | null;
  }[];
  rules: {
    id: string;
    key: string;
    weight: number | string;
    computation: string;
    params: unknown;
    applies_to: string;
  }[];
  generalTableLocked: boolean;
}
export const pointsFor = (type: GhActivity["type"]) =>
  ({ PARTIDO: 10, JUEGOS: 20, DECORACION: 30, ASAMBLEA: 0 })[type];
export const categoryFor = (type: GhActivity["type"]) =>
  (
    ({
      PARTIDO: "ATHLETIC_MATCH",
      JUEGOS: "INTEGRATION",
      DECORACION: "OTHER",
      ASAMBLEA: "OTHER",
    }) as const
  )[type];
export const kindFor = (type: GhActivity["type"]) =>
  type === "ASAMBLEA" ? "ASSEMBLY" : "ACTIVITY";
export const legacyKey = (m: GhManifest, a: GhActivity) => `gh-import:${m.batchId}:${a.key}`;
const normalize = (value: string) =>
  stripAccents(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
function dayInBogota(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}
export function dayWindow(a: Pick<GhActivity, "date" | "endDate">) {
  const startsAt = new Date(`${a.date}T00:00:00-05:00`);
  const endsAt = new Date(new Date(`${a.endDate}T00:00:00-05:00`).getTime() + 86_400_000);
  return { startsAt, endsAt };
}
export interface GhPlannedRow {
  recordId: string;
  email: string;
  personId: string | null;
  action: "ADD" | "EXISTS" | "BLOCKED";
  reason: string;
  attendanceExtent: "FULL" | "PARTIAL";
  attendanceList: "FIRST" | "SECOND" | null;
  points: number;
  decoration: "ADD_PENDING" | "ADD_GOOD" | "EXISTS" | "NONE";
  evidenceAction: "ADD" | "EVALUATE" | "EXISTS" | "NONE";
}
export interface GhPlannedActivity {
  key: string;
  occasionId: string | null;
  action: "CREATE" | "REUSE" | "BLOCKED";
  reason: string;
  rows: GhPlannedRow[];
}
export function evidenceGroup(a: GhActivity) {
  if (a.type === "DECORACION") return { code: "DECORACION", kind: "NEW_MEMBER_TASK" as const };
  if (a.type === "PARTIDO") return { code: "APOYO-ATHLETIC", kind: "BARRA_BRAVA" as const };
  return null;
}
export function stableJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.entries(value)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`)
    .join(",")}}`;
}
type GhTerm = GhSnapshot["terms"][number];
type GhPerson = GhSnapshot["people"][number];
type GhOccasion = GhSnapshot["occasions"][number];
type GhCheckIn = GhSnapshot["checkIns"][number];
type GhEntry = GhSnapshot["entries"][number];

function planRules(manifest: GhManifest, snapshot: GhSnapshot, term: GhTerm) {
  const closed = term.permanence_closed_at || snapshot.generalTableLocked;
  return manifest.permanenceRules.map((r) => {
    const existing = snapshot.rules.find((x) => x.key === r.key);
    const same =
      existing &&
      existing.computation === r.computation &&
      Number(existing.weight) === r.weight &&
      existing.applies_to === r.appliesTo &&
      stableJson(parseParams(r.computation, existing.params).params) ===
        stableJson(parseParams(r.computation, r.params).params);
    const action = existing ? (same ? "EXISTS" : "BLOCKED") : "CREATE";
    return { key: r.key, action: closed ? "BLOCKED" : action, ruleId: existing?.id ?? null };
  });
}

const metadataDiffers = (a: GhActivity, o: GhOccasion) =>
  o.kind !== kindFor(a.type) ||
  (o.assembly_kind ?? null) !== (a.assemblyKind ?? null) ||
  o.category !== categoryFor(a.type) ||
  o.points !== pointsFor(a.type) ||
  o.new_members_only !== a.newMembersOnly ||
  dayInBogota(o.starts_at) !== a.date ||
  !["OPEN", "CLOSED"].includes(o.status);

/** Otra asamblea vigente del mismo día, o la elección de junta que el término ya tiene. */
const clashesWithAssembly = (a: GhActivity, x: GhOccasion) =>
  x.kind === "ASSEMBLY" &&
  x.status !== "CANCELLED" &&
  (dayInBogota(x.starts_at) === a.date ||
    (a.assemblyKind === "BOARD_ELECTION" && x.assembly_kind === "BOARD_ELECTION"));

/** Por qué la actividad no puede crear ni reutilizar su ocasión; vacío si puede. */
function occasionBlock(
  a: GhActivity,
  o: GhOccasion | undefined,
  owned: GhOccasion[],
  term: GhTerm,
  occasions: GhOccasion[],
) {
  if (term.points_closed_at) return "TERM_CLOSED";
  if (a.type === "ASAMBLEA" && term.permanence_closed_at) return "PERMANENCE_CLOSED";
  if (a.date < term.starts_on || a.endDate > term.ends_on) return "DATE_OUTSIDE_TERM";
  if (a.existingOccasionId && !o) return "OCCASION_MISSING";
  if (owned.length > 1 || (owned[0] && o?.id !== owned[0].id)) return "OCCASION_CONFLICT";
  if (o) {
    if (metadataDiffers(a, o)) return "OCCASION_METADATA_CONFLICT";
    if (a.endDate > a.date && (!o.ends_at || new Date(o.ends_at) < dayWindow(a).endsAt))
      return "OCCASION_PERIOD_CONFLICT";
  } else if (
    occasions.some(
      (x) => normalize(x.title) === normalize(a.title) && dayInBogota(x.starts_at) === a.date,
    )
  )
    return "EXISTING_OCCASION_NEEDS_MAPPING";
  if (a.type === "ASAMBLEA" && occasions.some((x) => x.id !== o?.id && clashesWithAssembly(a, x)))
    return "EXISTING_ASSEMBLY_NEEDS_MAPPING";
  return "";
}

/** Por qué no se puede usar el grupo de trabajo que guarda la evidencia de la actividad. */
function evidenceGroupBlock(a: GhActivity, groups: GhSnapshot["groups"], term: GhTerm) {
  const ref = evidenceGroup(a);
  if (!ref) return "";
  if (term.permanence_closed_at) return "PERMANENCE_CLOSED";
  const group = groups.find((g) => g.code === ref.code);
  const usable = group ? group.kind === ref.kind : !groups.some((g) => g.kind === ref.kind);
  return usable ? "" : "EVIDENCE_GROUP_NEEDS_MAPPING";
}

function personBlock(
  person: GhPerson | undefined,
  a: GhActivity,
  manifest: GhManifest,
  term: GhTerm,
) {
  if (!person) return "PERSON_MISSING";
  const eligible = ["ACTIVE", "HONORARY", ...(manifest.allowOnLeavePoints ? ["ON_LEAVE"] : [])];
  if (person.anonymized_at || person.stage !== "MEMBER" || !eligible.includes(person.status ?? ""))
    return "MEMBER_NOT_ELIGIBLE";
  if (a.newMembersOnly && person.first_term_id !== term.id) return "NEW_MEMBERS_ONLY";
  return "";
}

/** El crédito vigente de una asistencia tiene que ser uno solo, de la persona y por el valor. */
function creditDiffers(check: GhCheckIn, points: number, entries: GhEntry[]) {
  const own = entries.filter((e) => e.check_in_id === check.id);
  if (points === 0) return own.length > 0;
  const live = own.filter((e) => e.kind === "CHECKIN" && !isReversed(e, entries));
  return live.length !== 1 || live[0]?.points !== points || live[0]?.person_id !== check.person_id;
}

const isReversed = (entry: GhEntry, entries: GhEntry[]) =>
  entries.some((r) => r.reversal_of_id === entry.id);

/** Una consulta anterior a los campos de asistencia solo distingue completa o excusada. */
function storedExtent(check: GhCheckIn) {
  if (check.attendance_extent !== undefined) return check.attendance_extent;
  return check.status === "EXCUSED" ? null : "FULL";
}

function existingCheckInBlock(
  checks: GhCheckIn[],
  a: GhActivity,
  attendance: Pick<GhPlannedRow, "attendanceExtent" | "attendanceList">,
  entries: GhEntry[],
) {
  const [check] = checks;
  if (!check) return "";
  const settled =
    check.status === "APPROVED" || (a.type === "ASAMBLEA" && check.status === "EXCUSED");
  if (checks.length !== 1 || !settled || creditDiffers(check, pointsFor(a.type), entries))
    return "EXISTING_CHECKIN_CONFLICT";
  return storedExtent(check) === attendance.attendanceExtent &&
    (check.attendance_list ?? null) === attendance.attendanceList
    ? ""
    : "EXISTING_ATTENDANCE_CONFLICT";
}

/** Un ajuste manual a favor puede ser esta misma asistencia: se revisa a mano. */
function manualCreditBlock(person: GhPerson | undefined, a: GhActivity, entries: GhEntry[]) {
  const credited = entries.some(
    (e) =>
      e.person_id === person?.id &&
      ["ADJUSTMENT", "LEGACY"].includes(e.kind) &&
      e.points > 0 &&
      !isReversed(e, entries),
  );
  return credited && pointsFor(a.type) > 0 ? "MANUAL_CREDIT_REVIEW" : "";
}

interface ImportScope {
  manifest: GhManifest;
  snapshot: GhSnapshot;
  term: GhTerm;
  people: Map<string, GhPerson>;
}

/** Qué falta en el grupo que guarda la evidencia: la pertenencia, su evaluación o nada. */
function evidenceOutcome(a: GhActivity, evaluation: string | undefined) {
  const good = a.evidenceEvaluation === "GOOD";
  let evidenceAction: GhPlannedRow["evidenceAction"] = "EXISTS";
  if (!evaluation) evidenceAction = "ADD";
  else if (evaluation === "PENDING" && good) evidenceAction = "EVALUATE";
  let decoration: GhPlannedRow["decoration"] = "NONE";
  if (a.type === "DECORACION")
    decoration = evidenceAction === "EXISTS" ? "EXISTS" : good ? "ADD_GOOD" : "ADD_PENDING";
  return { evidenceAction, decoration };
}

function planRow(
  { manifest, snapshot, term, people }: ImportScope,
  p: GhParticipant,
  a: GhActivity,
  o: GhOccasion | undefined,
  activityBlock: string,
): GhPlannedRow {
  const attendanceExtent = p.attendanceExtent ?? "FULL";
  const attendanceList =
    attendanceExtent === "PARTIAL" ? (p.attendanceEvidence?.[0]?.list ?? null) : null;
  const person = people.get(p.email);
  const checks = snapshot.checkIns.filter(
    (c) => c.occasion_id === o?.id && c.person_id === person?.id,
  );
  const groupRef = evidenceGroup(a);
  const group = snapshot.groups.find((g) => groupRef && g.code === groupRef.code);
  const inGroup = snapshot.groupMemberships.find(
    (m) => m.group_id === group?.id && m.person_id === person?.id,
  );
  const reason =
    activityBlock ||
    personBlock(person, a, manifest, term) ||
    (checks.length
      ? existingCheckInBlock(checks, a, { attendanceExtent, attendanceList }, snapshot.entries)
      : manualCreditBlock(person, a, snapshot.entries)) ||
    (inGroup?.left_at || inGroup?.evaluation === "INSUFFICIENT"
      ? "EVIDENCE_MEMBERSHIP_CONFLICT"
      : "");
  const action = reason ? "BLOCKED" : checks.length ? "EXISTS" : "ADD";
  return {
    recordId: p.recordId,
    email: p.email,
    personId: person?.id ?? null,
    action,
    reason,
    attendanceExtent,
    attendanceList,
    points: action === "ADD" ? pointsFor(a.type) : 0,
    ...(groupRef && !reason
      ? evidenceOutcome(a, inGroup?.evaluation)
      : { evidenceAction: "NONE", decoration: "NONE" }),
  };
}

function summarize(activities: GhPlannedActivity[]) {
  const rows = activities.flatMap((a) => a.rows);
  const added = rows.filter((r) => r.action === "ADD");
  return {
    activitiesToCreate: activities.filter(
      (a) => a.action === "CREATE" && a.rows.some((r) => r.action === "ADD"),
    ).length,
    activitiesToReuse: activities.filter((a) => a.action === "REUSE").length,
    rowsToAdd: added.length,
    fullToAdd: added.filter((r) => r.attendanceExtent === "FULL").length,
    partialToAdd: added.filter((r) => r.attendanceExtent === "PARTIAL").length,
    rowsExisting: rows.filter((r) => r.action === "EXISTS").length,
    rowsBlocked: rows.filter((r) => r.action === "BLOCKED").length,
    pointsToAdd: rows.reduce((s, r) => s + r.points, 0),
    decorationEvidence: rows.filter((r) => r.decoration.startsWith("ADD_")).length,
  };
}

export function planGhImport(manifest: GhManifest, snapshot: GhSnapshot) {
  const term = snapshot.terms.find((t) => t.code === manifest.termCode);
  if (!term) throw new GhImportError("No existe el término del lote");
  if (term.id !== manifest.targetTermId)
    throw new GhImportError("El término no corresponde a la base de destino revisada");
  const people = new Map(snapshot.people.map((p) => [p.email, p]));
  if (people.size !== snapshot.people.length) throw new GhImportError("La consulta repite correos");
  const ruleChanges = planRules(manifest, snapshot, term);
  const ruleConflict = ruleChanges.some((r) => r.action === "BLOCKED");
  const scope: ImportScope = { manifest, snapshot, term, people };

  const mappedOccasions = new Set<string>();
  const activities = manifest.activities.map((a): GhPlannedActivity => {
    const owned = snapshot.occasions.filter((o) => o.legacy_id === legacyKey(manifest, a));
    const o = a.existingOccasionId
      ? snapshot.occasions.find((o) => o.id === a.existingOccasionId)
      : owned[0];
    let reason = ruleConflict
      ? "PERMANENCE_RULE_CONFLICT"
      : occasionBlock(a, o, owned, term, snapshot.occasions);
    if (o && mappedOccasions.has(o.id)) reason = "REPEATED_OCCASION_MAPPING";
    if (o) mappedOccasions.add(o.id);
    reason = evidenceGroupBlock(a, snapshot.groups, term) || reason;
    return {
      key: a.key,
      occasionId: o?.id ?? null,
      action: reason ? "BLOCKED" : o ? "REUSE" : "CREATE",
      reason,
      rows: a.participants.map((p) => planRow(scope, p, a, o, reason)),
    };
  });

  const summary = summarize(activities);
  const warnings = snapshot.rules.length === 0 ? ["NO_GENERAL_PERMANENCE_RULES"] : [];
  const core = { termId: term.id, activities, summary, warnings, ruleChanges };
  const planHash = sha256(stableJson({ manifest, core }));
  return { ...core, planHash, queriedAt: snapshot.queriedAt, environment: snapshot.environment };
}
export type GhPlan = ReturnType<typeof planGhImport>;

/** Si una actividad o una regla del plan está retenida: así no se carga nada. */
export const hasConflicts = (plan: GhPlan) =>
  [...plan.activities, ...plan.ruleChanges].some((item) => item.action === "BLOCKED");
