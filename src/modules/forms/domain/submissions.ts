import { and, count, desc, eq, gt, ilike, inArray, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { registrationCreated, submissionReceived } from "@/domain-events/forms";
import { getEdition } from "@/modules/events";
import {
  addPersonTags,
  canParticipate,
  findOrCreatePersonFromForm,
  findPersonByEmail,
  getMembershipRef,
  getPeopleByIds,
  recordConsent,
} from "@/modules/people";
import { PrivacyPolicyPendingError, requirePrivacyPolicyVersion } from "@/modules/system";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { logger } from "@/shared/log";
import { editionRegistration, form, formSubmission } from "../schema";
import type { FormView, PublicForm } from "./forms";
import {
  type AnswerValue,
  FORM_MAX_PER_IP,
  FORM_WINDOW_MS,
  formOpenState,
  parseFields,
  personDataFromAnswers,
  publicIdentitySchema,
  validateAnswers,
} from "./pure";
import { newTicket } from "./tickets";

// Respuestas (ADR-013, ADR-037): vinculan o crean la persona por correo, registran el
// consentimiento de tratamiento de datos y ejecutan solo las acciones declaradas; nunca crean
// miembros, puntos ni check-ins. La tarjeta del pipeline la crea `crm` al drenar
// `submission.received`.

type SubmissionRecord = typeof formSubmission.$inferSelect;

class ParticipationUnavailableError extends DomainError {}

interface CreateSubmissionInput {
  form: FormView;
  personId: string | null;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  answers: Record<string, AnswerValue>;
  consentAcceptedAt: Date | null;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Inscribe a la persona y devuelve el código de su entrada, que sale solo aquí (ADR-187); nulo si ya
 * estaba inscrita.
 */
async function registerInEdition(
  ctx: CommandContext,
  target: { editionId: string; personId: string; submissionId: string },
): Promise<string | null> {
  const entry = newTicket();
  const inserted = await ctx.tx
    .insert(editionRegistration)
    .values({ ...target, ticketHash: entry.hash })
    .onConflictDoNothing({
      target: [editionRegistration.editionId, editionRegistration.personId],
    })
    .returning({ id: editionRegistration.id });
  if (inserted.length === 0) {
    return null;
  }
  const edition = await getEdition(target.editionId);
  await ctx.emit(
    eventOf(registrationCreated, {
      actorId: ctx.actor.personId,
      personId: target.personId,
      editionId: target.editionId,
      editionName: edition?.name ?? "",
      submissionId: target.submissionId,
    }),
  );
  return entry.code;
}

/**
 * Inserta la respuesta y ejecuta las acciones que necesitan persona (consentimiento, etiquetas,
 * inscripción) en la misma transacción; emite `submission.received` con payload autosuficiente.
 */
export async function createSubmission(
  ctx: CommandContext,
  input: CreateSubmissionInput,
): Promise<{ id: string; registered: boolean; ticket: string | null }> {
  const member = input.personId ? await getMembershipRef(input.personId, ctx.tx) : null;
  if (
    member?.status === "ON_LEAVE" ||
    (input.form.audience === "MEMBERS" && !canParticipate(member?.status))
  ) {
    throw new ParticipationUnavailableError(t("T-2041"));
  }
  const [currentForm] = await ctx.tx
    .select({ consentRequired: form.consentRequired })
    .from(form)
    .where(eq(form.id, input.form.id))
    .for("share");
  const approvedVersion =
    currentForm?.consentRequired || input.consentAcceptedAt
      ? await requirePrivacyPolicyVersion(ctx)
      : null;
  const policyVersion = input.consentAcceptedAt ? approvedVersion : null;
  const [row] = await ctx.tx
    .insert(formSubmission)
    .values({
      formId: input.form.id,
      personId: input.personId,
      email: input.email,
      firstName: input.firstName ?? null,
      lastName: input.lastName ?? null,
      answers: input.answers,
      consentAcceptedAt: input.consentAcceptedAt,
      policyVersion,
      ip: input.ip ?? null,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
    })
    .returning({ id: formSubmission.id });
  if (!row) {
    throw new Error("No se pudo guardar la respuesta");
  }
  let ticket: string | null = null;
  const actions = input.form.parsedActions;
  if (input.personId) {
    if (input.consentAcceptedAt) {
      await recordConsent(ctx, input.personId, {
        purpose: "DATA_PROCESSING",
        source: "FORM",
        ip: input.ip ?? null,
      });
    }
    if (actions.tagIds.length > 0) {
      await addPersonTags(ctx, input.personId, actions.tagIds);
    }
    if (actions.editionId) {
      ticket = await registerInEdition(ctx, {
        editionId: actions.editionId,
        personId: input.personId,
        submissionId: row.id,
      });
    }
  }
  // Sin el correo: la entrada es de la entidad `form` y la anonimización no la limpia, así que el id de
  // la persona junto a su correo la volvería a identificar. El id de la respuesta ya nombra el hecho.
  await ctx.audit({
    action: "submission.received",
    entityType: "form",
    entityId: input.form.id,
    after: { submissionId: row.id, personId: input.personId },
  });
  await ctx.emit(
    eventOf(submissionReceived, {
      actorId: ctx.actor.personId,
      submissionId: row.id,
      formId: input.form.id,
      formTitle: input.form.title,
      formSlug: input.form.slug,
      personId: input.personId,
      email: input.email,
      actions,
    }),
  );
  return { id: row.id, registered: ticket !== null, ticket };
}

interface SubmitInput {
  identity?: { firstName: string; lastName: string; email: string };
  answers: Record<string, unknown>;
  consent: boolean;
  honeypot?: string | null;
  /** La IP del request, o `null` si no la trajo: va al tope por IP y al actor del comando. */
  ip: string | null;
  userAgent?: string | null;
}

interface SubmitRejection {
  ok: false;
  code: "CLOSED" | "FULL" | "DUPLICATE" | "RATE_LIMITED" | "CONSENT" | "INVALID" | "POLICY_PENDING";
  errors: Record<string, string>;
}

type SubmitResult =
  | {
      ok: true;
      submissionId: string | null;
      registered: boolean;
      honeypot: boolean;
      /** El código de la entrada, si inscribió a una edición: sale solo aquí. */
      ticket: string | null;
    }
  | SubmitRejection;

function rejected(
  code: SubmitRejection["code"],
  errors: Record<string, string> = {},
): SubmitRejection {
  return { ok: false, code, errors };
}

async function countRecentByIp(ip: string, now: Date): Promise<number> {
  const since = new Date(now.getTime() - FORM_WINDOW_MS);
  const [row] = await getDb()
    .select({ n: count() })
    .from(formSubmission)
    .where(and(eq(formSubmission.ip, ip), gt(formSubmission.createdAt, since)));
  return row?.n ?? 0;
}

interface Submitter {
  personId: string;
  email: string;
  firstName: string;
}

/** Quién responde: el actor en un formulario de miembros; en uno público, lo que escribió. */
function readIdentity(target: PublicForm, actor: Submitter | null, raw: SubmitInput["identity"]) {
  if (target.audience === "MEMBERS") {
    return actor
      ? {
          ok: true as const,
          personId: actor.personId,
          firstName: actor.firstName,
          lastName: null,
          email: actor.email.toLowerCase(),
        }
      : rejected("INVALID");
  }
  const parsed = publicIdentitySchema.safeParse(raw ?? {});
  if (parsed.success) {
    return { ok: true as const, personId: null, ...parsed.data };
  }
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "email");
    errors[key] = key === "email" ? "T-854" : "T-853";
  }
  return rejected("INVALID", errors);
}

/** La persona del correo; si no existe, se crea solo cuando el formulario lo declara. */
async function resolvePerson(
  ctx: CommandContext,
  target: PublicForm,
  identity: { email: string; firstName: string | null; lastName: string | null },
  answers: Record<string, AnswerValue>,
): Promise<string | null> {
  if (!target.parsedActions.createPerson) {
    return (await findPersonByEmail(identity.email))?.id ?? null;
  }
  const person = await findOrCreatePersonFromForm(ctx, {
    email: identity.email,
    firstName: identity.firstName ?? "",
    lastName: identity.lastName ?? "",
    ...personDataFromAnswers(answers),
  });
  return person.id;
}

/** Las que descubre la transacción: al lanzarse revierten la persona y los demás efectos. */
function rejectionOf(error: unknown): SubmitRejection {
  if (error instanceof PrivacyPolicyPendingError) {
    return rejected("POLICY_PENDING");
  }
  if (error instanceof ParticipationUnavailableError) {
    return rejected("INVALID");
  }
  throw error;
}

/**
 * Envío desde `/f/[slug]`: público sin sesión o de miembros con el actor. El campo trampa lleno
 * responde "gracias" sin guardar; el tope y la ventana se comprueban con el formulario bloqueado.
 */
export async function submitFormAs(
  actor: Submitter | null,
  target: PublicForm,
  input: SubmitInput,
  now = new Date(),
): Promise<SubmitResult> {
  if (input.honeypot?.trim()) {
    logger.warn(
      { formId: target.id, ip: input.ip },
      "formulario: campo trampa lleno, respuesta descartada",
    );
    return { ok: true, submissionId: null, registered: false, honeypot: true, ticket: null };
  }
  if (target.state !== "OPEN") {
    return rejected(target.state);
  }
  if (actor && (await getMembershipRef(actor.personId))?.status === "ON_LEAVE") {
    return rejected("INVALID");
  }
  const identity = readIdentity(target, actor, input.identity);
  if (!identity.ok) {
    return identity;
  }
  const checked = validateAnswers(target.parsedFields, input.answers);
  if (!checked.ok) {
    return rejected("INVALID", checked.errors);
  }
  const { answers } = checked;
  const isPublic = target.audience === "PUBLIC";
  if (isPublic && target.consentRequired && !input.consent) {
    return rejected("CONSENT", { consent: "T-858" });
  }
  if (isPublic && input.ip && (await countRecentByIp(input.ip, now)) >= FORM_MAX_PER_IP) {
    return rejected("RATE_LIMITED");
  }
  const commandActor: Actor = { personId: actor?.personId ?? null, ip: input.ip };
  return runCommand(commandActor, async (ctx): Promise<SubmitResult> => {
    const [locked] = await ctx.tx.select().from(form).where(eq(form.id, target.id)).for("update");
    if (!locked) {
      return rejected("CLOSED");
    }
    const [current] = await ctx.tx
      .select({ n: count() })
      .from(formSubmission)
      .where(eq(formSubmission.formId, target.id));
    const state = formOpenState(locked, current?.n ?? 0, now);
    if (state !== "OPEN") {
      return rejected(state);
    }
    if (!locked.allowMultiple) {
      const [existing] = await ctx.tx
        .select({ id: formSubmission.id })
        .from(formSubmission)
        .where(and(eq(formSubmission.formId, target.id), eq(formSubmission.email, identity.email)))
        .limit(1);
      if (existing) {
        return rejected("DUPLICATE", { email: "T-862" });
      }
    }
    const created = await createSubmission(ctx, {
      form: target,
      personId: identity.personId ?? (await resolvePerson(ctx, target, identity, answers)),
      email: identity.email,
      firstName: identity.firstName,
      lastName: identity.lastName,
      answers,
      consentAcceptedAt: isPublic && input.consent ? now : null,
      ip: input.ip,
      userAgent: input.userAgent ?? null,
    });
    return {
      ok: true,
      submissionId: created.id,
      registered: created.registered,
      honeypot: false,
      ticket: created.ticket,
    };
  }).catch(rejectionOf);
}

export interface SubmissionListRow extends SubmissionRecord {
  personName: string | null;
  formTitle: string;
  formSlug: string;
}

interface SubmissionListParams {
  formId?: string | undefined;
  q: string;
  page: number;
  pageSize: number;
}

const joinedColumns = { row: formSubmission, formTitle: form.title, formSlug: form.slug };

async function withPeople(
  items: Array<{ row: SubmissionRecord; formTitle: string; formSlug: string }>,
): Promise<SubmissionListRow[]> {
  const people = await getPeopleByIds(
    items.map((item) => item.row.personId).filter((id) => id !== null),
  );
  return items.map(({ row, formTitle, formSlug }) => ({
    ...row,
    formTitle,
    formSlug,
    personName: row.personId ? (people.get(row.personId)?.fullName ?? null) : null,
  }));
}

export async function listSubmissions(
  params: SubmissionListParams,
): Promise<{ rows: SubmissionListRow[]; total: number }> {
  const conditions = [];
  if (params.formId) {
    conditions.push(eq(formSubmission.formId, params.formId));
  }
  if (params.q) {
    const pattern = `%${params.q}%`;
    conditions.push(
      or(
        ilike(formSubmission.email, pattern),
        ilike(formSubmission.firstName, pattern),
        ilike(formSubmission.lastName, pattern),
      ),
    );
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const db = getDb();
  const [rows, [total], target] = await Promise.all([
    db
      .select(joinedColumns)
      .from(formSubmission)
      .innerJoin(form, eq(form.id, formSubmission.formId))
      .where(where)
      .orderBy(desc(formSubmission.createdAt))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize),
    db.select({ n: count() }).from(formSubmission).where(where),
    params.formId
      ? db.select({ fields: form.fields }).from(form).where(eq(form.id, params.formId)).limit(1)
      : [],
  ]);
  // Con el formulario fijado, cada fila lleva todas las claves de sus campos (el CSV sale parejo).
  const keys = target[0] ? parseFields(target[0].fields).map((field) => field.key) : null;
  return {
    rows: await withPeople(
      keys
        ? rows.map((item) => ({
            ...item,
            row: {
              ...item.row,
              answers: Object.fromEntries(keys.map((key) => [key, item.row.answers[key] ?? null])),
            },
          }))
        : rows,
    ),
    total: total?.n ?? 0,
  };
}

export async function getSubmission(id: string): Promise<SubmissionListRow | null> {
  const [row] = await getDb()
    .select(joinedColumns)
    .from(formSubmission)
    .innerJoin(form, eq(form.id, formSubmission.formId))
    .where(eq(formSubmission.id, id))
    .limit(1);
  const [found] = await withPeople(row ? [row] : []);
  return found ?? null;
}

/** Respuestas de una persona, de la más reciente a la más vieja (pestaña Formularios de la 360). */
export async function listSubmissionsByPerson(personId: string): Promise<SubmissionListRow[]> {
  const rows = await getDb()
    .select(joinedColumns)
    .from(formSubmission)
    .innerJoin(form, eq(form.id, formSubmission.formId))
    .where(eq(formSubmission.personId, personId))
    .orderBy(desc(formSubmission.createdAt));
  return withPeople(rows);
}

/** Al salir de la OE o anonimizar se borran las respuestas (ADR-030); devuelve cuántas. */
export async function deleteSubmissionsFor(exec: Executor, personId: string): Promise<number> {
  const rows = await exec
    .delete(formSubmission)
    .where(eq(formSubmission.personId, personId))
    .returning({ id: formSubmission.id });
  return rows.length;
}

/** Respuestas por id (las inscripciones a convocatorias muestran lo que respondió cada persona). */
export async function getSubmissionsByIds(ids: string[]): Promise<Map<string, SubmissionRecord>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await getDb().select().from(formSubmission).where(inArray(formSubmission.id, ids));
  return new Map(rows.map((row) => [row.id, row]));
}
