"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCommitteeCapability } from "@/app/_authz/committee";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { formOptional, formRaw, formText } from "@/app/_lib/form";
import { creativeRequestSchema, publishCreativeAs, requestCreativeAs } from "@/modules/comms";
import { committeeAnnouncementSchema, createCommitteeAnnouncementAs } from "@/modules/content";
import {
  approvalRequestSchema,
  approvalVersionSchema,
  contractRequestSchema,
  desistPurchaseAs,
  getBudget,
  prerequestInputSchema,
  purchaseCancellationSchema,
  purchasePaymentSchema,
  purchaseRequestSchema,
  recordPurchasePaymentAs,
  requestBudgetApprovalAs,
  requestContractAs,
  requestEventApprovalAs,
  requestPurchaseAs,
  requestTransferAs,
  resubmitEventApprovalAs,
  submitPrerequestAs,
  transferInputSchema,
  withdrawPurchaseAs,
} from "@/modules/finance";
import {
  createOccasionAs,
  createOccasionSeriesAs,
  occasionInputSchema,
} from "@/modules/participation";
import {
  addCommitteeMemberAs,
  type CommitteeArea,
  type CommitteeRoleRow,
  committeeProfileSchema,
  getPeopleByIds,
  listCommitteeRoles,
  type RoleView,
  removalRequestSchema,
  requestCommitteeRemovalAs,
  rosterChangeSchema,
  setMemberRolesAs,
  setRepresentativeAs,
  updateCommitteeProfileAs,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { bogotaInputToUtc, LOCAL_INPUT } from "@/shared/lib/dates";
import { areaHref } from "./_ui/href";

// Acciones de la vista del comité (ADR-058): cada una exige la capacidad de su área, que tienen ADMIN,
// el líder técnico y la dirección por sus cargos, y vuelve al área con un aviso o con el error.

const slugSchema = z.string().regex(/^[a-z0-9-]+$/);

type Params = Record<string, string>;

/** El área desde la que se envió el formulario y los parámetros que reabren su panel. */
type Origin = { slug: string; area: CommitteeArea; panel?: Params };

function originHref({ slug, area, panel }: Origin, extra: Params = {}): string {
  return areaHref(slug, area, { ...panel, ...extra });
}

function reject(origin: Origin, message = t("T-260")): never {
  redirect(originHref(origin, { error: message }));
}

/** La entrada leída por su esquema; si no pasa, vuelve al panel. */
function valid<Input>(origin: Origin, parsed: z.ZodSafeParseResult<Input>): Input {
  if (!parsed.success) {
    reject(origin);
  }
  return parsed.data;
}

/** Corre el comando; lo que rechace el dominio vuelve al panel. */
async function attempt<Result>(origin: Origin, command: () => Promise<Result>): Promise<Result> {
  try {
    return await command();
  } catch (error) {
    reject(origin, rejectionMessage(error));
  }
}

/** Vuelve al área con el aviso de `done`. */
function finish(
  { slug, area }: Origin,
  done: Params = { guardado: "1" },
  alsoStale: string[] = [],
): never {
  for (const path of [`/admin/comites/${slug}`, ...alsoStale]) {
    revalidatePath(path);
  }
  redirect(areaHref(slug, area, done));
}

async function run(
  origin: Origin,
  command: () => Promise<unknown>,
  done?: Params,
  alsoStale?: string[],
): Promise<never> {
  await attempt(origin, command);
  finish(origin, done, alsoStale);
}

/** Un aval que pide un formulario del navegador, que espera el error como valor y navega él mismo. */
async function requestApproval(
  slug: string,
  command: () => Promise<unknown>,
): Promise<{ error?: string }> {
  try {
    await command();
  } catch (error) {
    return { error: rejectionMessage(error) };
  }
  revalidatePath(`/admin/comites/${slug}`);
  revalidatePath("/admin/avales");
  revalidatePath("/admin/mesa");
  return {};
}

// Actividades, con OCCASIONS: una ocasión nueva nace en borrador con el comité fijo; la serie semanal
// crea reuniones abiertas sin puntos (ADR-035).

export async function proposeOccasionAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const origin: Origin = { slug, area: "actividades", panel: { accion: "nueva" } };
  const access = await requireCommitteeCapability(slug, "OCCASIONS", originHref(origin));
  const parsed = occasionInputSchema.safeParse({
    title: formText(formData, "title"),
    kind: "ACTIVITY",
    category: formText(formData, "category") || "OTHER",
    sport: formText(formData, "sport"),
    opponent: formText(formData, "opponent"),
    scoreMode: formText(formData, "scoreMode") || undefined,
    description: formText(formData, "description"),
    location: formText(formData, "location"),
    startsAt: formText(formData, "startsAt"),
    endsAt: formText(formData, "endsAt") || undefined,
    points: formText(formData, "points") || "0",
    approval: formText(formData, "approval") || "AUTO",
    committeeId: access.roster.committee.id,
  });
  if (!parsed.success) {
    reject(origin, parsed.error.issues[0]?.message);
  }
  await run(origin, async () => createOccasionAs(await actorContext(access.actor), parsed.data));
}

const seriesSchema = z.object({
  title: z.string().trim().min(2).max(120),
  firstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.coerce.number().int().min(15).max(600),
  location: z.string().trim().max(200).default(""),
});

export async function createSeriesAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const origin: Origin = { slug, area: "actividades", panel: { accion: "serie" } };
  const access = await requireCommitteeCapability(slug, "OCCASIONS", originHref(origin));
  const input = valid(
    origin,
    seriesSchema.safeParse({
      title: formText(formData, "title"),
      firstDate: formText(formData, "firstDate"),
      time: formText(formData, "time"),
      durationMinutes: formText(formData, "durationMinutes") || "90",
      location: formText(formData, "location"),
    }),
  );
  const firstStartsAt = `${input.firstDate}T${input.time}`;
  if (!LOCAL_INPUT.test(firstStartsAt)) {
    reject(origin);
  }
  const { created, lastStartsAt } = await attempt(origin, async () =>
    createOccasionSeriesAs(await actorContext(access.actor), {
      committeeId: access.roster.committee.id,
      title: input.title,
      firstStartsAt: bogotaInputToUtc(firstStartsAt),
      durationMinutes: input.durationMinutes,
      location: input.location,
    }),
  );
  finish(origin, {
    serie: String(created),
    hasta: lastStartsAt ? lastStartsAt.toISOString() : "",
  });
}

// Personas, con ROSTER; las guardas finas viven en `people`.

async function rosterOf(origin: Origin) {
  const access = await requireCommitteeCapability(origin.slug, "ROSTER", originHref(origin));
  const { term, committee, members } = access.roster;
  if (!term) {
    reject({ slug: origin.slug, area: "personas" }, t("T-2140"));
  }
  return {
    actor: await actorContext(access.actor),
    scope: { committeeId: committee.id, termId: term.id },
    context: access.context,
    members,
    canDirect: access.capabilities.has("DIRECTION"),
  };
}

/**
 * Los cargos marcados en las casillas `role-CODIGO` y `co-CODIGO`. Uno de dirección que el actor no
 * puede tocar (sin DIRECTION) se conserva como está en `current`.
 */
function rolesFromForm(
  formData: FormData,
  catalog: CommitteeRoleRow[],
  current: RoleView[],
  canDirect: boolean,
): Array<{ roleCode: string; coDirector: boolean }> {
  return catalog.flatMap(({ code, isLeadership }) => {
    if (code === "MIEMBRO") return [];
    if (isLeadership && !canDirect) {
      return current
        .filter((role) => role.roleCode === code)
        .map(({ roleCode, coDirector }) => ({ roleCode, coDirector }));
    }
    return formData.get(`role-${code}`) === "on"
      ? [{ roleCode: code, coDirector: formData.get(`co-${code}`) === "on" }]
      : [];
  });
}

export async function addMemberAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const q = formText(formData, "q");
  const origin: Origin = {
    slug,
    area: "personas",
    panel: { accion: "agregar", ...(q ? { q } : {}) },
  };
  const { actor, scope, context, canDirect } = await rosterOf(origin);
  const input = valid(
    origin,
    rosterChangeSchema.safeParse({
      personId: formText(formData, "personId"),
      roles: rolesFromForm(formData, await listCommitteeRoles(), [], canDirect),
    }),
  );
  await attempt(origin, () => addCommitteeMemberAs(actor, scope, context, input));
  const people = await getPeopleByIds([input.personId]);
  finish(origin, { agregado: people.get(input.personId)?.fullName?.trim() ?? "" });
}

export async function setRolesAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const personId = formText(formData, "personId");
  const origin: Origin = {
    slug,
    area: "personas",
    panel: { accion: "cargos", persona: personId },
  };
  const { actor, scope, context, members, canDirect } = await rosterOf(origin);
  const current = members.find((item) => item.personId === personId)?.roles ?? [];
  const input = valid(
    origin,
    rosterChangeSchema.safeParse({
      personId,
      roles: rolesFromForm(formData, await listCommitteeRoles(), current, canDirect),
    }),
  );
  await run(origin, () => setMemberRolesAs(actor, scope, context, input));
}

export async function requestRemovalAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const personId = formText(formData, "personId");
  const origin: Origin = {
    slug,
    area: "personas",
    panel: { accion: "retiro", persona: personId },
  };
  const { actor, scope, context } = await rosterOf(origin);
  const input = valid(
    origin,
    removalRequestSchema.safeParse({ personId, reason: formText(formData, "reason") }),
  );
  await run(origin, () => requestCommitteeRemovalAs(actor, scope, context, input), {
    pedido: "1",
  });
}

const representativeIdSchema = z.string().regex(/^[a-z0-9-]*$/);

/** El titular y el suplente del término ante la Asamblea Directiva, entre los miembros activos (ADR-060). */
export async function setRepresentativesAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const origin: Origin = { slug, area: "personas" };
  const access = await requireCommitteeCapability(slug, "ROSTER", originHref(origin));
  const term = await getCurrentTerm();
  if (!term) {
    reject(origin);
  }
  const actor = await actorContext(access.actor);
  await run(
    origin,
    async () => {
      for (const role of ["TITULAR", "SUPLENTE"] as const) {
        await setRepresentativeAs(actor, {
          committeeId: access.roster.committee.id,
          termId: term.id,
          role,
          personId: representativeIdSchema.parse(formText(formData, role.toLowerCase())) || null,
        });
      }
    },
    undefined,
    ["/admin/asambleas"],
  );
}

// Comunicación: la cartelera y las piezas con BOARD, la ficha con PROFILE.

export async function submitCreativeAction(
  slug: string,
  raw: unknown,
): Promise<{ error?: string }> {
  const validSlug = slugSchema.parse(slug);
  const access = await requireCommitteeCapability(
    validSlug,
    "BOARD",
    areaHref(validSlug, "comunicacion"),
  );
  const parsed = creativeRequestSchema.safeParse(raw);
  if (!parsed.success) return { error: t("T-260") };
  return requestApproval(validSlug, async () =>
    requestCreativeAs(await actorContext(access.actor), access.roster.committee.id, parsed.data),
  );
}

export async function publishCreativeAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const origin: Origin = { slug, area: "comunicacion" };
  const access = await requireCommitteeCapability(slug, "BOARD", originHref(origin));
  const id = valid(origin, z.cuid2().safeParse(formData.get("pieceId")));
  await run(
    origin,
    async () => publishCreativeAs(await actorContext(access.actor), access.roster.committee.id, id),
    { guardado: "difusion" },
    [`/app/comites/${slug}`, "/admin/avales"],
  );
}

export async function createCommitteeAnnouncementAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const origin: Origin = { slug, area: "comunicacion", panel: { accion: "anuncio" } };
  const access = await requireCommitteeCapability(slug, "BOARD", originHref(origin));
  const input = valid(
    origin,
    committeeAnnouncementSchema.safeParse({
      title: formText(formData, "title"),
      body: formRaw(formData, "body"),
      push: formData.get("push") === "on",
    }),
  );
  await run(origin, async () =>
    createCommitteeAnnouncementAs(
      await actorContext(access.actor),
      access.roster.committee.id,
      input,
    ),
  );
}

export async function updateProfileAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const origin: Origin = { slug, area: "comunicacion" };
  const access = await requireCommitteeCapability(slug, "PROFILE", originHref(origin));
  const input = valid(
    origin,
    committeeProfileSchema.safeParse({
      presentation: formRaw(formData, "presentation"),
      contactUrl: formText(formData, "contactUrl"),
    }),
  );
  await run(origin, async () =>
    updateCommitteeProfileAs(await actorContext(access.actor), access.roster.committee.id, input),
  );
}

// Finanzas, con FINANCE: la presolicitud del mes, las compras y los traslados sobre un presupuesto del
// comité, y los avales (ADR-059).

/** Quién pide y para qué comité; un presupuesto que no es de ese comité no pasa. */
async function financeOf(slug: string, budgetId: string) {
  const origin: Origin = { slug, area: "finanzas" };
  const access = await requireCommitteeCapability(slug, "FINANCE", originHref(origin));
  const committeeId = access.roster.committee.id;
  if (budgetId && (await getBudget(budgetId))?.committeeId !== committeeId) {
    reject(origin, t("T-032"));
  }
  return { origin, budgetId, actor: await actorContext(access.actor), scope: { committeeId } };
}

function financeForm(formData: FormData) {
  return financeOf(slugSchema.parse(formData.get("slug")), formText(formData, "budgetId"));
}

export async function submitPrerequestAction(formData: FormData): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  const input = valid(
    origin,
    prerequestInputSchema.safeParse({
      budgetId,
      month: formText(formData, "month"),
      notes: formText(formData, "notes"),
    }),
  );
  await run(origin, () => submitPrerequestAs(actor, input, scope), { guardado: "presolicitud" });
}

export async function requestPurchaseAction(formData: FormData): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  const input = valid(
    origin,
    purchaseRequestSchema.safeParse({
      requestId: formText(formData, "requestId"),
      budgetId,
      lineId: formText(formData, "lineId"),
      plannedOn: formText(formData, "plannedOn"),
      amount: formText(formData, "amount"),
      description: formText(formData, "description"),
      supplier: formText(formData, "supplier"),
      approvalId: formOptional(formData, "approvalId"),
    }),
  );
  await run(origin, () => requestPurchaseAs(actor, input, scope), { guardado: "compra" });
}

export async function submitContractAction(
  slug: string,
  raw: unknown,
): Promise<{ error?: string }> {
  const validSlug = slugSchema.parse(slug);
  const { actor, scope } = await financeOf(validSlug, "");
  const parsed = contractRequestSchema.safeParse(raw);
  if (!parsed.success) return { error: t("T-260") };
  return requestApproval(validSlug, () => requestContractAs(actor, parsed.data, scope));
}

export async function recordPurchasePaymentAction(formData: FormData): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  const input = valid(
    origin,
    purchasePaymentSchema.safeParse({
      budgetId,
      purchaseId: formText(formData, "purchaseId"),
      paidOn: formText(formData, "paidOn"),
    }),
  );
  await run(origin, () => recordPurchasePaymentAs(actor, input, scope), { guardado: "pago" });
}

/** El comité retira la compra pendiente o desiste de la aprobada sin pago, con motivo (ADR-207). */
async function cancelPurchase(
  formData: FormData,
  command: typeof withdrawPurchaseAs | typeof desistPurchaseAs,
  guardado: string,
): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  const input = valid(
    origin,
    purchaseCancellationSchema.safeParse({
      budgetId,
      purchaseId: formText(formData, "purchaseId"),
      note: formText(formData, "note"),
    }),
  );
  await run(origin, () => command(actor, input, scope), { guardado });
}

export async function withdrawPurchaseAction(formData: FormData): Promise<void> {
  await cancelPurchase(formData, withdrawPurchaseAs, "retirada");
}

export async function desistPurchaseAction(formData: FormData): Promise<void> {
  await cancelPurchase(formData, desistPurchaseAs, "desistida");
}

export async function requestBudgetApprovalAction(formData: FormData): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  await run(origin, () => requestBudgetApprovalAs(actor, budgetId, scope), {
    guardado: "aval-presupuesto",
  });
}

export async function requestTransferAction(formData: FormData): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  const input = valid(
    origin,
    transferInputSchema.safeParse({
      budgetId,
      fromLineId: formText(formData, "fromLineId"),
      toLineId: formText(formData, "toLineId"),
      amount: formText(formData, "amount"),
      reason: formText(formData, "reason"),
      approvalId: formOptional(formData, "approvalId"),
    }),
  );
  await run(origin, () => requestTransferAs(actor, input, scope), { guardado: "traslado" });
}

/** Lo que lleva un aval de evento, al pedirlo y en cada versión corregida. */
function eventFields(formData: FormData) {
  return {
    title: formText(formData, "title"),
    description: formText(formData, "description"),
    eventOn: formText(formData, "eventOn"),
    riskLevel: formText(formData, "riskLevel"),
    riskJustification: formText(formData, "riskJustification"),
  };
}

export async function requestApprovalAction(formData: FormData): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  const input = valid(
    origin,
    approvalRequestSchema.safeParse({
      ...scope,
      budgetId: budgetId || undefined,
      editionId: formOptional(formData, "editionId"),
      ...eventFields(formData),
    }),
  );
  await run(origin, () => requestEventApprovalAs(actor, input), { guardado: "aval" });
}

/** La versión nueva de un aval que la Presidencia devolvió con comentarios (ADR-197). */
export async function resubmitApprovalAction(formData: FormData): Promise<void> {
  const { origin, actor, scope } = await financeOf(slugSchema.parse(formData.get("slug")), "");
  const approvalId = formText(formData, "approvalId");
  const input = valid(origin, approvalVersionSchema.safeParse(eventFields(formData)));
  if (!/^[a-z0-9-]{10,40}$/.test(approvalId)) {
    reject(origin);
  }
  await run(origin, () => resubmitEventApprovalAs(actor, approvalId, input, scope), {
    guardado: "version",
  });
}
