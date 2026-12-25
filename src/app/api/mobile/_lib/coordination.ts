import { createId } from "@paralleldrive/cuid2";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { parseDayKey, visibleDays } from "@/app/admin/_kit/calendar-grid";
import { inventoryRange } from "@/app/app/inventario/range";
import { creativeMentoringFor, leaveCreativeFeedbackAs } from "@/modules/comms";
import type { Actor } from "@/modules/identity";
import {
  addSpaceAs,
  cancelSpaceAs,
  decideSpaceAs,
  requestSpaceAs,
  revokeSpaceAs,
  SPACE_BOOKING_RELEASES,
  setSpaceActiveAs,
  spaceBookingsFor,
  spaceCatalogFor,
  withdrawSpaceAs,
} from "@/modules/inventory";
import {
  reportConflictAs,
  reportedConflictsFor,
  resolveConflictAs,
  weeklyScheduleConflicts,
} from "@/modules/participation";
import { APPOINTMENT_KINDS, boardApprovalLabel } from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime, todayKey } from "@/shared/lib/dates";
import { APP_TIME_ZONE, addDays, atHourIn } from "@/shared/lib/dates-pure";
import { DomainError } from "@/shared/lib/errors";
import {
  dots,
  field,
  lines,
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  textRow,
} from "./model";

const path = "/app/coordinacion",
  marketing = "/app/mercadeo";
function action(
  id: string,
  label: string,
  values: Record<string, string>,
  fields?: MobileField[],
): MobileRow {
  return {
    id: `${id}-${values.id ?? values.pairKey ?? label}`,
    title: label,
    action: { id: `coordination.${id}`, label, values, ...(fields ? { fields } : {}) },
  };
}
export async function marketingScreen(actor: Actor): Promise<MobileScreen> {
  const { pieces, canComment } = await creativeMentoringFor(actor.personId);
  const [title, , , notes, submit, empty] = tList("T-5186"),
    [position, prompt] = tList("T-5188");
  return {
    title,
    sections: pieces.length
      ? pieces.map((p) => ({
          id: p.id,
          title: p.title,
          rows: [
            {
              ...link(`/api/piezas/${p.id}`, p.fileName, p.directorName),
              meta: dots(
                position.replace("{n}", String(p.position)),
                p.publishedAt && formatDateTime(p.publishedAt),
              ),
            },
            ...p.notes.map((note) => ({
              id: note.id,
              title: note.author ?? notes,
              detail: note.body,
              meta: formatDateTime(note.createdAt),
            })),
            ...(canComment
              ? [
                  {
                    id: "feedback",
                    title: notes,
                    action: {
                      id: "marketing.feedback",
                      label: submit,
                      values: { id: createId(), piece: p.id },
                      fields: [field("body", prompt, "multiline")],
                    },
                  },
                ]
              : []),
          ],
        }))
      : [{ id: "empty", rows: [textRow("empty", empty)] }],
  };
}
type Spaces = Awaited<ReturnType<typeof spaceCatalogFor>>;
type Booking = Awaited<ReturnType<typeof spaceBookingsFor>>[number];

const period = (range: { startsAt: Date; endsAt: Date }) =>
  `${formatDateTime(range.startsAt)} – ${formatDateTime(range.endsAt)}`;

function catalogSection(day: string, spaces: Spaces["spaces"]): MobileSection {
  const [title, name, add, retire, restore, available, retired] = tList("T-5196");
  return {
    id: "catalog",
    title,
    rows: [
      action("space.add", add, { fecha: day }, [field("name", name)]),
      ...spaces.map((s) => ({
        ...action("space.active", s.active ? retire : restore, {
          id: s.id,
          active: s.active ? "0" : "1",
          fecha: day,
        }),
        title: s.name,
        meta: s.active ? available : retired,
      })),
    ],
  };
}

function requestSection(day: string, { spaces, sources }: Spaces): MobileSection[] {
  const offered = spaces.filter((s) => s.active);
  if (!sources.length || !offered.length) return [];
  const [title, space, logistics, starts, ends, purpose, send] = tList("T-5197");
  return [
    {
      id: "request",
      title,
      rows: [
        action("space.request", send, { id: createId(), fecha: day }, [
          {
            name: "space",
            label: space,
            type: "select",
            required: true,
            options: offered.map((s) => ({ value: s.id, label: s.name })),
          },
          {
            name: "source",
            label: logistics,
            type: "select",
            required: true,
            options: sources.map((s) => ({ value: `${s.kind}:${s.id}`, label: s.label })),
          },
          field("startsAt", starts, "datetime"),
          field("endsAt", ends, "datetime"),
          field("purpose", purpose, "multiline"),
        ]),
      ],
    },
  ];
}

function bookingRow(b: Booking): MobileRow {
  const releases = tLabels("T-5206", SPACE_BOOKING_RELEASES),
    seats = tLabels("T-444", APPOINTMENT_KINDS);
  const seatOf = (as: string | null) => (as === "PRESIDENCY" ? seats.PRESIDENT : seats.VP_ADMIN);
  return {
    id: b.id,
    title: `${b.name} · ${b.release ? releases[b.release] : boardApprovalLabel(b.status)}`,
    meta: `${b.scopeLabel} · ${b.requesterName}`,
    detail: lines(
      period(b),
      b.purpose,
      b.decidedAt &&
        dots(b.decidedByName, seatOf(b.decidedAs), formatDateTime(b.decidedAt), b.decisionNote),
      b.releasedAt &&
        b.release &&
        dots(
          releases[b.release],
          b.releasedByName,
          b.release === "REVOKED" && seatOf(b.releasedAs),
          formatDateTime(b.releasedAt),
          b.releaseNote,
        ),
    ),
  };
}

/** Lo que la persona puede hacer con una reserva viva: quien la pidió y quien maneja los espacios. */
function bookingActions(b: Booking, day: string, own: boolean, manager: boolean): MobileRow[] {
  if (b.release) return [];
  const [withdraw, cancel, revoke, revokeNote] = tList("T-5207"),
    [, , , , , , , , , note, approve, reject] = tList("T-5197"),
    values = { id: b.id, fecha: day },
    pending = b.status === "PENDING",
    approved = b.status === "APPROVED";
  const decide = (decision: "APPROVED" | "REJECTED", label: string) => ({
    ...action("space.decide", label, { ...values, decision }, [
      field("note", note, "multiline", false),
    ]),
    id: b.id + decision,
  });
  return [
    ...(own && pending ? [action("space.withdraw", withdraw, values)] : []),
    ...(own && approved && b.endsAt > new Date() ? [action("space.cancel", cancel, values)] : []),
    ...(manager && approved
      ? [action("space.revoke", revoke, values, [field("note", revokeNote, "multiline")])]
      : []),
    ...(manager && pending ? [decide("APPROVED", approve), decide("REJECTED", reject)] : []),
  ];
}

function spaceSections(
  actor: Actor,
  day: string,
  catalog: Spaces,
  bookings: Booking[],
): MobileSection[] {
  const { sources, spaces, booked } = catalog,
    manager = !!catalog.manager;
  if (!manager && !sources.length && !bookings.length) return [];
  const [, , , , , , , title, none] = tList("T-5197");
  return [
    ...(manager ? [catalogSection(day, spaces)] : []),
    ...(spaces.length
      ? []
      : [{ id: "empty-catalog", rows: [textRow("empty", tList("T-5196")[7])] }]),
    ...(booked.length
      ? [
          {
            id: "occupied",
            title: tList("T-5202")[0],
            rows: booked.map((s) => textRow(s.id, s.name, period(s))),
          },
        ]
      : []),
    ...requestSection(day, catalog),
    {
      id: "bookings",
      title,
      rows: rowsOr(
        bookings.flatMap((b) => [
          bookingRow(b),
          ...bookingActions(b, day, b.requesterId === actor.personId, manager),
        ]),
        none,
      ),
    },
  ];
}

type Conflict = Awaited<ReturnType<typeof reportedConflictsFor>>[number];

function conflictRow(r: Conflict, day: string): MobileRow {
  const [, , , , , , , prompt, save, pending, resolved] = tList("T-5195"),
    [closed, closedText] = tList("T-5210"),
    seats = tLabels("T-444", APPOINTMENT_KINDS);
  const settled = r.resolvedById ? resolved : closed;
  const resolution =
    r.resolvedAt &&
    (r.resolvedById
      ? dots(
          r.resolvedByName,
          r.resolvedAs === "PRESIDENCY" ? seats.PRESIDENT : seats[r.seat],
          formatDateTime(r.resolvedAt),
          r.resolution,
        )
      : `${closedText} · ${formatDateTime(r.resolvedAt)}`);
  return {
    id: r.id,
    title: `${r.firstTitle} · ${r.secondTitle}`,
    meta: [r.resolvedAt ? settled : pending, seats[r.seat], period(r)].join(" · "),
    detail: lines(`${r.requesterName} · ${r.attempts}`, resolution),
    action:
      !r.resolvedAt && r.canResolve
        ? {
            id: "coordination.resolve",
            label: save,
            values: { id: r.id, fecha: day },
            fields: [field("resolution", prompt, "multiline")],
          }
        : undefined,
  };
}

export async function coordinationScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const requested = parseDayKey(url.searchParams.get("fecha") ?? undefined) ?? todayKey(),
    day = visibleDays("semana", requested)[0] ?? requested,
    id = actor.personId;
  const [pairs, reported, catalog, bookings] = await Promise.all([
    weeklyScheduleConflicts(id, day),
    reportedConflictsFor(id),
    spaceCatalogFor(
      id,
      atHourIn(APP_TIME_ZONE, day, 0),
      atHourIn(APP_TIME_ZONE, addDays(day, 7), 0),
    ),
    spaceBookingsFor(id),
  ]);
  const [title, week, weekOf, show, attempts, send, reports, , , , , noPairs, , noReports] =
    tList("T-5195");
  const seats = tLabels("T-444", APPOINTMENT_KINDS),
    known = new Set(reported.map((r) => r.pairKey)),
    open = pairs.filter((p) => !known.has(p.pairKey));
  return {
    title,
    sections: [
      {
        id: "week",
        title: week,
        rows: [
          action("week", show, { fecha: day }, [field("fecha", weekOf, "date")]),
          ...rowsOr(
            open.map((p) => ({
              ...action("report", send, { fecha: day, pairKey: p.pairKey }, [
                field("attempts", attempts, "multiline"),
              ]),
              title: `${p.firstTitle} · ${p.secondTitle}`,
              detail: `${period(p)} · ${seats[p.seat]}`,
            })),
            noPairs,
          ),
        ],
      },
      {
        id: "reports",
        title: reports,
        rows: rowsOr(
          reported.map((r) => conflictRow(r, day)),
          noReports,
        ),
      },
      ...spaceSections(actor, day, catalog, bookings),
    ],
  };
}
function command(
  run: (actor: CommandActor, v: Record<string, string>) => Promise<unknown>,
): MobileCommand {
  return {
    path,
    async run(actor, v) {
      await run(await actorContext(actor), v);
      for (const route of [path, "/admin/mesa", "/admin/calendario"]) revalidatePath(route);
      const day = parseDayKey(v.fecha);
      return path + (day ? `?fecha=${day}` : "");
    },
  };
}
export const coordinationActions: Record<string, MobileCommand> = {
  "marketing.feedback": {
    path: marketing,
    async run(actor, v) {
      await leaveCreativeFeedbackAs(await actorContext(actor), {
        id: v.id ?? "",
        pieceId: v.piece ?? "",
        body: v.body ?? "",
      });
      revalidatePath(marketing);
      return marketing;
    },
  },
  "coordination.week": {
    path,
    async run(_, v) {
      const day = z.iso.date().parse(v.fecha);
      return `${path}?fecha=${day}`;
    },
  },
  "coordination.report": command((a, v) =>
    reportConflictAs(a, {
      day: v.fecha ?? "",
      pairKey: v.pairKey ?? "",
      attempts: v.attempts ?? "",
    }),
  ),
  "coordination.resolve": command((a, v) => resolveConflictAs(a, v.id ?? "", v.resolution ?? "")),
  "coordination.space.add": command((a, v) => addSpaceAs(a, v.name ?? "")),
  "coordination.space.active": command((a, v) =>
    setSpaceActiveAs(a, v.id ?? "", z.enum(["0", "1"]).parse(v.active) === "1"),
  ),
  "coordination.space.request": command((a, v) => {
    const range = inventoryRange(v.startsAt ?? "", v.endsAt ?? "");
    if (!range) throw new DomainError(t("T-4201"));
    const [kind, id] = (v.source ?? "").split(":");
    return requestSpaceAs(a, {
      id: v.id ?? "",
      spaceId: v.space ?? "",
      sourceKind: z.enum(["COMMITTEE_ASSIGNMENT", "MACROEVENT_APPOINTMENT"]).parse(kind),
      sourceId: id ?? "",
      startsAt: range.start,
      endsAt: range.end,
      purpose: v.purpose ?? "",
    });
  }),
  "coordination.space.decide": command((a, v) =>
    decideSpaceAs(a, v.id ?? "", {
      decision: z.enum(["APPROVED", "REJECTED"]).parse(v.decision),
      note: v.note ?? "",
    }),
  ),
  "coordination.space.withdraw": command((a, v) => withdrawSpaceAs(a, v.id ?? "")),
  "coordination.space.cancel": command((a, v) => cancelSpaceAs(a, v.id ?? "")),
  "coordination.space.revoke": command((a, v) => revokeSpaceAs(a, v.id ?? "", v.note ?? "")),
};
