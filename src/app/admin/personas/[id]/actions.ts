"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, reject, rejectionMessage, validInput } from "@/app/_lib/action";
import {
  actorContext,
  type CommandActor,
  requireAdminContext,
  requireStepUp,
  sessionActorContext,
} from "@/app/_lib/actor";
import { formChecked, formIds, formOptional, formText, idSchema } from "@/app/_lib/form";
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

/** El panel de la ficha desde el que se envió el formulario; `back` es la dirección que lo reabre. */
type Panel = { id: string; tab: Tab; back: string };

/** Sin `accion`, la pestaña sola. */
function panelOf(id: string, tab: Tab, accion: string): Panel {
  return { id, tab, back: personHref(id, tab, { accion }) };
}

/** El motivo con el que la junta registra una excepción a las inhabilidades, si lo hay. */
function override(formData: FormData): { reason: string } | undefined {
  const reason = formOptional(formData, "overrideReason");
  return reason ? { reason } : undefined;
}

/** El panel que envió el formulario y el ADMIN que lo envía. */
async function personForm(
  formData: FormData,
  tab: Tab,
  accion = "",
): Promise<{ panel: Panel; admin: CommandActor }> {
  const id = idSchema.parse(formData.get("personId"));
  return { panel: panelOf(id, tab, accion), admin: await requireAdminContext(personHref(id, tab)) };
}

/** Corre el comando y vuelve a la pestaña; un DomainError vuelve al panel con su mensaje. */
async function run(panel: Panel, command: () => Promise<unknown>): Promise<never> {
  await attempt(panel.back, command);
  revalidatePath(`/admin/personas/${panel.id}`);
  redirect(personHref(panel.id, panel.tab, { guardado: "1" }));
}

export async function updatePersonAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "datos", "editar");
  const input = validInput(
    panel.back,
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
  const input = validInput(
    panel.back,
    admitInputSchema.safeParse({
      termId: formText(formData, "termId"),
      committeeIds: formIds(formData, "committeeIds"),
    }),
    t("T-451", { min: 1, max: MAX_COMMITTEES }),
  );
  await run(panel, () => admitPersonAs(admin, panel.id, input));
}

export async function changeStatusAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "estado");
  const input = validInput(
    panel.back,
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
  const input = validInput(
    panel.back,
    endMembershipSchema.safeParse({
      endReason: formText(formData, "endReason"),
      note: formOptional(formData, "note"),
      memorialConsent: formChecked(formData, "memorialConsent"),
      contactConsent: formChecked(formData, "contactConsent"),
      personalEmail: formOptional(formData, "personalEmail"),
    }),
  );
  await run(panel, () => endMembershipAs(admin, panel.id, input));
}

export async function reactivateAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "reactivar");
  const input = validInput(
    panel.back,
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
  const panel = panelOf(id, "datos", "anonimizar");
  const actor = await requireAdminActor(panel.back);
  requireStepUp(actor, panel.back);
  await run(panel, async () => anonymizePersonAs(await actorContext(actor), id));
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
    const row = validInput(
      panel.back,
      committeeMembershipInputSchema.safeParse({
        committeeId,
        roles: catalog
          .filter(
            (role) => role.code !== "MIEMBRO" && formChecked(formData, `role${index}-${role.code}`),
          )
          .map((role) => ({
            roleCode: role.code,
            coDirector: formChecked(formData, `co${index}-${role.code}`),
          })),
        transferredIn: formChecked(formData, `transferredIn${index}`),
      }),
    );
    rows.push(row);
  }
  if (!termId) reject(panel.back);
  await run(panel, () =>
    setCommitteeMembershipsAs(admin, panel.id, termId, rows, override(formData)),
  );
}

/** Condición del semestre (ADR-056): marca o retira el periodo de prueba de un término, con motivo. */
export async function setProbationAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "condicion");
  const termId = formText(formData, "termId");
  const input = validInput(
    panel.back,
    probationInputSchema.safeParse({
      probation: formChecked(formData, "probation"),
      reason: formText(formData, "reason"),
      committeeId: formText(formData, "committeeId") || null,
      reportAsVeteran: formChecked(formData, "reportAsVeteran"),
      academicVerified: formChecked(formData, "academicVerified"),
    }),
  );
  if (!termId || !(await getTerm(termId))) reject(panel.back);
  await run(panel, () => setProbationAs(admin, panel.id, termId, input));
}

export async function addAppointmentAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const panel = panelOf(id, "membresia", "cargo");
  const actor = await requireAdminActor(panel.back);
  const grantBoard = formChecked(formData, "grantBoard");
  if (grantBoard) requireStepUp(actor, panel.back);
  const input = validInput(
    panel.back,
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
  const input = validInput(
    panel.back,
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
  const input = validInput(panel.back, bodySchema.safeParse(formText(formData, "body")));
  await run(panel, () => addNoteAs(admin, panel.id, input));
}

export async function editNoteAction(formData: FormData): Promise<void> {
  const noteId = idSchema.parse(formData.get("noteId"));
  const { panel, admin } = await personForm(formData, "linea", "nota");
  const input = validInput(panel.back, bodySchema.safeParse(formText(formData, "body")));
  await run(panel, () => editNoteAs(admin, noteId, input, { personId: panel.id }));
}

export async function createTaskAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "tareas", "tarea");
  const input = validInput(
    panel.back,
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
  const panel = panelOf(id, "permanencia", "credito");
  const admin = await requireAdminContext(panel.back);
  const input = validInput(
    panel.back,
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
    reject(returnTo, error instanceof ForbiddenError ? t("T-032") : rejectionMessage(error));
  }
  revalidatePath(`/admin/personas/${id}`);
  revalidatePath("/app/carnet");
  redirect(personHref(id, "comunicaciones", { guardado: "carnet" }));
}

/** Premios OE (Regl. art. 71): la categoría del año queda como reconocimiento. */
export async function grantAwardAction(formData: FormData): Promise<void> {
  const { panel, admin } = await personForm(formData, "membresia", "premio");
  const input = validInput(
    panel.back,
    recognitionInputSchema.safeParse({
      personId: panel.id,
      kind: "OE_AWARD",
      termId: formText(formData, "termId"),
      award: formText(formData, "award"),
    }),
  );
  await run(panel, () => grantRecognitionAs(admin, input));
}
