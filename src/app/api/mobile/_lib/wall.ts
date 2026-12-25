import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { listCommitteeRecognitions } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import {
  COLLECTIVE_GOAL_METRICS,
  dayKeyFor,
  deleteApplauseAs,
  giveApplauseAs,
  listActiveGoals,
  listCommitteeApplause,
} from "@/modules/participation";
import { listCommitteeMates, listInternalRoster } from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { denied } from "./commands";
import {
  actionRow,
  dots,
  filledSection,
  type MobileCommand,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  textRow,
} from "./model";

const path = "/app/comites";
const slugPattern = /^[a-z0-9-]{1,80}$/;
export function goalDetail(goal: Awaited<ReturnType<typeof listActiveGoals>>[number]): string {
  return dots(
    t("T-4976", { n: goal.progress, meta: goal.target }),
    tLabels("T-4977", COLLECTIVE_GOAL_METRICS)[goal.metric],
    goal.done && tList("T-4975")[1],
  );
}
async function committeeFor(actor: Actor, slug: string) {
  if (!slugPattern.test(slug)) return null;
  const roster = await listInternalRoster(slug);
  if (!roster?.term || !roster.members.some((member) => member.personId === actor.personId))
    return null;
  return { committee: roster.committee, term: roster.term };
}

export async function wallScreen(actor: Actor, slug: string): Promise<MobileScreen | null> {
  const roster = await committeeFor(actor, slug);
  if (!roster) return null;
  const { committee, term } = roster;
  const [mates, applause, recognitions, goals] = await Promise.all([
    listCommitteeMates(committee.id, term.id),
    listCommitteeApplause(committee.id, term.id),
    listCommitteeRecognitions(committee.id, term.id),
    listActiveGoals([committee.id], dayKeyFor(new Date())),
  ]);
  const [give, who, message, received, awards, targets, empty, remove] = tList("T-4972");
  const sections: MobileSection[] = [];
  const options = mates
    .filter((mate) => mate.id !== actor.personId)
    .map((mate) => ({ value: mate.id, label: mate.name }));
  if (options.length)
    sections.push({
      id: "give",
      rows: [
        actionRow("applaud", give, {
          id: "wall.give",
          label: give,
          values: { slug },
          fields: [
            { name: "toPersonId", type: "select", label: who, required: true, options },
            { name: "message", type: "multiline", label: message, required: true },
          ],
        }),
      ],
    });
  const ownGoals = goals.filter((goal) => goal.committeeId === committee.id);
  sections.push(
    ...filledSection(
      "goals",
      targets,
      ownGoals.map((goal) => textRow(goal.id, goal.title, goalDetail(goal))),
    ),
  );
  sections.push({
    id: "applause",
    title: received,
    rows: rowsOr(
      applause.map((item) => ({
        id: item.id,
        title: t("T-4973", { de: item.fromName, a: item.toName }),
        detail: item.message,
        meta: formatDateTime(item.createdAt),
        action:
          item.fromPersonId === actor.personId
            ? { id: "wall.remove", label: remove, values: { slug, id: item.id } }
            : undefined,
      })),
      empty,
    ),
  });
  const published = recognitions.filter((item) => item.announcementId !== null);
  sections.push(
    ...filledSection(
      "awards",
      awards,
      published.map((item) => textRow(item.id, item.title, item.award ?? undefined)),
    ),
  );
  return { title: t("T-4967", { comité: committee.name }), sections };
}

/** Un comando sobre el muro de un comité propio: vuelve a ese muro. */
function wallCommand(
  run: (who: CommandActor, committeeId: string, values: Record<string, string>) => Promise<unknown>,
): MobileCommand {
  return {
    path,
    async run(actor, values) {
      const slug = values.slug ?? "";
      const roster = await committeeFor(actor, slug);
      if (!roster) throw denied();
      await run(await actorContext(actor), roster.committee.id, values);
      return `${path}/${slug}/muro`;
    },
  };
}

export const wallCommands: Record<string, MobileCommand> = {
  "wall.give": wallCommand((who, committeeId, v) =>
    giveApplauseAs(who, {
      committeeId,
      toPersonId: v.toPersonId ?? "",
      message: v.message ?? "",
    }),
  ),
  "wall.remove": wallCommand((who, _committeeId, v) => deleteApplauseAs(who, v.id ?? "")),
};
