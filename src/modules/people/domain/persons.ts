import {
  and,
  asc,
  count,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import type { CommandContext, Executor, Tx } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { personEmailChanged, personUpdated } from "@/domain-events/people";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  committee,
  committeeMembership,
  committeeRole,
  membership,
  membershipStatus,
  person,
  personStage,
} from "../schema";
import { committeeRolesLabel } from "./committee-direction-pure";
import { rolesOf } from "./committee-memberships";
import { listLiveRolesByMembership } from "./committee-role-assignments";
import { birthDateSchema, cardUidSchema, documentTypeSchema, normalizePhone } from "./person-pure";

// La persona como eje del CRM (ADR-002): alta manual, edición por ADMIN y listado del admin.

export type PersonRecord = typeof person.$inferSelect;

const emailSchema = z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(254));

export const personInputSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: emailSchema,
  kind: z.enum(["STUDENT", "EXTERNAL"]).default("STUDENT"),
  preferredName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  personalEmail: emailSchema.optional(),
  program: z.string().trim().max(120).optional(),
  documentType: documentTypeSchema
    .or(z.literal("").transform(() => null))
    .nullable()
    .optional(),
  documentNumber: z
    .string()
    .trim()
    .max(80)
    .transform((value) => value || null)
    .nullable()
    .optional(),
  epikId: z
    .string()
    .trim()
    .max(80)
    .transform((value) => value || null)
    .nullable()
    .optional(),
  cardUid: cardUidSchema
    .or(z.literal("").transform(() => null))
    .nullable()
    .optional(),
  birthDate: birthDateSchema
    .or(z.literal("").transform(() => null))
    .nullable()
    .optional(),
});

export type PersonInput = z.infer<typeof personInputSchema>;

function toValues(input: PersonInput) {
  return {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    kind: input.kind,
    preferredName: input.preferredName ?? null,
    phone: input.phone ? normalizePhone(input.phone).value : null,
    personalEmail: input.personalEmail ?? null,
    program: input.program ?? null,
    // Sin definir es que el formulario no lo trae, y no se escribe.
    documentType: input.documentType,
    documentNumber: input.documentNumber,
    epikId: input.epikId,
    cardUid: input.cardUid,
    birthDate: input.birthDate,
  };
}

/** El error de un correo o un carné que ya son de otra persona; cualquier otro sale igual. */
export function personConflict(error: unknown): unknown {
  if (isUniqueViolation(error, "person_card_uid_unique")) {
    return new DomainError(t("T-4103"), "cardUid");
  }
  if (isUniqueViolation(error, "person_email_unique")) {
    return new DomainError(t("T-430"), "email");
  }
  return error;
}

/** Deja en la auditoría y en el evento los campos que le cambiaron a la persona. */
export async function recordPersonUpdate<Field extends string>(
  ctx: CommandContext,
  personId: string,
  changed: Field[],
  before: Record<Field, unknown>,
  after: Record<Field, unknown>,
): Promise<void> {
  await ctx.audit({
    action: "person.updated",
    entityType: "person",
    entityId: personId,
    before: Object.fromEntries(changed.map((field) => [field, before[field]])),
    after: Object.fromEntries(changed.map((field) => [field, after[field]])),
  });
  await ctx.emit(
    eventOf(personUpdated, { actorId: ctx.actor.personId, personId, fields: changed }),
  );
}

/** Alta manual de un prospecto o contacto externo; los miembros entran por el roster o por "dar de alta". */
export async function createPerson(
  ctx: CommandContext,
  input: PersonInput,
): Promise<{ id: string }> {
  const values = toValues(input);
  try {
    const [row] = await ctx.tx
      .insert(person)
      .values({ ...values, stage: "PROSPECT", source: "ADMIN" })
      .returning({ id: person.id });
    if (!row) {
      throw new Error("No se pudo crear la persona");
    }
    await ctx.audit({
      action: "person.created",
      entityType: "person",
      entityId: row.id,
      after: values,
    });
    return row;
  } catch (error) {
    throw personConflict(error);
  }
}

type FormPersonInput = Pick<PersonInput, "email" | "firstName" | "lastName" | "phone" | "program">;

/**
 * Vincula o crea la persona de una respuesta de formulario por correo normalizado (ADR-013, ADR-037):
 * si existe, no toca sus datos; si no, nace como prospecto con `source = FORM`. Nunca crea miembros.
 */
export async function findOrCreatePersonFromForm(
  ctx: CommandContext,
  input: FormPersonInput,
): Promise<{
  id: string;
  created: boolean;
  stage: PersonRecord["stage"];
  kind: PersonRecord["kind"];
}> {
  const [existing] = await ctx.tx
    .select({ id: person.id, stage: person.stage, kind: person.kind })
    .from(person)
    .where(eq(person.email, input.email))
    .for("update");
  if (existing) {
    return { ...existing, created: false };
  }
  const values = {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    phone: input.phone ? normalizePhone(input.phone).value : null,
    program: input.program ?? null,
  };
  const [row] = await ctx.tx
    .insert(person)
    .values({ ...values, kind: "STUDENT", stage: "PROSPECT", source: "FORM" })
    .returning({ id: person.id });
  if (!row) {
    throw new Error("No se pudo crear la persona");
  }
  await ctx.audit({
    action: "person.created",
    entityType: "person",
    entityId: row.id,
    after: { ...values, source: "FORM" },
  });
  return { id: row.id, created: true, stage: "PROSPECT", kind: "STUDENT" };
}

const EDITABLE = [
  "firstName",
  "lastName",
  "email",
  "kind",
  "preferredName",
  "phone",
  "personalEmail",
  "program",
  "documentType",
  "documentNumber",
  "epikId",
  "cardUid",
  "birthDate",
] as const;

/** Edición por ADMIN; cambiar el correo invalida las sesiones anteriores (ADR-034). */
export async function updatePerson(
  ctx: CommandContext,
  id: string,
  input: PersonInput,
): Promise<void> {
  const [before] = await ctx.tx.select().from(person).where(eq(person.id, id));
  if (!before) {
    throw new DomainError(t("T-032"));
  }
  const values = toValues(input);
  const changed = EDITABLE.filter(
    (field) => values[field] !== undefined && before[field] !== values[field],
  );
  if (changed.length === 0) {
    return;
  }
  const emailChanged = changed.includes("email");
  try {
    await ctx.tx
      .update(person)
      .set({ ...values, ...(emailChanged ? { sessionsRevokedAt: sql`now()` } : {}) })
      .where(eq(person.id, id));
  } catch (error) {
    throw personConflict(error);
  }
  await recordPersonUpdate(ctx, id, changed, before, values);
  if (emailChanged) {
    await ctx.emit(eventOf(personEmailChanged, { actorId: ctx.actor.personId, personId: id }));
  }
}

export interface PersonRow {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  email: string;
  documentType: string | null;
  documentNumber: string | null;
  epikId: string | null;
  birthDate: string | null;
  kind: PersonRecord["kind"];
  stage: PersonRecord["stage"];
  membershipStatus: (typeof membership.$inferSelect)["status"] | null;
  firstTermCode: string | null;
  /** "A3 · General", en el término actual. */
  committees: string[];
  anonymized: boolean;
}

interface PersonListParams {
  q: string;
  stage?: string | undefined;
  status?: string | undefined;
  committeeId?: string | undefined;
  /** Ids de personas a las que se acota el listado (un segmento); vacío devuelve nada. */
  personIds?: string[] | undefined;
  page: number;
  pageSize: number;
}

function isOneOf<T extends string>(value: string | undefined, options: readonly T[]): value is T {
  return value !== undefined && (options as readonly string[]).includes(value);
}

/** Códigos de término por id: los términos son pocos y viven en otro módulo (sin join entre esquemas). */
async function termCodesById(): Promise<Map<string, string>> {
  return new Map((await listAllTerms()).map((row) => [row.id, row.code]));
}

/** La persona de la consulta tiene una pertenencia viva a ese comité en el término. */
export function inCommittee(committeeId: string, termId: string): SQL {
  return exists(
    getDb()
      .select({ one: sql`1` })
      .from(committeeMembership)
      .where(
        and(
          eq(committeeMembership.personId, person.id),
          eq(committeeMembership.committeeId, committeeId),
          eq(committeeMembership.termId, termId),
          isNull(committeeMembership.leftAt),
        ),
      ),
  );
}

function peopleWhere(params: PersonListParams, termId: string | undefined): SQL | undefined {
  const { q, stage, status, committeeId, personIds } = params;
  const pattern = `%${q}%`;
  return and(
    q
      ? or(
          sql`similarity(${person.fullName}, ${q}) > 0.2`,
          ilike(person.fullName, pattern),
          ilike(person.email, pattern),
        )
      : undefined,
    isOneOf(stage, personStage.enumValues) ? eq(person.stage, stage) : undefined,
    isOneOf(status, membershipStatus.enumValues) ? eq(membership.status, status) : undefined,
    committeeId && termId ? inCommittee(committeeId, termId) : undefined,
    personIds ? inArray(person.id, personIds) : undefined,
  );
}

export async function listPeople(
  params: PersonListParams,
): Promise<{ rows: PersonRow[]; total: number }> {
  const db = getDb();
  const current = await getCurrentTerm();
  if (params.personIds?.length === 0) {
    return { rows: [], total: 0 };
  }
  const where = peopleWhere(params, current?.id);
  const [rows, [total], termCodes] = await Promise.all([
    db
      .select({
        id: person.id,
        fullName: person.fullName,
        firstName: person.firstName,
        lastName: person.lastName,
        email: person.email,
        documentType: person.documentType,
        documentNumber: person.documentNumber,
        epikId: person.epikId,
        birthDate: person.birthDate,
        kind: person.kind,
        stage: person.stage,
        anonymizedAt: person.anonymizedAt,
        membershipStatus: membership.status,
        firstTermId: membership.firstTermId,
      })
      .from(person)
      .leftJoin(membership, eq(membership.personId, person.id))
      .where(where)
      .orderBy(asc(person.fullName))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize),
    db
      .select({ n: count() })
      .from(person)
      .leftJoin(membership, eq(membership.personId, person.id))
      .where(where),
    termCodesById(),
  ]);
  const committeesByPerson = current
    ? await currentCommitteesFor(
        rows.map((row) => row.id),
        current.id,
      )
    : new Map<string, string[]>();
  return {
    total: total?.n ?? 0,
    rows: rows.map(({ anonymizedAt, firstTermId, ...row }) => ({
      ...row,
      fullName: row.fullName ?? "",
      firstTermCode: firstTermId ? (termCodes.get(firstTermId) ?? null) : null,
      committees: committeesByPerson.get(row.id) ?? [],
      anonymized: anonymizedAt !== null,
    })),
  };
}

/** "A3 · General" por persona en un término (pertenencias vivas). */
async function currentCommitteesFor(
  personIds: string[],
  termId: string,
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (personIds.length === 0) {
    return map;
  }
  const rows = await getDb()
    .select({
      id: committeeMembership.id,
      personId: committeeMembership.personId,
      name: committee.name,
      role: committeeRole.label,
    })
    .from(committeeMembership)
    .innerJoin(committee, eq(committee.id, committeeMembership.committeeId))
    .innerJoin(committeeRole, eq(committeeRole.code, committeeMembership.roleCode))
    .where(
      and(
        inArray(committeeMembership.personId, personIds),
        eq(committeeMembership.termId, termId),
        isNull(committeeMembership.leftAt),
      ),
    )
    .orderBy(asc(committee.name));
  const roles = await listLiveRolesByMembership(
    getDb(),
    rows.map((row) => row.id),
  );
  for (const row of rows) {
    const list = map.get(row.personId) ?? [];
    list.push(`${row.name} · ${committeeRolesLabel(rolesOf(roles, row.id), row.role)}`);
    map.set(row.personId, list);
  }
  return map;
}

export async function getPersonRecord(
  id: string,
  exec: Executor = getDb(),
): Promise<PersonRecord | null> {
  const [row] = await exec.select().from(person).where(eq(person.id, id)).limit(1);
  return row ?? null;
}

/**
 * Para quien va a escribir texto que la persona aportó (ADR-114): dice si ya fue anonimizada, y la
 * toma compartida hasta el fin de la transacción para serializarse con el `for update` de
 * `anonymizePerson` sin hacer cola con quien solo la referencia por clave foránea.
 */
export async function lockPersonAnonymization(
  tx: Tx,
  personId: string,
): Promise<{ anonymized: boolean } | null> {
  const [row] = await tx
    .select({ anonymizedAt: person.anonymizedAt })
    .from(person)
    .where(eq(person.id, personId))
    .for("share");
  return row ? { anonymized: row.anonymizedAt !== null } : null;
}
