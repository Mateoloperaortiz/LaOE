"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext, requireAdminContext, sessionActorContext } from "@/app/_lib/actor";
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
import { personHref } from "./_ui/person";

// Acciones de la Persona 360 (ADR-034): viven en src/app porque componen identity con people y crm.
// Cada una exige ADMIN, parsea con Zod y vuelve a la ficha con `guardado=1` o con el error del dominio.

const idSchema = z.string().regex(/^[a-z0-9-]+$/);
const MAX_ROWS = 3;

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

/** `run` con la entrada del formulario ya leída por su esquema; si no pasa, vuelve al panel sin correr nada. */
async function runParsed<Input>(
  panel: Panel,
  parsed: z.ZodSafeParseResult<Input>,
  command: (input: Input) => Promise<unknown>,
  invalid = t("T-260"),
): Promise<never> {
  if (!parsed.success) {
    fail(panel, invalid);
  }
  return run(panel, () => command(parsed.data));
}

function stepUpHref(returnTo: string): string {
  return `/ingresar/paso?next=${encodeURIComponent(returnTo)}`;
}

export async function updatePersonAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "datos"));
  await runParsed(
    { id, tab: "datos", accion: "editar" },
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
    (input) => updatePersonAs(admin, id, input),
  );
}

export async function admitAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "membresia"));
  await runParsed(
    { id, tab: "membresia", accion: "alta" },
    admitInputSchema.safeParse({
      termId: formText(formData, "termId"),
      committeeIds: formData
        .getAll("committeeIds")
        .filter((item): item is string => typeof item === "string" && item !== ""),
    }),
    (input) => admitPersonAs(admin, id, input),
    t("T-451", { min: 1, max: MAX_ROWS }),
  );
}

export async function changeStatusAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "membresia"));
  await runParsed(
    { id, tab: "membresia", accion: "estado" },
    changeStatusSchema.safeParse({
      to: formText(formData, "to"),
      reason: formText(formData, "reason"),
      leaveUntil: formOptional(formData, "leaveUntil"),
    }),
    (input) => changeMembershipStatusAs(admin, id, input),
  );
}

export async function endMembershipAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "membresia"));
  await runParsed(
    { id, tab: "membresia", accion: "baja" },
    endMembershipSchema.safeParse({
      endReason: formText(formData, "endReason"),
      note: formOptional(formData, "note"),
      memorialConsent: checked(formData, "memorialConsent"),
      contactConsent: checked(formData, "contactConsent"),
      personalEmail: formOptional(formData, "personalEmail"),
    }),
    (input) => endMembershipAs(admin, id, input),
  );
}

export async function reactivateAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "membresia"));
  await runParsed(
    { id, tab: "membresia", accion: "reactivar" },
    reactivateSchema.safeParse({
      email: formOptional(formData, "email"),
      reason: formOptional(formData, "reason"),
    }),
    (input) => reactivateMembershipAs(admin, id, input),
  );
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
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "membresia"));
  const panel: Panel = { id, tab: "membresia", accion: "comites" };
  const termId = formText(formData, "termId");
  const catalog = await listCommitteeRoles();
  const rows: CommitteeMembershipInput[] = [];
  for (let index = 1; index <= MAX_ROWS; index += 1) {
    const committeeId = formText(formData, `committeeId${index}`);
    if (!committeeId) {
      continue;
    }
    // Varios cargos por comité (ADR-058): casillas `role{n}-CODIGO` y `co{n}-CODIGO`.
    const parsed = committeeMembershipInputSchema.safeParse({
      committeeId,
      roles: catalog
        .filter((role) => role.code !== "MIEMBRO" && checked(formData, `role${index}-${role.code}`))
        .map((role) => ({
          roleCode: role.code,
          coDirector: checked(formData, `co${index}-${role.code}`),
        })),
      transferredIn: checked(formData, `transferredIn${index}`),
    });
    if (!parsed.success) {
      fail(panel, t("T-260"));
    }
    rows.push(parsed.data);
  }
  if (!termId) {
    fail(panel, t("T-260"));
  }
  await run(panel, () => setCommitteeMembershipsAs(admin, id, termId, rows, override(formData)));
}

/** Condición del semestre (ADR-056): marca o retira el periodo de prueba de un término, con motivo. */
export async function setProbationAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "membresia"));
  const panel: Panel = { id, tab: "membresia", accion: "condicion" };
  const termId = formText(formData, "termId");
  const parsed = probationInputSchema.safeParse({
    probation: checked(formData, "probation"),
    reason: formText(formData, "reason"),
    committeeId: formText(formData, "committeeId") || null,
    reportAsVeteran: checked(formData, "reportAsVeteran"),
    academicVerified: checked(formData, "academicVerified"),
  });
  if (!parsed.success || !termId || !(await getTerm(termId))) {
    fail(panel, t("T-260"));
  }
  await run(panel, () => setProbationAs(admin, id, termId, parsed.data));
}

export async function addAppointmentAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const returnTo = personHref(id, "membresia", { accion: "cargo" });
  const actor = await requireAdminActor(returnTo);
  const grantBoard = checked(formData, "grantBoard");
  if (grantBoard && !hasRecentStepUp(actor)) {
    redirect(stepUpHref(returnTo));
  }
  await runParsed(
    { id, tab: "membresia", accion: "cargo" },
    appointmentInputSchema.safeParse({
      kind: formText(formData, "kind"),
      termId: formText(formData, "termId"),
      committeeId: formOptional(formData, "committeeId"),
      title: formOptional(formData, "title"),
    }),
    async (input) => {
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
    },
  );
}

export async function removeAppointmentAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const appointmentId = idSchema.parse(formData.get("appointmentId"));
  const admin = await requireAdminContext(personHref(id, "membresia"));
  await run({ id, tab: "membresia", accion: "cargo" }, () =>
    removeAppointmentAs(admin, appointmentId, { personId: id }),
  );
}

const consentSchema = z.object({
  purpose: z.enum(["MEMBERSHIP", "COMMUNICATIONS", "DIRECTORY_PHOTO", "MEMORIAL"]),
  intent: z.enum(["grant", "revoke"]),
});

/** Consentimiento dado en persona (fuente ADMIN) o retirado desde la ficha. */
export async function consentAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "datos"));
  await runParsed(
    { id, tab: "datos", accion: "" },
    consentSchema.safeParse({
      purpose: formText(formData, "purpose"),
      intent: formText(formData, "intent"),
    }),
    (input) =>
      input.intent === "grant"
        ? recordConsentAs(admin, id, input.purpose, "ADMIN")
        : revokeConsentAs(admin, id, input.purpose),
  );
}

const bodySchema = z.string().trim().min(1).max(5_000);

export async function addNoteAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "linea"));
  await runParsed(
    { id, tab: "linea", accion: "nota" },
    bodySchema.safeParse(formText(formData, "body")),
    (input) => addNoteAs(admin, id, input),
  );
}

export async function editNoteAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const noteId = idSchema.parse(formData.get("noteId"));
  const admin = await requireAdminContext(personHref(id, "linea"));
  await runParsed(
    { id, tab: "linea", accion: "nota" },
    bodySchema.safeParse(formText(formData, "body")),
    (input) => editNoteAs(admin, noteId, input, { personId: id }),
  );
}

export async function createTaskAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "tareas"));
  await runParsed(
    { id, tab: "tareas", accion: "tarea" },
    taskInputSchema.safeParse({
      title: formText(formData, "title"),
      assigneeId: formOptional(formData, "assigneeId"),
      dueAt: formOptional(formData, "dueAt"),
      kind: formText(formData, "kind") || "GENERAL",
      personId: id,
    }),
    (input) => createTaskAs(admin, input),
  );
}

export async function completeTaskAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const taskId = idSchema.parse(formData.get("taskId"));
  const admin = await requireAdminContext(personHref(id, "tareas"));
  await run({ id, tab: "tareas", accion: "" }, () =>
    completePersonTaskAs(admin, taskId, { personId: id }),
  );
}

export async function setTagsAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "resumen"));
  const tagIds = formData
    .getAll("tagIds")
    .filter((item): item is string => typeof item === "string" && idSchema.safeParse(item).success);
  await run({ id, tab: "resumen", accion: "etiquetas" }, () => setPersonTagsAs(admin, id, tagIds));
}

/** Crédito manual de permanencia (ADR-036): solo criterios manuales, con motivo. */
export async function grantCreditAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "permanencia", { accion: "credito" }));
  await runParsed(
    { id, tab: "permanencia", accion: "credito" },
    manualCreditInputSchema.safeParse({
      ruleId: formText(formData, "ruleId"),
      personId: id,
      value: Number(formText(formData, "value")),
      reason: formText(formData, "reason"),
    }),
    (input) => grantManualCreditAs(admin, input),
  );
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
  const id = idSchema.parse(formData.get("personId"));
  const admin = await requireAdminContext(personHref(id, "membresia"));
  await runParsed(
    { id, tab: "membresia", accion: "premio" },
    recognitionInputSchema.safeParse({
      personId: id,
      kind: "OE_AWARD",
      termId: formText(formData, "termId"),
      award: formText(formData, "award"),
    }),
    (input) => grantRecognitionAs(admin, input),
  );
}
