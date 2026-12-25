import { revalidatePath } from "next/cache";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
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
import { link, type MobileCommand, rowsOr } from "./model";

const path = "/app/disponibilidad";
const meetingPath = `${path}/reuniones/`;
type GroupRef = Pick<AvailabilityGroup, "type" | "id">;

const groupValue = (group: GroupRef) => `${group.type}:${group.id}`;
const groupHref = (group: GroupRef) =>
  `${path}?${new URLSearchParams({ grupo: groupValue(group) })}`;
function ownData(own: { slots: number[]; revision: string } | null) {
  return { slots: own?.slots ?? [], revision: own?.revision ?? "0" };
}
/** Lo que el dominio rechaza no es una pantalla: termina en 404. */
function nullIfRejected(error: unknown): null {
  if (error instanceof DomainError) return null;
  throw error;
}
function parseGroup(raw: string): GroupRef | null {
  const [type, id, extra] = raw.split(":");
  if ((type !== "COMMITTEE" && type !== "WORK_GROUP") || !id || id.length > 100) return null;
  return extra === undefined ? { type, id } : null;
}

export async function availabilityScreen(actor: Actor, url: URL) {
  const who = { personId: actor.personId, ip: null };
  if (url.pathname === path) return weekScreen(who, url.searchParams.get("grupo"));
  return url.pathname.startsWith(meetingPath)
    ? meetingScreen(who, url.pathname.slice(meetingPath.length))
    : null;
}

async function weekScreen(who: CommandActor, raw: string | null) {
  const selected = raw ? parseGroup(raw) : undefined;
  if (selected === null) return null;
  const data = await getAvailabilityAs(who, selected ? { group: selected } : {}).catch(
    nullIfRejected,
  );
  if (!data) return null;
  if (!data.term) return { title: t("T-4600"), subtitle: t("T-4610"), sections: [] };
  const group = data.groups.find((g) => groupValue(g) === raw) ?? null;
  return {
    title: t("T-4600"),
    subtitle: t("T-4603"),
    sections: group
      ? [
          {
            id: "polls",
            title: t("T-4602"),
            rows: rowsOr(
              data.polls.map((p) =>
                link(meetingPath + p.id, p.title, p.closed ? t("T-4637") : p.dates.join(" · ")),
              ),
              t("T-4635"),
            ),
          },
        ]
      : [],
    logistics: {
      kind: "availability" as const,
      path: group ? groupHref(group) : path,
      termId: data.term.id,
      termLabel: t("T-4641", { semestre: data.term.code }),
      today: todayKey(),
      endsOn: data.term.endsOn,
      days: tList("T-4619"),
      startMinute: 0,
      endMinute: 1440,
      ...ownData(data.own),
      groups: data.groups,
      group,
      canCreate: data.canCreate,
      comparison: data.comparison,
      closed: false,
      canClose: false,
      pollId: null,
    },
  };
}

async function meetingScreen(who: CommandActor, pollId: string) {
  if (!pollId || pollId.length > 100 || pollId.includes("/")) return null;
  const data = await getMeetingPollAs(who, pollId).catch(nullIfRejected);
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
      path: meetingPath + pollId,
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

const revisionOf = (v: Record<string, string>) => (v.revision === "0" ? 0 : v.revision);
const screenPath = (pollId: string | undefined) => (pollId ? meetingPath + pollId : path);

export const availabilityActions: Record<string, MobileCommand> = {
  "availability.save": {
    path,
    async run(actor, v) {
      const who = await actorContext(actor);
      const slots = array(v.slots);
      if (v.pollId)
        await saveMeetingAvailabilityAs(who, { pollId: v.pollId, slots, revision: revisionOf(v) });
      else await saveAvailabilityAs(who, { termId: v.termId, slots, revision: revisionOf(v) });
      revalidatePath(path, "layout");
      return screenPath(v.pollId);
    },
  },
  "availability.withdraw": {
    path,
    async run(actor, v) {
      await withdrawAvailabilityAs(await actorContext(actor), {
        termId: v.termId,
        pollId: v.pollId || undefined,
        revision: revisionOf(v),
      });
      revalidatePath(path, "layout");
      return screenPath(v.pollId);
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
