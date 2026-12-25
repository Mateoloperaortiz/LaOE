"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCommitteeCapability } from "@/app/_authz/committee";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  decideExcuseForCommitteeAs,
  grantRecognitionAs,
  recognitionInputSchema,
} from "@/modules/crm";
import { listInternalRoster, recordSanctionAs, sanctionInputSchema } from "@/modules/people";
import {
  applyTemplateAs,
  copyFromPreviousTermAs,
  createRuleAs,
  deleteRuleAs,
  leaderScoreInputSchema,
  ruleInputSchema,
  scoreCriterionAs,
  type TableRef,
  updateRuleAs,
} from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { ruleInputFromForm } from "../../../permanencia/_ui/reglas";

// Tabla de permanencia del comité (ADR-026, ADR-036, ADR-058): quien tiene la capacidad PERMANENCE
// (ADMIN, líder técnico o la dirección por su cargo), sobre el término actual; solo ADMIN pasa por
// encima del bloqueo de GH. Cada comando recibe la tabla del comité y el dominio rechaza un
// criterio de otra (ADR-072).

const slugSchema = z.string().regex(/^[a-z0-9-]+$/);
const idSchema = z.string().regex(/^[a-z0-9-]+$/);

function back(slug: string, extra: Record<string, string> = {}): string {
  return withQuery(`/admin/comites/${slug}/permanencia`, extra);
}

async function tableEditor(slug: string, returnTo: string) {
  const access = await requireCommitteeCapability(slug, "PERMANENCE", returnTo);
  const term = await getCurrentTerm();
  if (!term) {
    redirect("/admin");
  }
  const ref: TableRef = {
    termId: term.id,
    scope: "COMMITTEE",
    committeeId: access.roster.committee.id,
  };
  return {
    actor: await actorContext(access.actor),
    editor: { bypassLock: access.isAdmin },
    ref,
  };
}

function rejected(returnTo: string, message: string): never {
  const separator = returnTo.includes("?") ? "&" : "?";
  redirect(`${returnTo}${separator}error=${encodeURIComponent(message)}`);
}

function saved(slug: string, extra: Record<string, string> = {}): never {
  revalidatePath(back(slug));
  redirect(back(slug, { guardado: "1", ...extra }));
}

/** Un cambio de la tabla que no sale de un panel; lo que devuelve va a la URL de vuelta. */
async function changeTable(
  formData: FormData,
  change: (table: Awaited<ReturnType<typeof tableEditor>>) => Promise<Record<string, string>>,
): Promise<never> {
  const slug = slugSchema.parse(formData.get("slug"));
  const table = await tableEditor(slug, back(slug));
  let extra: Record<string, string>;
  try {
    extra = await change(table);
  } catch (error) {
    rejected(back(slug), rejectionMessage(error));
  }
  saved(slug, extra);
}

export async function saveCommitteeRuleAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const id = formText(formData, "id");
  const panel = id ? { accion: "editar", regla: id } : { accion: "nueva" };
  const returnTo = back(slug, panel);
  const { actor, editor, ref } = await tableEditor(slug, returnTo);
  const parsed = ruleInputSchema.safeParse(ruleInputFromForm(formData, true));
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    rejected(returnTo, t("T-730", { detalle: detail }));
  }
  try {
    if (id) {
      await updateRuleAs(actor, ref, idSchema.parse(id), parsed.data, editor);
    } else {
      await createRuleAs(actor, ref, parsed.data, editor);
    }
  } catch (error) {
    rejected(returnTo, rejectionMessage(error));
  }
  saved(slug);
}

export async function deleteCommitteeRuleAction(formData: FormData): Promise<void> {
  await changeTable(formData, async ({ actor, editor, ref }) => {
    await deleteRuleAs(actor, ref, idSchema.parse(formText(formData, "id")), editor);
    return {};
  });
}

export async function copyCommitteeRulesAction(formData: FormData): Promise<void> {
  await changeTable(formData, async ({ actor, editor, ref }) => {
    await copyFromPreviousTermAs(actor, ref, editor);
    return {};
  });
}

export async function applyCommitteeTemplateAction(formData: FormData): Promise<void> {
  await changeTable(formData, async ({ actor, editor, ref }) => ({
    referencia: String(await applyTemplateAs(actor, ref, editor)),
  }));
}

// ── Puntajes del líder y destacado del mes (F4-T5) ───────────────────────────────────────────

export async function scoreAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const personId = idSchema.parse(formData.get("personId"));
  const ruleId = idSchema.parse(formData.get("ruleId"));
  const returnTo = back(slug, { accion: "puntaje", persona: personId, regla: ruleId });
  const { actor, ref } = await tableEditor(slug, returnTo);
  const roster = await listInternalRoster(slug);
  const member = roster?.members.find((item) => item.personId === personId);
  const parsed = leaderScoreInputSchema.safeParse({
    ruleId,
    personId,
    value: Number(formText(formData, "value")),
    note: formText(formData, "note"),
  });
  if (!parsed.success) {
    rejected(returnTo, t("T-260"));
  }
  try {
    await scoreCriterionAs(actor, ref, parsed.data, {
      personName: member?.fullName ?? personId,
      committeeName: roster?.committee.name ?? slug,
    });
  } catch (error) {
    rejected(returnTo, rejectionMessage(error));
  }
  saved(slug);
}

export async function recognizeAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const returnTo = back(slug, { accion: "destacado" });
  const { actor, ref } = await tableEditor(slug, returnTo);
  const roster = await listInternalRoster(slug);
  const parsed = recognitionInputSchema.safeParse({
    personId: formText(formData, "personId"),
    kind: "MEMBER_OF_MONTH",
    committeeId: ref.committeeId ?? undefined,
    termId: ref.termId,
    month: formText(formData, "month"),
  });
  if (!parsed.success || !roster?.members.some((item) => item.personId === parsed.data.personId)) {
    rejected(returnTo, t("T-260"));
  }
  let published = false;
  try {
    published = (await grantRecognitionAs(actor, parsed.data)).published;
  } catch (error) {
    rejected(returnTo, rejectionMessage(error));
  }
  saved(slug, {
    destacado: published ? "publicado" : "registrado",
    persona: parsed.data.personId,
    mes: String(parsed.data.month ?? ""),
  });
}

// Excusas sobre las ocasiones del comité (ADR-060): quien tiene PERMANENCE en el comité las acepta
// o rechaza; el dominio vuelve a comprobar que la ocasión sea de este comité.
export async function decideExcuseAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const requestId = idSchema.parse(formData.get("requestId"));
  const decision = formText(formData, "decision") === "APPROVED" ? "APPROVED" : "REJECTED";
  const returnTo = back(slug);
  const access = await requireCommitteeCapability(slug, "PERMANENCE", returnTo);
  try {
    await decideExcuseForCommitteeAs(
      await actorContext(access.actor),
      requestId,
      access.roster.committee.id,
      { decision, reason: formText(formData, "reason") || undefined },
    );
  } catch (error) {
    redirect(back(slug, { error: rejectionMessage(error) }));
  }
  revalidatePath(returnTo);
  revalidatePath("/admin/solicitudes");
  redirect(back(slug, { guardado: "1", excusa: decision }));
}

// Faltas del comité (Regl. art. 70 par. 2; ADR-060; ADR-196): quien tiene PERMANENCE anota una
// falta a un miembro de su comité, que queda por avalar hasta que la VP de Gestión Humana la avale;
// la suspensión explícita, la inhabilidad y la anulación quedan para ella. La action exige la
// capacidad y declara el alcance; a quién y con qué tipo lo decide el comando (ADR-112).
export async function recordCommitteeSanctionAction(formData: FormData): Promise<void> {
  const slug = slugSchema.parse(formData.get("slug"));
  const personId = idSchema.parse(formData.get("personId"));
  const returnTo = back(slug);
  const access = await requireCommitteeCapability(slug, "PERMANENCE", returnTo);
  const term = await getCurrentTerm();
  if (!term) {
    redirect(back(slug, { error: t("T-032") }));
  }
  const scope = {
    by: "COMMITTEE",
    committeeId: access.roster.committee.id,
    termId: term.id,
  } as const;
  const parsed = sanctionInputSchema.safeParse({
    termId: scope.termId,
    kind: formText(formData, "kind"),
    cause: formText(formData, "cause"),
    reference: formText(formData, "reference") || null,
    occurredOn: formText(formData, "occurredOn"),
    suspendedUntil: null,
    committeeId: scope.committeeId,
  });
  if (!parsed.success) {
    redirect(back(slug, { error: t("T-260") }));
  }
  try {
    await recordSanctionAs(await actorContext(access.actor), personId, parsed.data, scope);
  } catch (error) {
    redirect(back(slug, { error: rejectionMessage(error) }));
  }
  saved(slug, { sancion: "1" });
}
