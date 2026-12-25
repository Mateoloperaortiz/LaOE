"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt } from "@/app/_lib/action";
import { type CommandActor, requireAdminContext } from "@/app/_lib/actor";
import { formChecked, formText } from "@/app/_lib/form";
import { listMacroevents } from "@/modules/events";
import {
  decideMacroeventReactivationAs,
  electionRecordSchema,
  GOVERNANCE_YEARS,
  proposeMacroeventReactivationAs,
  recordMacroeventElectionAs,
  reviewMacroeventAs,
} from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

/** Lo que registra la VP de una edición: la elección, la revisión del año o la reactivación. */
async function govern(
  actor: CommandActor,
  eventId: string,
  year: number,
  form: FormData,
): Promise<void> {
  switch (formText(form, "operation")) {
    case "election":
      await recordMacroeventElectionAs(
        actor,
        eventId,
        formText(form, "appointmentId"),
        electionRecordSchema.parse({
          origin: formText(form, "origin"),
          minutes: formText(form, "minutes"),
          requirementsChecked: formChecked(form, "requirementsChecked"),
          lateCandidacy: formChecked(form, "lateCandidacy"),
          qualifiedPermission: formText(form, "qualifiedPermission"),
          experience: formText(form, "experience"),
          generalFacultyChecked: formChecked(form, "generalFacultyChecked"),
          compositionChecked: formChecked(form, "compositionChecked"),
          extraordinary: formChecked(form, "extraordinary"),
          workPlan: formText(form, "workPlan"),
        }),
      );
      return;
    case "review":
      await reviewMacroeventAs(actor, {
        eventId,
        year,
        assemblyOn: formText(form, "assemblyOn"),
        minutes: formText(form, "minutes"),
        afterElections: formChecked(form, "afterElections"),
      });
      return;
    case "proposal":
      await proposeMacroeventReactivationAs(actor, {
        eventId,
        year: Number(formText(form, "targetYear")),
        submittedOn: formText(form, "submittedOn"),
        electionSession: formText(form, "electionSession"),
        mission: formText(form, "mission"),
        workPlan: formText(form, "workPlan"),
        roster: [...form.keys()]
          .filter((key) => key.startsWith("role:"))
          .map((key) => ({ roleCode: key.slice(5), personId: formText(form, key) })),
      });
      return;
    case "decision":
      await decideMacroeventReactivationAs(actor, {
        eventId,
        proposalId: formText(form, "proposalId"),
        approved: z.enum(["APPROVED", "REJECTED"]).parse(formText(form, "decision")) === "APPROVED",
        decisionMinutes: formText(form, "decisionMinutes"),
        assemblyNotice: formText(form, "assemblyNotice"),
      });
      return;
    default:
      throw new DomainError(t("T-260"));
  }
}

export async function governanceAction(form: FormData) {
  const actor = await requireAdminContext("/admin/macroeventos");
  const slug = formText(form, "slug");
  const event = (await listMacroevents()).find((row) => row.slug === slug);
  if (!event) redirect("/admin/macroeventos");
  const base = `/admin/macroeventos/${event.slug}/normativa`;
  const year = Number(formText(form, "year"));
  const back = `${base}?year=${Number.isInteger(year) ? year : GOVERNANCE_YEARS.min}`;
  await attempt(back, () => govern(actor, event.id, year, form), t("T-260"));
  revalidatePath(base);
  revalidatePath(`/admin/macroeventos/${event.slug}`);
  redirect(`${back}&guardado=1`);
}
