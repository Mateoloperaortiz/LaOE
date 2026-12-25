import { actorContext } from "@/app/_lib/actor";
import type { Actor } from "@/modules/identity";
import {
  ASSEMBLY_POLL_STATUSES,
  getOccasion,
  listPollsForMember,
  votePollAs,
} from "@/modules/participation";
import { t, tLabels, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { denied } from "./commands";
import { type MobileCommand, type MobileRow, type MobileScreen, textRow } from "./model";

const base = "/app/asamblea";
const idPattern = /^[a-z0-9-]{1,64}$/;

export async function assemblyScreen(actor: Actor, id: string): Promise<MobileScreen | null> {
  const occasion = await getOccasion(id);
  if (!occasion || occasion.kind !== "ASSEMBLY") return null;
  const { present, polls } = await listPollsForMember(actor.personId, id);
  const [title, voted, empty, vote, absent] = tList("T-5002");
  const state = tLabels("T-4999", ASSEMBLY_POLL_STATUSES);
  const rows: MobileRow[] = [];
  if (!present) rows.push(textRow("absent", absent));
  if (!polls.length) rows.push(textRow("empty", empty));
  for (const poll of polls) {
    const results =
      poll.results?.map((item) => `${item.option} · ${t("T-5000", { n: item.votes })}`) ?? [];
    if (!poll.results && poll.secret) results.push(t("T-5001"));
    if (poll.voted) results.push(voted);
    rows.push({
      id: poll.id,
      title: poll.question,
      meta: [state[poll.status], t("T-5000", { n: poll.voters })].join(" · "),
      detail: results.join("\n"),
      action:
        present && !poll.voted && poll.status === "OPEN"
          ? {
              id: "assembly.vote",
              label: vote,
              values: { occasionId: id, pollId: poll.id },
              fields: [
                {
                  name: "optionIndex",
                  type: "select",
                  label: poll.question,
                  required: true,
                  options: poll.options.map((label, index) => ({ label, value: String(index) })),
                },
              ],
            }
          : undefined,
    });
  }
  return { title, subtitle: occasion.title, sections: [{ id: "polls", rows }] };
}

export const assemblyCommands: Record<string, MobileCommand> = {
  "assembly.vote": {
    path: base,
    async run(actor, values) {
      const { occasionId = "", pollId = "", optionIndex = "" } = values;
      if (!idPattern.test(occasionId) || !idPattern.test(pollId) || !/^\d{1,3}$/.test(optionIndex))
        throw new DomainError(t("T-260"));
      const { present, polls } = await listPollsForMember(actor.personId, occasionId);
      if (!present || !polls.some((poll) => poll.id === pollId)) throw denied();
      await votePollAs(await actorContext(actor), pollId, Number(optionIndex));
      return `${base}/${occasionId}`;
    },
  },
};
