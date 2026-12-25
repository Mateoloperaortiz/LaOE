import { actorContext } from "@/app/_lib/actor";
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
import { DomainError } from "@/shared/lib/errors";
import { type MobileCommand, type MobileScreen, type MobileSection, textRow } from "./model";

const path = "/app/comites";
const slugPattern = /^[a-z0-9-]{1,80}$/;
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
  const [, done] = tList("T-4975");
  const metricLabels = tLabels("T-4977", COLLECTIVE_GOAL_METRICS);
  const sections: MobileSection[] = [];
  const options = mates
    .filter((mate) => mate.id !== actor.personId)
    .map((mate) => ({ value: mate.id, label: mate.name }));
  if (options.length)
    sections.push({
      id: "give",
      rows: [
        {
          id: "applaud",
          title: give,
          action: {
            id: "wall.give",
            label: give,
            values: { slug },
            fields: [
              { name: "toPersonId", type: "select", label: who, required: true, options },
              { name: "message", type: "multiline", label: message, required: true },
            ],
          },
        },
      ],
    });
  const ownGoals = goals.filter((goal) => goal.committeeId === committee.id);
  if (ownGoals.length)
    sections.push({
      id: "goals",
      title: targets,
      rows: ownGoals.map((goal) => ({
        id: goal.id,
        title: goal.title,
        detail: [
          t("T-4976", { n: goal.progress, meta: goal.target }),
          metricLabels[goal.metric],
          goal.done ? done : "",
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    });
  sections.push({
    id: "applause",
    title: received,
    rows: applause.length
      ? applause.map((item) => ({
          id: item.id,
          title: t("T-4973", { de: item.fromName, a: item.toName }),
          detail: item.message,
          meta: formatDateTime(item.createdAt),
          action:
            item.fromPersonId === actor.personId
              ? { id: "wall.remove", label: remove, values: { slug, id: item.id } }
              : undefined,
        }))
      : [textRow("empty", empty)],
  });
  const published = recognitions.filter((item) => item.announcementId !== null);
  if (published.length)
    sections.push({
      id: "awards",
      title: awards,
      rows: published.map((item) => ({
        id: item.id,
        title: item.title,
        detail: item.award ?? undefined,
      })),
    });
  return { title: t("T-4967", { comité: committee.name }), sections };
}

export const wallCommands: Record<string, MobileCommand> = {
  "wall.give": {
    path,
    async run(actor, v) {
      const slug = v.slug ?? "";
      const roster = await committeeFor(actor, slug);
      if (!roster) throw new DomainError(t("T-412"));
      await giveApplauseAs(await actorContext(actor), {
        committeeId: roster.committee.id,
        toPersonId: v.toPersonId ?? "",
        message: v.message ?? "",
      });
      return path + "/" + slug + "/muro";
    },
  },
  "wall.remove": {
    path,
    async run(actor, v) {
      const slug = v.slug ?? "";
      if (!(await committeeFor(actor, slug))) throw new DomainError(t("T-412"));
      await deleteApplauseAs(await actorContext(actor), v.id ?? "");
      return path + "/" + slug + "/muro";
    },
  },
};
