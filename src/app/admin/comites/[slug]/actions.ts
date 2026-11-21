"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCommitteeCapability } from "@/app/_authz/committee";
import { actorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  creativeRequestSchema,
  publishCreativeAs,
  requestCreativeAs,
  verifyHistoricalFeedAs,
} from "@/modules/comms";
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
import { DomainError } from "@/shared/lib/errors";

// Acciones de ocasiones de la vista del comité (ADR-035 regla 15, ADR-058): quien tiene la capacidad
// OCCASIONS (ADMIN, líder técnico o la dirección por su cargo); una ocasión nueva nace en borrador con
// el comité fijo; la serie semanal crea reuniones abiertas sin puntos.

const slugSchema = z.string().regex(/^[a-z0-9-]+$/);

async function leaderOf(slug: string, returnTo: string) {
  const access = await requireCommitteeCapability(slug, "OCCASIONS", returnTo);
  return { actor: access.actor, committee: access.roster.committee };
}

function back(slug: string, extra: Record<string, string> = {}): string {
  return withQuery(`/admin/comites/${slug}`, extra);
}

const actividades = { area: "actividades" };

export async function proposeOccasionAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const { actor, committee } = await leaderOf(
    slug,
    back(slug, { ...actividades, accion: "nueva" }),
  );
  const parsed = occasionInputSchema.safeParse({
    title: formText(formData, "title"),
    kind: "ACTIVITY",
    category: formText(formData, "category") || "OTHER",
    description: formText(formData, "description"),
    location: formText(formData, "location"),
    startsAt: formText(formData, "startsAt"),
    endsAt: formText(formData, "endsAt") || undefined,
    points: formText(formData, "points") || "0",
    approval: formText(formData, "approval") || "AUTO",
    committeeId: committee.id,
  });
  if (!parsed.success) {
    redirect(
      back(slug, {
        ...actividades,
        accion: "nueva",
        error: parsed.error.issues[0]?.message ?? t("T-260"),
      }),
    );
  }
  try {
    await createOccasionAs(await actorContext(actor), parsed.data);
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { ...actividades, accion: "nueva", error: error.message }));
    }
    throw error;
  }
  revalidatePath(back(slug));
  redirect(back(slug, { ...actividades, guardado: "1" }));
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
  const { actor, committee } = await leaderOf(
    slug,
    back(slug, { ...actividades, accion: "serie" }),
  );
  const parsed = seriesSchema.safeParse({
    title: formText(formData, "title"),
    firstDate: formText(formData, "firstDate"),
    time: formText(formData, "time"),
    durationMinutes: formText(formData, "durationMinutes") || "90",
    location: formText(formData, "location"),
  });
  const local = parsed.success ? `${parsed.data.firstDate}T${parsed.data.time}` : "";
  if (!parsed.success || !LOCAL_INPUT.test(local)) {
    redirect(back(slug, { ...actividades, accion: "serie", error: t("T-260") }));
  }
  try {
    const result = await createOccasionSeriesAs(await actorContext(actor), {
      committeeId: committee.id,
      title: parsed.data.title,
      firstStartsAt: bogotaInputToUtc(local),
      durationMinutes: parsed.data.durationMinutes,
      location: parsed.data.location,
    });
    revalidatePath(back(slug));
    redirect(
      back(slug, {
        ...actividades,
        serie: String(result.created),
        hasta: result.lastStartsAt ? result.lastStartsAt.toISOString() : "",
      }),
    );
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { ...actividades, accion: "serie", error: error.message }));
    }
    throw error;
  }
}

// Área Personas (ADR-058, decisión 4): agregar, cargos y pedido de retiro, con la capacidad ROSTER; las
// guardas finas viven en `people`. Las casillas se llaman `role-CODIGO` y `co-CODIGO`; un cargo de
// dirección que el actor no puede tocar (sin DIRECTION) se conserva como está.

const personas = { area: "personas" };

function rolesFromForm(
  formData: FormData,
  catalog: CommitteeRoleRow[],
  keep: RoleView[],
  canDirect: boolean,
): Array<{ roleCode: string; coDirector: boolean }> {
  const roles: Array<{ roleCode: string; coDirector: boolean }> = [];
  for (const role of catalog) {
    if (role.code === "MIEMBRO") {
      continue;
    }
    if (role.isLeadership && !canDirect) {
      const current = keep.find((item) => item.roleCode === role.code);
      if (current) {
        roles.push({ roleCode: role.code, coDirector: current.coDirector });
      }
      continue;
    }
    if (formData.get(`role-${role.code}`) === "on") {
      roles.push({ roleCode: role.code, coDirector: formData.get(`co-${role.code}`) === "on" });
    }
  }
  return roles;
}

export async function addMemberAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const q = formText(formData, "q");
  const panel = { ...personas, accion: "agregar", ...(q ? { q } : {}) };
  const access = await requireCommitteeCapability(slug, "ROSTER", back(slug, panel));
  const term = access.roster.term;
  if (!term) {
    redirect(back(slug, { ...personas, error: t("T-2140") }));
  }
  const catalog = await listCommitteeRoles();
  const parsed = rosterChangeSchema.safeParse({
    personId: formText(formData, "personId"),
    roles: rolesFromForm(formData, catalog, [], access.capabilities.has("DIRECTION")),
  });
  if (!parsed.success) {
    redirect(back(slug, { ...panel, error: t("T-260") }));
  }
  try {
    await addCommitteeMemberAs(
      await actorContext(access.actor),
      { committeeId: access.roster.committee.id, termId: term.id },
      access.context,
      parsed.data,
    );
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { ...panel, error: error.message }));
    }
    throw error;
  }
  const people = await getPeopleByIds([parsed.data.personId]);
  revalidatePath(back(slug));
  redirect(
    back(slug, {
      ...personas,
      agregado: people.get(parsed.data.personId)?.fullName?.trim() ?? "",
    }),
  );
}

export async function setRolesAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const personId = formText(formData, "personId");
  const panel = { ...personas, accion: "cargos", persona: personId };
  const access = await requireCommitteeCapability(slug, "ROSTER", back(slug, panel));
  const term = access.roster.term;
  if (!term) {
    redirect(back(slug, { ...personas, error: t("T-2140") }));
  }
  const member = access.roster.members.find((item) => item.personId === personId);
  const catalog = await listCommitteeRoles();
  const parsed = rosterChangeSchema.safeParse({
    personId,
    roles: rolesFromForm(
      formData,
      catalog,
      member?.roles ?? [],
      access.capabilities.has("DIRECTION"),
    ),
  });
  if (!parsed.success) {
    redirect(back(slug, { ...panel, error: t("T-260") }));
  }
  try {
    await setMemberRolesAs(
      await actorContext(access.actor),
      { committeeId: access.roster.committee.id, termId: term.id },
      access.context,
      parsed.data,
    );
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { ...panel, error: error.message }));
    }
    throw error;
  }
  revalidatePath(back(slug));
  redirect(back(slug, { ...personas, guardado: "1" }));
}

export async function requestRemovalAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const personId = formText(formData, "personId");
  const panel = { ...personas, accion: "retiro", persona: personId };
  const access = await requireCommitteeCapability(slug, "ROSTER", back(slug, panel));
  const term = access.roster.term;
  if (!term) {
    redirect(back(slug, { ...personas, error: t("T-2140") }));
  }
  const parsed = removalRequestSchema.safeParse({ personId, reason: formText(formData, "reason") });
  if (!parsed.success) {
    redirect(back(slug, { ...panel, error: t("T-260") }));
  }
  try {
    await requestCommitteeRemovalAs(
      await actorContext(access.actor),
      { committeeId: access.roster.committee.id, termId: term.id },
      access.context,
      parsed.data,
    );
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { ...panel, error: error.message }));
    }
    throw error;
  }
  revalidatePath(back(slug));
  redirect(back(slug, { ...personas, pedido: "1" }));
}

// Área Comunicación (ADR-058, decisión 5): cartelera interna con BOARD y ficha con PROFILE.

const comunicacion = { area: "comunicacion" };

export async function submitCreativeAction(
  slug: string,
  raw: unknown,
): Promise<{ error?: string }> {
  const validSlug = slugSchema.parse(slug);
  const access = await requireCommitteeCapability(
    validSlug,
    "BOARD",
    back(validSlug, comunicacion),
  );
  const parsed = creativeRequestSchema.safeParse(raw);
  if (!parsed.success) return { error: t("T-260") };
  try {
    await requestCreativeAs(
      await actorContext(access.actor),
      access.roster.committee.id,
      parsed.data,
    );
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(back(validSlug));
  revalidatePath("/admin/avales");
  revalidatePath("/admin/mesa");
  return {};
}

export async function publishCreativeAction(data: FormData) {
  const slug = slugSchema.parse(data.get("slug"));
  const access = await requireCommitteeCapability(slug, "BOARD", back(slug, comunicacion));
  const id = z.cuid2().safeParse(data.get("pieceId"));
  if (!id.success) redirect(back(slug, { ...comunicacion, error: t("T-260") }));
  try {
    await publishCreativeAs(await actorContext(access.actor), access.roster.committee.id, id.data);
  } catch (error) {
    if (error instanceof DomainError)
      redirect(back(slug, { ...comunicacion, error: error.message }));
    throw error;
  }
  revalidatePath(back(slug));
  revalidatePath(`/app/comites/${slug}`);
  revalidatePath("/admin/avales");
  redirect(back(slug, { ...comunicacion, guardado: "difusion" }));
}

export async function createCommitteeAnnouncementAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const panel = { ...comunicacion, accion: "anuncio" };
  const access = await requireCommitteeCapability(slug, "BOARD", back(slug, panel));
  const parsed = committeeAnnouncementSchema.safeParse({
    title: formText(formData, "title"),
    body: typeof formData.get("body") === "string" ? formData.get("body") : "",
    push: formData.get("push") === "on",
  });
  if (!parsed.success) {
    redirect(back(slug, { ...panel, error: t("T-260") }));
  }
  try {
    await createCommitteeAnnouncementAs(
      await actorContext(access.actor),
      access.roster.committee.id,
      parsed.data,
    );
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { ...panel, error: error.message }));
    }
    throw error;
  }
  revalidatePath(back(slug));
  redirect(back(slug, { ...comunicacion, guardado: "1" }));
}

export async function updateProfileAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const access = await requireCommitteeCapability(slug, "PROFILE", back(slug, comunicacion));
  const parsed = committeeProfileSchema.safeParse({
    presentation:
      typeof formData.get("presentation") === "string" ? formData.get("presentation") : "",
    contactUrl: formText(formData, "contactUrl"),
  });
  if (!parsed.success) {
    redirect(back(slug, { ...comunicacion, error: t("T-260") }));
  }
  try {
    await updateCommitteeProfileAs(
      await actorContext(access.actor),
      access.roster.committee.id,
      parsed.data,
    );
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { ...comunicacion, error: error.message }));
    }
    throw error;
  }
  revalidatePath(back(slug));
  redirect(back(slug, { ...comunicacion, guardado: "1" }));
}

// Representantes ante la Asamblea Directiva (ADR-060 regla 7): quien tiene ROSTER nombra al titular y
// al suplente del término entre los miembros activos del comité.
const representativeIdSchema = z.string().regex(/^[a-z0-9-]*$/);

export async function setRepresentativesAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const returnTo = back(slug, { area: "personas" });
  const access = await requireCommitteeCapability(slug, "ROSTER", returnTo);
  const term = await getCurrentTerm();
  if (!term) {
    redirect(back(slug, { area: "personas", error: t("T-260") }));
  }
  const actor = await actorContext(access.actor);
  try {
    for (const role of ["TITULAR", "SUPLENTE"] as const) {
      await setRepresentativeAs(actor, {
        committeeId: access.roster.committee.id,
        termId: term.id,
        role,
        personId: representativeIdSchema.parse(formText(formData, role.toLowerCase())) || null,
      });
    }
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { area: "personas", error: error.message }));
    }
    throw error;
  }
  revalidatePath(returnTo);
  revalidatePath("/admin/asambleas");
  redirect(back(slug, { area: "personas", guardado: "1" }));
}

// Área Finanzas (ADR-059 regla 2; ADR-060 regla 12): quien tiene FINANCE registra la presolicitud del
// mes, gastos y traslados sobre un presupuesto de su comité, y pide el aval de un evento.
const finanzas = { area: "finanzas" };

async function financeOf(slug: string, budgetId: string) {
  const access = await requireCommitteeCapability(slug, "FINANCE", back(slug, finanzas));
  const budget = budgetId ? await getBudget(budgetId) : null;
  if (budgetId && (!budget || budget.committeeId !== access.roster.committee.id)) {
    redirect(back(slug, { ...finanzas, error: t("T-032") }));
  }
  return {
    actor: await actorContext(access.actor),
    committee: access.roster.committee,
  };
}

async function runFinance(
  slug: string,
  guardado: string,
  work: () => Promise<unknown>,
): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (error instanceof DomainError) {
      redirect(back(slug, { ...finanzas, error: error.message }));
    }
    throw error;
  }
  revalidatePath(back(slug));
  redirect(back(slug, { ...finanzas, guardado }));
}

export async function submitPrerequestAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const budgetId = formText(formData, "budgetId");
  const { actor, committee } = await financeOf(slug, budgetId);
  const parsed = prerequestInputSchema.safeParse({
    budgetId,
    month: formText(formData, "month"),
    notes: formText(formData, "notes"),
  });
  if (!parsed.success) {
    redirect(back(slug, { ...finanzas, error: t("T-260") }));
  }
  await runFinance(slug, "presolicitud", () =>
    submitPrerequestAs(actor, parsed.data, { committeeId: committee.id }),
  );
}

export async function requestPurchaseAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const budgetId = formText(formData, "budgetId");
  const { actor, committee } = await financeOf(slug, budgetId);
  const parsed = purchaseRequestSchema.safeParse({
    requestId: formText(formData, "requestId"),
    budgetId,
    lineId: formText(formData, "lineId"),
    plannedOn: formText(formData, "plannedOn"),
    amount: formText(formData, "amount"),
    description: formText(formData, "description"),
    supplier: formText(formData, "supplier"),
    approvalId: formText(formData, "approvalId") || undefined,
  });
  if (!parsed.success) {
    redirect(back(slug, { ...finanzas, error: t("T-260") }));
  }
  await runFinance(slug, "compra", () =>
    requestPurchaseAs(actor, parsed.data, { committeeId: committee.id }),
  );
}

export async function submitContractAction(
  slug: string,
  raw: unknown,
): Promise<{ error?: string }> {
  const validSlug = slugSchema.parse(slug);
  const { actor, committee } = await financeOf(validSlug, "");
  const input = contractRequestSchema.safeParse(raw);
  if (!input.success) return { error: t("T-260") };
  try {
    await requestContractAs(actor, input.data, { committeeId: committee.id });
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(back(validSlug));
  revalidatePath("/admin/avales");
  revalidatePath("/admin/mesa");
  return {};
}

export async function recordPurchasePaymentAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const budgetId = formText(formData, "budgetId");
  const { actor, committee } = await financeOf(slug, budgetId);
  const parsed = purchasePaymentSchema.safeParse({
    budgetId,
    purchaseId: formText(formData, "purchaseId"),
    paidOn: formText(formData, "paidOn"),
  });
  if (!parsed.success) redirect(back(slug, { ...finanzas, error: t("T-260") }));
  await runFinance(slug, "pago", () =>
    recordPurchasePaymentAs(actor, parsed.data, { committeeId: committee.id }),
  );
}

/** El comité retira la compra pendiente o desiste de la aprobada sin pago, con motivo (ADR-207). */
async function cancelPurchase(formData: FormData, kind: "retirada" | "desistida"): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const budgetId = formText(formData, "budgetId");
  const { actor, committee } = await financeOf(slug, budgetId);
  const parsed = purchaseCancellationSchema.safeParse({
    budgetId,
    purchaseId: formText(formData, "purchaseId"),
    note: formText(formData, "note"),
  });
  if (!parsed.success) redirect(back(slug, { ...finanzas, error: t("T-260") }));
  const command = kind === "retirada" ? withdrawPurchaseAs : desistPurchaseAs;
  await runFinance(slug, kind, () => command(actor, parsed.data, { committeeId: committee.id }));
}

export async function withdrawPurchaseAction(formData: FormData): Promise<void> {
  await cancelPurchase(formData, "retirada");
}

export async function desistPurchaseAction(formData: FormData): Promise<void> {
  await cancelPurchase(formData, "desistida");
}

export async function requestBudgetApprovalAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const id = formText(formData, "budgetId");
  const { actor, committee } = await financeOf(slug, id);
  await runFinance(slug, "aval-presupuesto", () =>
    requestBudgetApprovalAs(actor, id, { committeeId: committee.id }),
  );
}

export async function requestTransferAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const budgetId = formText(formData, "budgetId");
  const { actor, committee } = await financeOf(slug, budgetId);
  const parsed = transferInputSchema.safeParse({
    budgetId,
    fromLineId: formText(formData, "fromLineId"),
    toLineId: formText(formData, "toLineId"),
    amount: formText(formData, "amount"),
    reason: formText(formData, "reason"),
    approvalId: formText(formData, "approvalId") || undefined,
  });
  if (!parsed.success) {
    redirect(back(slug, { ...finanzas, error: t("T-260") }));
  }
  await runFinance(slug, "traslado", () =>
    requestTransferAs(actor, parsed.data, { committeeId: committee.id }),
  );
}

export async function requestApprovalAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const budgetId = formText(formData, "budgetId");
  const { actor, committee } = await financeOf(slug, budgetId);
  const parsed = approvalRequestSchema.safeParse({
    committeeId: committee.id,
    budgetId: budgetId || undefined,
    editionId: formText(formData, "editionId") || undefined,
    title: formText(formData, "title"),
    description: formText(formData, "description"),
    eventOn: formText(formData, "eventOn"),
    riskLevel: formText(formData, "riskLevel"),
    riskJustification: formText(formData, "riskJustification"),
  });
  if (!parsed.success) {
    redirect(back(slug, { ...finanzas, error: t("T-260") }));
  }
  await runFinance(slug, "aval", () => requestEventApprovalAs(actor, parsed.data));
}

/** La versión nueva de un aval que la Presidencia devolvió con comentarios (ADR-197 regla 1). */
export async function resubmitApprovalAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const { actor, committee } = await financeOf(slug, "");
  const approvalId = formText(formData, "approvalId");
  const parsed = approvalVersionSchema.safeParse({
    title: formText(formData, "title"),
    description: formText(formData, "description"),
    eventOn: formText(formData, "eventOn"),
    riskLevel: formText(formData, "riskLevel"),
    riskJustification: formText(formData, "riskJustification"),
  });
  if (!parsed.success || !/^[a-z0-9-]{10,40}$/.test(approvalId)) {
    redirect(back(slug, { ...finanzas, error: t("T-260") }));
  }
  await runFinance(slug, "version", () =>
    resubmitEventApprovalAs(actor, approvalId, parsed.data, { committeeId: committee.id }),
  );
}

export async function verifyHistoricalFeedAction(data: FormData) {
  const slug = slugSchema.parse(data.get("slug"));
  const access = await requireCommitteeCapability(slug, "BOARD", back(slug, comunicacion));
  try {
    await verifyHistoricalFeedAs(
      await actorContext(access.actor),
      access.roster.committee.id,
      formText(data, "pieceId"),
      formText(data, "director"),
    );
  } catch (error) {
    if (error instanceof DomainError)
      redirect(back(slug, { ...comunicacion, error: error.message }));
    throw error;
  }
  revalidatePath(back(slug));
  revalidatePath("/app/mercadeo");
  redirect(back(slug, comunicacion));
}
