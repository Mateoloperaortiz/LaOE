"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import {
  actorContext,
  type CommandActor,
  requireAdminContext,
  sessionActorContext,
} from "@/app/_lib/actor";
import { formOptional, formText } from "@/app/_lib/form";
import {
  addNoteAs,
  completePersonTaskAs,
  createTaskAs,
  editNoteAs,
  grantRecognitionAs,
  recognitionInputSchema,
  taskInputSchema,
} from "@/modules/crm";
import {
  ForbiddenError,
  grantPermissionAs,
  hasRecentStepUp,
  requireAdminActor,
  rotateCarnetTokenAs,
} from "@/modules/identity";
import {
  addAppointmentAs,
  admitInputSchema,
  admitPersonAs,
  anonymizePersonAs,
  appointmentInputSchema,
  type CommitteeMembershipInput,
  changeMembershipStatusAs,
  changeStatusSchema,
  committeeMembershipInputSchema,
  endMembershipAs,
  endMembershipSchema,
  getPersonRecord,
  listCommitteeRoles,
  personInputSchema,
  probationInputSchema,
  reactivateMembershipAs,
  reactivateSchema,
  recordConsentAs,
  removeAppointmentAs,
  revokeConsentAs,
  setCommitteeMembershipsAs,
  setPersonTagsAs,
  setProbationAs,
  updatePersonAs,
} from "@/modules/people";
import { grantManualCreditAs, manualCreditInputSchema } from "@/modules/permanence";
import { getTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { Tab } from "./_ui/etiquetas";
import { MAX_COMMITTEES, personHref } from "./_ui/person";

// Acciones de la Persona 360 (ADR-034): viven en src/app porque componen identity con people y crm.
// Cada una exige ADMIN, parsea con Zod y vuelve a la ficha con `guardado=1` o con el error del dominio.

const idSchema = z.string().regex(/^[a-z0-9-]+$/);

/** El panel de la ficha desde el que se envió el formulario; sin `accion`, la pestaña sola. */
type Panel = { id: string; tab: Tab; accion: string };

function checked(formData: FormData, name: string): boolean {
  const value = formData.get(name);
  return value === "on" || value === "true";
}

/** El motivo con el que la junta registra una excepción a las inhabilidades, si lo hay. */
function override(formData: FormData): { reason: string } | undefined {
  const reason = formOptional(formData, "overrideReason");
  return reason ? { reason } : undefined;
}

function fail({ id, tab, accion }: Panel, message: string): never {
  redirect(personHref(id, tab, { accion, error: message }));
}

/** La entrada leída por su esquema; si no pasa, vuelve al panel. */
function valid<Input>(
  panel: Panel,
  parsed: z.ZodSafeParseResult<Input>,
  message = t("T-260"),
): Input {
  if (!parsed.success) {
    fail(panel, message);
  }
  return parsed.data;
}

/** El panel que envió el formulario y el ADMIN que lo envía. */
async function personForm(
  formData: FormData,
  tab: Tab,
  accion = "",
): Promise<{ panel: Panel; admin: CommandActor }> {
  const id = idSchema.parse(formData.get("personId"));
  return { panel: { id, tab, accion }, admin: await requireAdminContext(personHref(id, tab)) };
}

/** Corre el comando y vuelve a la pestaña; un DomainError vuelve al panel con su mensaje. */
async function run(panel: Panel, command: () => Promise<unknown>): Promise<never> {
  try {
    await command();
  } catch (error) {
    fail(panel, rejectionMessage(error));
  }
  revalidatePath(`/admin/personas/${panel.id}`);
  redirect(personHref(panel.id, panel.tab, { guardado: "1" }));
}

function stepUpHref(returnTo: string): string {
  return `/ingresar/paso?next=${encodeURIComponent(returnTo)}`;
}

export async function updatePersonAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "datos", "editar");
  const input = valid(
    panel,
    personInputSchema.safeParse({
      firstName: formText(formData, "firstName"),
      lastName: formText(formData, "lastName"),
      email: formText(formData, "email"),
      kind: formText(formData, "kind") || "STUDENT",
      preferredName: formOptional(formData, "preferredName"),
      phone: formOptional(formData, "phone"),
      personalEmail: formOptional(formData, "personalEmail"),
      program: formOptional(formData, "program"),
      ...(formData.has("documentType") ? { documentType: formText(formData, "documentType") } : {}),
      ...(formData.has("documentNumber")
        ? { documentNumber: formText(formData, "documentNumber") }
        : {}),
      ...(formData.has("epikId") ? { epikId: formText(formData, "epikId") } : {}),
      ...(formData.has("birthDate") ? { birthDate: formText(formData, "birthDate") } : {}),
    }),
  );
  await run(panel, () => updatePersonAs(admin, panel.id, input));
}

export async function admitAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "alta");
  const input = valid(
    panel,
    admitInputSchema.safeParse({
      termId: formText(formData, "termId"),
      committeeIds: formData
        .getAll("committeeIds")
        .filter((item): item is string => typeof item === "string" && item !== ""),
    }),
    t("T-451", { min: 1, max: MAX_COMMITTEES }),
  );
  await run(panel, () => admitPersonAs(admin, panel.id, input));
}

export async function changeStatusAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "estado");
  const input = valid(
    panel,
    changeStatusSchema.safeParse({
      to: formText(formData, "to"),
      reason: formText(formData, "reason"),
      leaveUntil: formOptional(formData, "leaveUntil"),
    }),
  );
  await run(panel, () => changeMembershipStatusAs(admin, panel.id, input));
}

export async function endMembershipAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "baja");
  const input = valid(
    panel,
    endMembershipSchema.safeParse({
      endReason: formText(formData, "endReason"),
      note: formOptional(formData, "note"),
      memorialConsent: checked(formData, "memorialConsent"),
      contactConsent: checked(formData, "contactConsent"),
      personalEmail: formOptional(formData, "personalEmail"),
    }),
  );
  await run(panel, () => endMembershipAs(admin, panel.id, input));
}

export async function reactivateAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "reactivar");
  const input = valid(
    panel,
    reactivateSchema.safeParse({
      email: formOptional(formData, "email"),
      reason: formOptional(formData, "reason"),
    }),
  );
  await run(panel, () => reactivateMembershipAs(admin, panel.id, input));
}

/** Anonimizar exige un código nuevo (step-up): borra nombre y contacto y no se deshace. */
export async function anonymizeAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const returnTo = personHref(id, "datos", { accion: "anonimizar" });
  const actor = await requireAdminActor(returnTo);
  if (!hasRecentStepUp(actor)) {
    redirect(stepUpHref(returnTo));
  }
  await run({ id, tab: "datos", accion: "anonimizar" }, async () =>
    anonymizePersonAs(await actorContext(actor), id),
  );
}

export async function setCommitteesAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "comites");
  const termId = formText(formData, "termId");
  const catalog = await listCommitteeRoles();
  const rows: CommitteeMembershipInput[] = [];
  for (let index = 1; index <= MAX_COMMITTEES; index += 1) {
    const committeeId = formText(formData, `committeeId${index}`);
    if (!committeeId) {
      continue;
    }
    // Varios cargos por comité (ADR-058): casillas `role{n}-CODIGO` y `co{n}-CODIGO`.
    const row = valid(
      panel,
      committeeMembershipInputSchema.safeParse({
        committeeId,
        roles: catalog
          .filter(
            (role) => role.code !== "MIEMBRO" && checked(formData, `role${index}-${role.code}`),
          )
          .map((role) => ({
            roleCode: role.code,
            coDirector: checked(formData, `co${index}-${role.code}`),
          })),
        transferredIn: checked(formData, `transferredIn${index}`),
      }),
    );
    rows.push(row);
  }
  if (!termId) {
    fail(panel, t("T-260"));
  }
  await run(panel, () =>
    setCommitteeMembershipsAs(admin, panel.id, termId, rows, override(formData)),
  );
}

/** Condición del semestre (ADR-056): marca o retira el periodo de prueba de un término, con motivo. */
export async function setProbationAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "condicion");
  const termId = formText(formData, "termId");
  const input = valid(
    panel,
    probationInputSchema.safeParse({
      probation: checked(formData, "probation"),
      reason: formText(formData, "reason"),
      committeeId: formText(formData, "committeeId") || null,
      reportAsVeteran: checked(formData, "reportAsVeteran"),
      academicVerified: checked(formData, "academicVerified"),
    }),
  );
  if (!termId || !(await getTerm(termId))) {
    fail(panel, t("T-260"));
  }
  await run(panel, () => setProbationAs(admin, panel.id, termId, input));
}

export async function addAppointmentAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const returnTo = personHref(id, "membresia", { accion: "cargo" });
  const actor = await requireAdminActor(returnTo);
  const grantBoard = checked(formData, "grantBoard");
  if (grantBoard && !hasRecentStepUp(actor)) {
    redirect(stepUpHref(returnTo));
  }
  const panel: Panel = { id, tab: "membresia", accion: "cargo" };
  const input = valid(
    panel,
    appointmentInputSchema.safeParse({
      kind: formText(formData, "kind"),
      termId: formText(formData, "termId"),
      committeeId: formOptional(formData, "committeeId"),
      title: formOptional(formData, "title"),
    }),
  );
  await run(panel, async () => {
    const admin = await actorContext(actor);
    await addAppointmentAs(admin, id, input, override(formData));
    const who = grantBoard ? await getPersonRecord(id) : null;
    if (!who) return;
    try {
      await grantPermissionAs(admin, { email: who.email, code: "BOARD" });
    } catch (error) {
      // Ya tenía el permiso: el cargo quedó igual.
      if (!(error instanceof DomainError)) throw error;
    }
  });
}

export async function removeAppointmentAction(formData: FormData): Promise<void> {
  const appointmentId = idSchema.parse(formData.get("appointmentId"));
  const { panel, admin } = await personForm(formData, "membresia", "cargo");
  await run(panel, () => removeAppointmentAs(admin, appointmentId, { personId: panel.id }));
}

const consentSchema = z.object({
  purpose: z.enum(["MEMBERSHIP", "COMMUNICATIONS", "DIRECTORY_PHOTO", "MEMORIAL"]),
  intent: z.enum(["grant", "revoke"]),
});

/** Consentimiento dado en persona (fuente ADMIN) o retirado desde la ficha. */
export async function consentAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "datos");
  const input = valid(
    panel,
    consentSchema.safeParse({
      purpose: formText(formData, "purpose"),
      intent: formText(formData, "intent"),
    }),
  );
  await run(panel, () =>
    input.intent === "grant"
      ? recordConsentAs(admin, panel.id, input.purpose, "ADMIN")
      : revokeConsentAs(admin, panel.id, input.purpose),
  );
}

const bodySchema = z.string().trim().min(1).max(5_000);

export async function addNoteAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "linea", "nota");
  const input = valid(panel, bodySchema.safeParse(formText(formData, "body")));
  await run(panel, () => addNoteAs(admin, panel.id, input));
}

export async function editNoteAction(formData: FormData): Promise<void> {
  const noteId = idSchema.parse(formData.get("noteId"));
  const { panel, admin } = await personForm(formData, "linea", "nota");
  const input = valid(panel, bodySchema.safeParse(formText(formData, "body")));
  await run(panel, () => editNoteAs(admin, noteId, input, { personId: panel.id }));
}

export async function createTaskAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "tareas", "tarea");
  const input = valid(
    panel,
    taskInputSchema.safeParse({
      title: formText(formData, "title"),
      assigneeId: formOptional(formData, "assigneeId"),
      dueAt: formOptional(formData, "dueAt"),
      kind: formText(formData, "kind") || "GENERAL",
      personId: panel.id,
    }),
  );
  await run(panel, () => createTaskAs(admin, input));
}

export async function completeTaskAction(formData: FormData): Promise<void> {
  const taskId = idSchema.parse(formData.get("taskId"));
  const { panel, admin } = await personForm(formData, "tareas");
  await run(panel, () => completePersonTaskAs(admin, taskId, { personId: panel.id }));
}

export async function setTagsAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "resumen", "etiquetas");
  const tagIds = formData
    .getAll("tagIds")
    .filter((item): item is string => typeof item === "string" && idSchema.safeParse(item).success);
  await run(panel, () => setPersonTagsAs(admin, panel.id, tagIds));
}

/** Crédito manual de permanencia (ADR-036): solo criterios manuales, con motivo. */
export async function grantCreditAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "permanencia", { accion: "credito" }));
  const panel: Panel = { id, tab: "permanencia", accion: "credito" };
  const input = valid(
    panel,
    manualCreditInputSchema.safeParse({
      ruleId: formText(formData, "ruleId"),
      personId: id,
      value: Number(formText(formData, "value")),
      reason: formText(formData, "reason"),
    }),
  );
  await run(panel, () => grantManualCreditAs(admin, input));
}

/** Revocación individual del QR de billetera: ADMIN, confirmación y auditoría, sin step-up. */
export async function revokeCarnetAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const returnTo = personHref(id, "comunicaciones");
  const actor = await requireAdminActor(returnTo);
  if (formData.get("confirm") !== "1") {
    redirect(returnTo);
  }
  try {
    await rotateCarnetTokenAs(await sessionActorContext(actor), id);
  } catch (error) {
    const message = error instanceof ForbiddenError ? t("T-032") : rejectionMessage(error);
    redirect(personHref(id, "comunicaciones", { error: message }));
  }
  revalidatePath(`/admin/personas/${id}`);
  revalidatePath("/app/carnet");
  redirect(personHref(id, "comunicaciones", { guardado: "carnet" }));
}

/** Premios OE (Regl. art. 71): la categoría del año queda como reconocimiento. */
export async function grantAwardAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "premio");
  const input = valid(
    panel,
    recognitionInputSchema.safeParse({
      personId: panel.id,
      kind: "OE_AWARD",
      termId: formText(formData, "termId"),
      award: formText(formData, "award"),
    }),
  );
  await run(panel, () => grantRecognitionAs(admin, input));
}
