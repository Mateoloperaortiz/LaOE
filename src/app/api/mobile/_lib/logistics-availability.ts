import { revalidatePath } from "next/cache";
import { actorContext } from "@/app/_lib/actor";
import {
  type AvailabilityGroup,
  closeMeetingPollAs,
  createMeetingPollAs,
  getAvailabilityAs,
  getMeetingPollAs,
  saveAvailabilityAs,
  saveMeetingAvailabilityAs,
  withdrawAvailabilityAs,
} from "@/modules/availability";
import type { Actor } from "@/modules/identity";
import { t, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { link, type MobileCommand, type MobileScreen } from "./model";

const path = "/app/disponibilidad";
const meetingPath = `${path}/reuniones/`;
function groupValue(group: Pick<AvailabilityGroup, "type" | "id">) {
  return `${group.type}:${group.id}`;
}
function groupHref(group: Pick<AvailabilityGroup, "type" | "id">) {
  return `${path}?${new URLSearchParams({ grupo: groupValue(group) })}`;
}
function ownData(own: { slots: number[]; revision: string } | null) {
  return { slots: own?.slots ?? [], revision: own?.revision ?? "0" };
}
export async function availabilityScreen(actor: Actor, url: URL) {
  if (url.pathname !== path && !url.pathname.startsWith(meetingPath)) return null;
  const who = { personId: actor.personId, ip: null };
  if (url.pathname === path) {
    const raw = url.searchParams.get("grupo");
    const group = raw?.split(":");
    const type = group?.[0],
      id = group?.[1];
    if (
      raw &&
      (group?.length !== 2 ||
        (type !== "COMMITTEE" && type !== "WORK_GROUP") ||
        !id ||
        id.length > 100)
    )
      return null;
    const selected =
      id && (type === "COMMITTEE" || type === "WORK_GROUP")
        ? ({ type, id } satisfies Pick<AvailabilityGroup, "type" | "id">)
        : undefined;
    const data = await getAvailabilityAs(who, selected ? { group: selected } : {}).catch(
      (err: unknown) => {
        if (err instanceof DomainError) return null;
        throw err;
      },
    );
    if (!data) return null;
    const screen: MobileScreen = { title: t("T-4600"), subtitle: t("T-4603"), sections: [] };
    if (!data.term) return { ...screen, subtitle: t("T-4610") };
    const groupInfo = data.groups.find((g) => groupValue(g) === raw);
    if (groupInfo)
      screen.sections.push({
        id: "polls",
        title: t("T-4602"),
        rows: data.polls.length
          ? data.polls.map((p) =>
              link(meetingPath + p.id, p.title, p.closed ? t("T-4637") : p.dates.join(" · ")),
            )
          : [{ id: "empty", title: t("T-4635") }],
      });
    return {
      ...screen,
      logistics: {
        kind: "availability" as const,
        path: groupInfo ? groupHref(groupInfo) : path,
        termId: data.term.id,
        termLabel: t("T-4641", { semestre: data.term.code }),
        today: todayKey(),
        endsOn: data.term.endsOn,
        days: tList("T-4619"),
        startMinute: 0,
        endMinute: 1440,
        ...ownData(data.own),
        groups: data.groups,
        group: groupInfo ?? null,
        canCreate: data.canCreate,
        comparison: data.comparison,
        closed: false,
        canClose: false,
        pollId: null,
      },
    };
  }
  const pollId = url.pathname.slice(meetingPath.length);
  if (!pollId || pollId.length > 100 || pollId.includes("/")) return null;
  const data = await getMeetingPollAs(who, pollId).catch((err: unknown) => {
    if (err instanceof DomainError) return null;
    throw err;
  });
  if (!data) return null;
  const { poll, group } = data;
  const dayFormat = new Intl.DateTimeFormat("es-CO", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return {
    title: poll.title,
    subtitle: group.name,
    links: [{ id: "week", href: groupHref(group), title: t("T-4659") }],
    sections: [],
    logistics: {
      kind: "availability" as const,
      path: url.pathname,
      termId: data.termId,
      termLabel: null,
      today: todayKey(),
      endsOn: null,
      days: poll.dates.map((date) => dayFormat.format(new Date(`${date}T12:00:00Z`))),
      startMinute: poll.startMinute,
      endMinute: poll.endMinute,
      ...ownData(data.own),
      groups: [],
      group,
      canCreate: false,
      comparison: data.comparison,
      closed: poll.closed,
      canClose: poll.canClose,
      pollId,
    },
  };
}

function array(value: string | undefined): unknown {
  try {
    return JSON.parse(value ?? "");
  } catch {
    throw new DomainError(t("T-4608"));
  }
}

export const availabilityActions: Record<string, MobileCommand> = {
  "availability.save": {
    path,
    async run(actor, v) {
      const who = await actorContext(actor);
      const revision = v.revision === "0" ? 0 : v.revision;
      const slots = array(v.slots);
      if (v.pollId) await saveMeetingAvailabilityAs(who, { pollId: v.pollId, slots, revision });
      else await saveAvailabilityAs(who, { termId: v.termId, slots, revision });
      revalidatePath(path, "layout");
      return v.pollId ? meetingPath + v.pollId : path;
    },
  },
  "availability.withdraw": {
    path,
    async run(actor, v) {
      await withdrawAvailabilityAs(await actorContext(actor), {
        termId: v.termId,
        pollId: v.pollId || undefined,
        revision: v.revision === "0" ? 0 : v.revision,
      });
      revalidatePath(path, "layout");
      return v.pollId ? meetingPath + v.pollId : path;
    },
  },
  "availability.create": {
    path,
    async run(actor, v) {
      const poll = await createMeetingPollAs(await actorContext(actor), {
        termId: v.termId,
        group: { type: v.groupType, id: v.groupId },
        title: v.title,
        dates: array(v.dates),
        startMinute: Number(v.startMinute),
        endMinute: Number(v.endMinute),
      });
      revalidatePath(path, "layout");
      return meetingPath + poll.id;
    },
  },
  "availability.close": {
    path,
    async run(actor, v) {
      if (!v.pollId || v.pollId.length > 100) throw new DomainError(t("T-4609"));
      await closeMeetingPollAs(await actorContext(actor), v.pollId);
      revalidatePath(path, "layout");
      return meetingPath + v.pollId;
    },
  },
};
