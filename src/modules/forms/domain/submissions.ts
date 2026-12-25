import { and, desc, eq, getTableColumns, gt, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { containsText, filterBy } from "@/db/filters";
import { type Page, type PageRequest, readPage, writtenRow } from "@/db/rows";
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
import { uniqueIds } from "@/shared/lib/unique-ids";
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
 * Las acciones que necesitan persona: consentimiento, etiquetas e inscripción. Devuelve el código de
 * la entrada, si la inscribió.
 */
async function runPersonActions(
  ctx: CommandContext,
  input: CreateSubmissionInput,
  personId: string,
  submissionId: string,
): Promise<string | null> {
  const { tagIds, editionId } = input.form.parsedActions;
  if (input.consentAcceptedAt) {
    await recordConsent(ctx, personId, {
      purpose: "DATA_PROCESSING",
      source: "FORM",
      ip: input.ip ?? null,
    });
  }
  if (tagIds.length > 0) {
    await addPersonTags(ctx, personId, tagIds);
  }
  return editionId ? registerInEdition(ctx, { editionId, personId, submissionId }) : null;
}

/**
 * Inserta la respuesta y ejecuta sus acciones en la misma transacción; emite `submission.received`
 * con payload autosuficiente.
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
  const row = await writtenRow(
    ctx.tx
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
      .returning({ id: formSubmission.id }),
  );
  const ticket = input.personId ? await runPersonActions(ctx, input, input.personId, row.id) : null;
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
      actions: input.form.parsedActions,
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

/** El aviso de cada rechazo. */
export const REJECTION_COPY = {
  CLOSED: "T-860",
  FULL: "T-861",
  DUPLICATE: "T-862",
  RATE_LIMITED: "T-863",
  CONSENT: "T-858",
  INVALID: "T-866",
  POLICY_PENDING: "T-1178",
} as const;

interface SubmitRejection {
  ok: false;
  code: keyof typeof REJECTION_COPY;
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
  return getDb().$count(
    formSubmission,
    and(eq(formSubmission.ip, ip), gt(formSubmission.createdAt, since)),
  );
}

interface Submitter {
  personId: string;
  email: string;
  firstName: string;
}

interface Identity {
  ok: true;
  personId: string | null;
  firstName: string;
  lastName: string | null;
  email: string;
}

/** Quién responde: el actor en un formulario de miembros; en uno público, lo que escribió. */
function readIdentity(
  target: PublicForm,
  actor: Submitter | null,
  raw: SubmitInput["identity"],
): Identity | SubmitRejection {
  if (target.audience === "MEMBERS") {
    if (!actor) {
      return rejected("INVALID");
    }
    return {
      ok: true,
      personId: actor.personId,
      firstName: actor.firstName,
      lastName: null,
      email: actor.email.toLowerCase(),
    };
  }
  const parsed = publicIdentitySchema.safeParse(raw ?? {});
  if (parsed.success) {
    return { ok: true, personId: null, ...parsed.data };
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
  identity: Identity,
  answers: Record<string, AnswerValue>,
): Promise<string | null> {
  if (!target.parsedActions.createPerson) {
    return (await findPersonByEmail(identity.email))?.id ?? null;
  }
  const person = await findOrCreatePersonFromForm(ctx, {
    email: identity.email,
    firstName: identity.firstName,
    lastName: identity.lastName ?? "",
    ...personDataFromAnswers(answers),
  });
  return person.id;
}

/** El rechazo de lo que lanzó `createSubmission`, ya revertida la transacción; otro error se relanza. */
function rejectionOf(error: unknown): SubmitRejection {
  if (error instanceof PrivacyPolicyPendingError) {
    return rejected("POLICY_PENDING");
  }
  if (error instanceof ParticipationUnavailableError) {
    return rejected("INVALID");
  }
  throw error;
}

/** Lo que rechaza la respuesta antes de abrir la transacción, o quién responde y qué. */
async function checkSubmission(
  actor: Submitter | null,
  target: PublicForm,
  input: SubmitInput,
  now: Date,
): Promise<
  { ok: true; identity: Identity; answers: Record<string, AnswerValue> } | SubmitRejection
> {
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
  const isPublic = target.audience === "PUBLIC";
  if (isPublic && target.consentRequired && !input.consent) {
    return rejected("CONSENT", { consent: "T-858" });
  }
  if (isPublic && input.ip && (await countRecentByIp(input.ip, now)) >= FORM_MAX_PER_IP) {
    return rejected("RATE_LIMITED");
  }
  return { ok: true, identity, answers: checked.answers };
}

/** El tope, la ventana y la respuesta repetida, con el formulario bloqueado. */
async function lockedRejection(
  ctx: CommandContext,
  formId: string,
  email: string,
  now: Date,
): Promise<SubmitRejection | null> {
  const [locked] = await ctx.tx.select().from(form).where(eq(form.id, formId)).for("update");
  if (!locked) {
    return rejected("CLOSED");
  }
  const current = await ctx.tx.$count(formSubmission, eq(formSubmission.formId, formId));
  const state = formOpenState(locked, current, now);
  if (state !== "OPEN") {
    return rejected(state);
  }
  if (locked.allowMultiple) {
    return null;
  }
  const [existing] = await ctx.tx
    .select({ id: formSubmission.id })
    .from(formSubmission)
    .where(and(eq(formSubmission.formId, formId), eq(formSubmission.email, email)))
    .limit(1);
  return existing ? rejected("DUPLICATE", { email: "T-862" }) : null;
}

/**
 * Envío desde `/f/[slug]`: público sin sesión o de miembros con el actor. El campo trampa lleno
 * responde "gracias" sin guardar.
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
  const checked = await checkSubmission(actor, target, input, now);
  if (!checked.ok) {
    return checked;
  }
  const { identity, answers } = checked;
  const commandActor: Actor = { personId: actor?.personId ?? null, ip: input.ip };
  return runCommand(commandActor, async (ctx): Promise<SubmitResult> => {
    const rejection = await lockedRejection(ctx, target.id, identity.email, now);
    if (rejection) {
      return rejection;
    }
    const created = await createSubmission(ctx, {
      form: target,
      personId: identity.personId ?? (await resolvePerson(ctx, target, identity, answers)),
      email: identity.email,
      firstName: identity.firstName,
      lastName: identity.lastName,
      answers,
      consentAcceptedAt: target.audience === "PUBLIC" && input.consent ? now : null,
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

interface SubmissionListParams extends PageRequest {
  formId?: string | undefined;
  q: string;
}

const listColumns = {
  ...getTableColumns(formSubmission),
  formTitle: form.title,
  formSlug: form.slug,
};

async function withPeople(
  rows: Array<Omit<SubmissionListRow, "personName">>,
): Promise<SubmissionListRow[]> {
  const people = await getPeopleByIds(uniqueIds(rows.map((row) => row.personId)));
  return rows.map((row) => ({
    ...row,
    personName: row.personId ? (people.get(row.personId)?.fullName ?? null) : null,
  }));
}

export async function listSubmissions(
  params: SubmissionListParams,
): Promise<Page<SubmissionListRow>> {
  const where = and(
    filterBy(formSubmission.formId, params.formId),
    containsText(params.q, formSubmission.email, formSubmission.firstName, formSubmission.lastName),
  );
  const db = getDb();
  const [{ rows, total }, target] = await Promise.all([
    readPage(
      params,
      db
        .select(listColumns)
        .from(formSubmission)
        .innerJoin(form, eq(form.id, formSubmission.formId))
        .where(where)
        .orderBy(desc(formSubmission.createdAt)),
      db.$count(formSubmission, where),
    ),
    params.formId
      ? db.select({ fields: form.fields }).from(form).where(eq(form.id, params.formId)).limit(1)
      : [],
  ]);
  // Con el formulario fijado, cada fila lleva todas las claves de sus campos (el CSV sale parejo).
  const keys = target[0] ? parseFields(target[0].fields).map((field) => field.key) : null;
  const filled = keys
    ? rows.map((row) => ({
        ...row,
        answers: Object.fromEntries(keys.map((key) => [key, row.answers[key] ?? null])),
      }))
    : rows;
  return { rows: await withPeople(filled), total };
}

export async function getSubmission(id: string): Promise<SubmissionListRow | null> {
  const [row] = await getDb()
    .select(listColumns)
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
    .select(listColumns)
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
