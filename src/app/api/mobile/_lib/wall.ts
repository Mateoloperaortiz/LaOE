import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { findOwnWall, loadCommitteeWall } from "@/app/_reads/committee";
import type { Actor } from "@/modules/identity";
import {
  COLLECTIVE_GOAL_METRICS,
  deleteApplauseAs,
  giveApplauseAs,
  type listActiveGoals,
} from "@/modules/participation";
import { isCommitteeSlug } from "@/modules/people";
import { namedOptions } from "@/shared/admin-kit/options";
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
export function goalDetail(goal: Awaited<ReturnType<typeof listActiveGoals>>[number]): string {
  return dots(
    t("T-4976", { n: goal.progress, meta: goal.target }),
    tLabels("T-4977", COLLECTIVE_GOAL_METRICS)[goal.metric],
    goal.done && tList("T-4975")[1],
  );
}

export async function wallScreen(actor: Actor, slug: string): Promise<MobileScreen | null> {
  const wall = await loadCommitteeWall(actor.personId, slug);
  if (!wall) return null;
  const { committee, mates, applause, recognitions, goals } = wall;
  const [give, who, message, received, awards, targets, empty, remove] = tList("T-4972");
  const sections: MobileSection[] = [];
  const options = namedOptions(mates);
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
  sections.push(
    ...filledSection(
      "goals",
      targets,
      goals.map((goal) => textRow(goal.id, goal.title, goalDetail(goal))),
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
  sections.push(
    ...filledSection(
      "awards",
      awards,
      recognitions.map((item) => textRow(item.id, item.title, item.award ?? undefined)),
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
      const wall = isCommitteeSlug(slug) && (await findOwnWall(actor.personId, slug));
      if (!wall) throw denied();
      await run(await actorContext(actor), wall.committee.id, values);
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
