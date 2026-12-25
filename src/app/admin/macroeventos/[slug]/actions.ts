"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { formOptional, formText } from "@/app/_lib/form";
import { getMacroeventEdition, listMacroevents } from "@/modules/events";
import { assertAdmin, requireAdminActor } from "@/modules/identity";
import {
  addMacroeventDirectorAs,
  listActiveMemberRefs,
  listMacroeventBoard,
  MACROEVENT_ROLE_CODES,
  removeAppointmentAs,
  requireEditionTerm,
} from "@/modules/people";
import {
  configureMacroeventGroupAs,
  evaluateAs,
  evaluationInputSchema,
  evaluatorIdsSchema,
  findMacroeventGroup,
  prepareMacroeventGroupAs,
  removeMemberAs,
  saveMacroeventMemberAs,
  teamMemberInputSchema,
} from "@/modules/permanence";
import { getTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

const id = z.string().regex(/^[a-z0-9-]{10,40}$/);
const BOARD_OPERATIONS = ["add-director", "remove-director"] as const;
const GROUP_OPERATIONS = [
  "add-member",
  "set-areas",
  "remove-member",
  "configure",
  "evaluate",
] as const;
const inputSchema = z.object({
  slug: z.enum(["inventiva", "enfemenino", "dias-eafit"]),
  termId: id,
  area: z.enum(["mesa", "equipo", "gap", "ediciones"]),
  operation: z.enum(["prepare", ...BOARD_OPERATIONS, ...GROUP_OPERATIONS]),
});

type BoardOperation = (typeof BOARD_OPERATIONS)[number];
type GroupOperation = (typeof GROUP_OPERATIONS)[number];

/** Nombra o retira un cargo de la mesa y devuelve la edición, que tiene que ser de ese macroevento. */
async function changeBoard(
  actor: CommandActor,
  eventId: string,
  operation: BoardOperation,
  form: FormData,
): Promise<string> {
  const edition = await getMacroeventEdition(id.parse(formText(form, "editionId")));
  if (!edition || edition.eventId !== eventId) throw new DomainError(t("T-2353"));
  if (operation === "remove-director") {
    const appointmentId = id.parse(formText(form, "appointmentId"));
    const board = await listMacroeventBoard(edition.id);
    if (!board.some((row) => row.id === appointmentId)) throw new DomainError(t("T-2353"));
    await removeAppointmentAs(actor, appointmentId, { editionId: edition.id });
    return edition.id;
  }
  const roleCode = z.enum(MACROEVENT_ROLE_CODES).parse(formText(form, "roleCode"));
  const editionTerm = await requireEditionTerm(edition.startsAt);
  const reason = formText(form, "overrideReason");
  await addMacroeventDirectorAs(
    actor,
    {
      editionId: edition.id,
      termId: editionTerm.id,
      personId: id.parse(formText(form, "personId")),
      roleCode,
      coDirector: form.get("coDirector") === "on",
    },
    reason ? { reason } : undefined,
  );
  return edition.id;
}

async function configureGroup(actor: CommandActor, groupId: string, form: FormData): Promise<void> {
  const leaderPersonId = formOptional(form, "leaderPersonId");
  const evaluatorIds = evaluatorIdsSchema.parse(form.getAll("evaluatorIds"));
  const members = await listActiveMemberRefs();
  const eligible = new Set(members.filter((row) => !row.anonymized).map((row) => row.personId));
  const selected = leaderPersonId ? [...evaluatorIds, leaderPersonId] : evaluatorIds;
  if (!selected.every((personId) => eligible.has(personId))) throw new DomainError(t("T-032"));
  await configureMacroeventGroupAs(actor, groupId, {
    leaderPersonId,
    evaluatorIds,
    editionId: formOptional(form, "groupEditionId"),
  });
}

async function changeGroup(
  actor: CommandActor,
  groupId: string,
  operation: GroupOperation,
  form: FormData,
  grants: { isAdmin: boolean },
): Promise<void> {
  switch (operation) {
    case "add-member":
    case "set-areas":
      if (!form.getAll("areas").length) throw new DomainError(t("T-2384"));
      await saveMacroeventMemberAs(
        actor,
        groupId,
        teamMemberInputSchema.parse({
          personId: id.parse(formText(form, "personId")),
          areas: form.getAll("areas"),
          credit: operation === "add-member" && form.get("credit") === "on",
        }),
        grants,
      );
      return;
    case "remove-member":
      await removeMemberAs(actor, groupId, id.parse(formText(form, "personId")));
      return;
    case "evaluate":
      await evaluateAs(
        actor,
        evaluationInputSchema.parse({
          groupId,
          personId: id.parse(formText(form, "personId")),
          evaluation: formText(form, "evaluation"),
          note: formText(form, "note"),
        }),
        grants,
      );
      return;
    case "configure":
      await configureGroup(actor, groupId, form);
  }
}

/** Cada POST vuelve a comprobar ADMIN y deriva el grupo desde evento y término, nunca desde un id ajeno. */
export async function macroeventAction(form: FormData): Promise<void> {
  const identity = await requireAdminActor("/admin/macroeventos");
  assertAdmin(identity);
  const parsed = inputSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/admin/macroeventos");
  const input = parsed.data;
  const event = (await listMacroevents()).find((item) => item.slug === input.slug);
  const term = await getTerm(input.termId);
  if (!event || !term) redirect("/admin/macroeventos");
  const editionId = formText(form, "editionId");
  const query = new URLSearchParams({ termId: term.id, area: input.area });
  if (id.safeParse(editionId).success) query.set("editionId", editionId);
  const base = `/admin/macroeventos/${event.slug}`;
  const back = `${base}?${query}`;
  const actor = await actorContext(identity);
  try {
    if (input.operation === "add-director" || input.operation === "remove-director") {
      const edition = await changeBoard(actor, event.id, input.operation, form);
      revalidatePath(`/admin/eventos/${event.id}/ediciones/${edition}/mesa`);
    } else {
      if (term.permanenceClosedAt) throw new DomainError(t("T-834"));
      const kind = input.area === "gap" ? "GAP" : "GT_MACROEVENT";
      if (input.operation === "prepare") {
        await prepareMacroeventGroupAs(actor, event.id, term.id, kind);
      } else {
        const group = await findMacroeventGroup(event.id, term.id, kind);
        if (!group) throw new DomainError(t("T-2353"));
        await changeGroup(actor, group.id, input.operation, form, { isAdmin: identity.isAdmin });
        revalidatePath(`/admin/permanencia/grupos/${group.id}`);
      }
      revalidatePath("/admin/permanencia/evaluaciones");
    }
  } catch (error) {
    redirect(`${back}&error=${encodeURIComponent(rejectionMessage(error, t("T-260")))}`);
  }
  revalidatePath("/admin/personas", "layout");
  revalidatePath("/app", "layout");
  revalidatePath(base);
  revalidatePath("/admin/macroeventos");
  redirect(`${back}&guardado=1`);
}
