"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCommitteeCapability } from "@/app/_authz/committee";
import { attempt, firstIssue, reject, validInput } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { requestApproval } from "@/app/_lib/approval-request";
import {
  formChecked,
  formOptional,
  formRaw,
  formText,
  idSchema,
  recordIdSchema,
} from "@/app/_lib/form";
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
  type CommitteeCapability,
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

type Params = Record<string, string>;

/** El área desde la que se envió el formulario; `back` la abre con su panel. */
type Origin = { slug: string; area: CommitteeArea; back: string };

/** Quien envía el formulario, con la capacidad que pide el área; sin ella no pasa. */
async function enter(
  rawSlug: unknown,
  capability: CommitteeCapability,
  area: CommitteeArea,
  panel?: Params,
) {
  const slug = idSchema.parse(rawSlug);
  const origin: Origin = { slug, area, back: areaHref(slug, area, panel) };
  const access = await requireCommitteeCapability(slug, capability, origin.back);
  return {
    origin,
    access,
    actor: await actorContext(access.actor),
    committeeId: access.roster.committee.id,
  };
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
  await attempt(origin.back, command);
  finish(origin, done, alsoStale);
}

// Actividades, con OCCASIONS: una ocasión nueva nace en borrador con el comité fijo; la serie semanal
// crea reuniones abiertas sin puntos (ADR-035).

export async function proposeOccasionAction(formData: FormData): Promise<void> {
  const { origin, actor, committeeId } = await enter(
    formData.get("slug"),
    "OCCASIONS",
    "actividades",
    { accion: "nueva" },
  );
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
    committeeId,
  });
  const input = validInput(origin.back, parsed, firstIssue);
  await run(origin, () => createOccasionAs(actor, input));
}

const seriesSchema = z.object({
  title: z.string().trim().min(2).max(120),
  firstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.coerce.number().int().min(15).max(600),
  location: z.string().trim().max(200).default(""),
});

export async function createSeriesAction(formData: FormData): Promise<void> {
  const { origin, actor, committeeId } = await enter(
    formData.get("slug"),
    "OCCASIONS",
    "actividades",
    { accion: "serie" },
  );
  const input = validInput(
    origin.back,
    seriesSchema.safeParse({
      title: formText(formData, "title"),
      firstDate: formText(formData, "firstDate"),
      time: formText(formData, "time"),
      durationMinutes: formText(formData, "durationMinutes") || "90",
      location: formText(formData, "location"),
    }),
  );
  const firstStartsAt = `${input.firstDate}T${input.time}`;
  if (!LOCAL_INPUT.test(firstStartsAt)) reject(origin.back);
  const { created, lastStartsAt } = await attempt(origin.back, () =>
    createOccasionSeriesAs(actor, {
      committeeId,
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

async function rosterOf(rawSlug: unknown, panel: Params) {
  const { origin, access, actor, committeeId } = await enter(rawSlug, "ROSTER", "personas", panel);
  const { term, members } = access.roster;
  if (!term) reject(areaHref(origin.slug, "personas"), t("T-2140"));
  return {
    origin,
    actor,
    scope: { committeeId, termId: term.id },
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
    return formChecked(formData, `role-${code}`)
      ? [{ roleCode: code, coDirector: formChecked(formData, `co-${code}`) }]
      : [];
  });
}

export async function addMemberAction(formData: FormData): Promise<void> {
  const q = formText(formData, "q");
  const { origin, actor, scope, context, canDirect } = await rosterOf(formData.get("slug"), {
    accion: "agregar",
    ...(q ? { q } : {}),
  });
  const input = validInput(
    origin.back,
    rosterChangeSchema.safeParse({
      personId: formText(formData, "personId"),
      roles: rolesFromForm(formData, await listCommitteeRoles(), [], canDirect),
    }),
  );
  await attempt(origin.back, () => addCommitteeMemberAs(actor, scope, context, input));
  const people = await getPeopleByIds([input.personId]);
  finish(origin, { agregado: people.get(input.personId)?.fullName?.trim() ?? "" });
}

export async function setRolesAction(formData: FormData): Promise<void> {
  const personId = formText(formData, "personId");
  const { origin, actor, scope, context, members, canDirect } = await rosterOf(
    formData.get("slug"),
    { accion: "cargos", persona: personId },
  );
  const current = members.find((item) => item.personId === personId)?.roles ?? [];
  const input = validInput(
    origin.back,
    rosterChangeSchema.safeParse({
      personId,
      roles: rolesFromForm(formData, await listCommitteeRoles(), current, canDirect),
    }),
  );
  await run(origin, () => setMemberRolesAs(actor, scope, context, input));
}

export async function requestRemovalAction(formData: FormData): Promise<void> {
  const personId = formText(formData, "personId");
  const { origin, actor, scope, context } = await rosterOf(formData.get("slug"), {
    accion: "retiro",
    persona: personId,
  });
  const input = validInput(
    origin.back,
    removalRequestSchema.safeParse({ personId, reason: formText(formData, "reason") }),
  );
  await run(origin, () => requestCommitteeRemovalAs(actor, scope, context, input), {
    pedido: "1",
  });
}

const representativeIdSchema = z.string().regex(/^[a-z0-9-]*$/);

/** El titular y el suplente del término ante la Asamblea Directiva, entre los miembros activos (ADR-060). */
export async function setRepresentativesAction(formData: FormData): Promise<void> {
  const { origin, actor, committeeId } = await enter(formData.get("slug"), "ROSTER", "personas");
  const term = await getCurrentTerm();
  if (!term) reject(origin.back);
  await run(
    origin,
    async () => {
      for (const role of ["TITULAR", "SUPLENTE"] as const) {
        await setRepresentativeAs(actor, {
          committeeId,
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
  const { actor, committeeId } = await enter(slug, "BOARD", "comunicacion");
  const parsed = creativeRequestSchema.safeParse(raw);
  if (!parsed.success) return { error: t("T-260") };
  return requestApproval(`/admin/comites/${slug}`, () =>
    requestCreativeAs(actor, committeeId, parsed.data),
  );
}

export async function publishCreativeAction(formData: FormData): Promise<void> {
  const { origin, actor, committeeId } = await enter(formData.get("slug"), "BOARD", "comunicacion");
  const id = validInput(origin.back, z.cuid2().safeParse(formData.get("pieceId")));
  await run(origin, () => publishCreativeAs(actor, committeeId, id), { guardado: "difusion" }, [
    `/app/comites/${origin.slug}`,
    "/admin/avales",
  ]);
}

export async function createCommitteeAnnouncementAction(formData: FormData): Promise<void> {
  const { origin, actor, committeeId } = await enter(
    formData.get("slug"),
    "BOARD",
    "comunicacion",
    { accion: "anuncio" },
  );
  const input = validInput(
    origin.back,
    committeeAnnouncementSchema.safeParse({
      title: formText(formData, "title"),
      body: formRaw(formData, "body"),
      push: formChecked(formData, "push"),
    }),
  );
  await run(origin, () => createCommitteeAnnouncementAs(actor, committeeId, input));
}

export async function updateProfileAction(formData: FormData): Promise<void> {
  const { origin, actor, committeeId } = await enter(
    formData.get("slug"),
    "PROFILE",
    "comunicacion",
  );
  const input = validInput(
    origin.back,
    committeeProfileSchema.safeParse({
      presentation: formRaw(formData, "presentation"),
      contactUrl: formText(formData, "contactUrl"),
    }),
  );
  await run(origin, () => updateCommitteeProfileAs(actor, committeeId, input));
}

// Finanzas, con FINANCE: la presolicitud del mes, las compras y los traslados sobre un presupuesto del
// comité, y los avales (ADR-059).

/** Quién pide y para qué comité; un presupuesto que no es de ese comité no pasa. */
async function financeOf(rawSlug: unknown, budgetId = "") {
  const { origin, actor, committeeId } = await enter(rawSlug, "FINANCE", "finanzas");
  if (budgetId && (await getBudget(budgetId))?.committeeId !== committeeId) {
    reject(origin.back, t("T-032"));
  }
  return { origin, budgetId, actor, scope: { committeeId } };
}

function financeForm(formData: FormData) {
  return financeOf(formData.get("slug"), formText(formData, "budgetId"));
}

export async function submitPrerequestAction(formData: FormData): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  const input = validInput(
    origin.back,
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
  const input = validInput(
    origin.back,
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
  const { actor, scope } = await financeOf(slug);
  const parsed = contractRequestSchema.safeParse(raw);
  if (!parsed.success) return { error: t("T-260") };
  return requestApproval(`/admin/comites/${slug}`, () =>
    requestContractAs(actor, parsed.data, scope),
  );
}

export async function recordPurchasePaymentAction(formData: FormData): Promise<void> {
  const { origin, budgetId, actor, scope } = await financeForm(formData);
  const input = validInput(
    origin.back,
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
  const input = validInput(
    origin.back,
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
  const input = validInput(
    origin.back,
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
  const input = validInput(
    origin.back,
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
  const { origin, actor, scope } = await financeOf(formData.get("slug"));
  const input = validInput(origin.back, approvalVersionSchema.safeParse(eventFields(formData)));
  const approvalId = validInput(
    origin.back,
    recordIdSchema.safeParse(formText(formData, "approvalId")),
  );
  await run(origin, () => resubmitEventApprovalAs(actor, approvalId, input, scope), {
    guardado: "version",
  });
}
