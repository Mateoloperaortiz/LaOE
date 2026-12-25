import { createId } from "@paralleldrive/cuid2";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { parseDayKey } from "@/app/_lib/calendar-grid";
import { inventoryRange } from "@/app/_lib/inventory-range";
import { bookingActions, loadConflicts, loadSpaces, weekStart } from "@/app/_reads/coordination";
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
  withdrawSpaceAs,
} from "@/modules/inventory";
import {
  reportConflictAs,
  type reportedConflictsFor,
  resolveConflictAs,
} from "@/modules/participation";
import { boardApprovalLabel, boardSeatLabel } from "@/modules/people";
import { namedOptions } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { commandAt } from "./commands";
import {
  actionRow,
  dots,
  emptySection,
  field,
  filledSection,
  lines,
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  selectField,
  textRow,
} from "./model";

const path = "/app/coordinacion";
const marketingPath = "/app/mercadeo";
function action(
  id: string,
  label: string,
  values: Record<string, string>,
  fields?: MobileField[],
): MobileRow {
  return actionRow(`${id}-${values.id ?? values.pairKey ?? label}`, label, {
    id: `coordination.${id}`,
    label,
    values,
    ...(fields ? { fields } : {}),
  });
}
export async function marketingScreen(actor: Actor): Promise<MobileScreen> {
  const { pieces, canComment } = await creativeMentoringFor(actor.personId);
  const [title, , , notes, submit, empty] = tList("T-5186");
  const [position, prompt] = tList("T-5188");
  return {
    title,
    sections: pieces.length
      ? pieces.map((piece) => ({
          id: piece.id,
          title: piece.title,
          rows: [
            {
              ...link(`/api/piezas/${piece.id}`, piece.fileName, piece.directorName),
              meta: dots(
                position.replace("{n}", String(piece.position)),
                piece.publishedAt && formatDateTime(piece.publishedAt),
              ),
            },
            ...piece.notes.map((note) => ({
              id: note.id,
              title: note.author ?? notes,
              detail: note.body,
              meta: formatDateTime(note.createdAt),
            })),
            ...(canComment
              ? [
                  actionRow("feedback", notes, {
                    id: "marketing.feedback",
                    label: submit,
                    values: { id: createId(), piece: piece.id },
                    fields: [field("body", prompt, "multiline")],
                  }),
                ]
              : []),
          ],
        }))
      : [emptySection(empty)],
  };
}
type Spaces = Awaited<ReturnType<typeof loadSpaces>>;
type Booking = Spaces["bookings"][number];

const period = (range: { startsAt: Date; endsAt: Date }) =>
  `${formatDateTime(range.startsAt)} – ${formatDateTime(range.endsAt)}`;

function catalogSection(weekStart: string, spaces: Spaces["spaces"]): MobileSection {
  const [title, name, add, retire, restore, available, retired] = tList("T-5196");
  return {
    id: "catalog",
    title,
    rows: [
      action("space.add", add, { fecha: weekStart }, [field("name", name)]),
      ...spaces.map((s) => ({
        ...action("space.active", s.active ? retire : restore, {
          id: s.id,
          active: s.active ? "0" : "1",
          fecha: weekStart,
        }),
        title: s.name,
        meta: s.active ? available : retired,
      })),
    ],
  };
}

function requestSection(day: string, { offered, sources }: Spaces): MobileSection[] {
  if (!sources.length || !offered.length) return [];
  const [title, space, logistics, starts, ends, purpose, send] = tList("T-5197");
  return [
    {
      id: "request",
      title,
      rows: [
        action("space.request", send, { id: createId(), fecha: day }, [
          selectField("space", space, namedOptions(offered)),
          selectField(
            "source",
            logistics,
            sources.map((s) => ({ value: `${s.kind}:${s.id}`, label: s.label })),
          ),
          field("startsAt", starts, "datetime"),
          field("endsAt", ends, "datetime"),
          field("purpose", purpose, "multiline"),
        ]),
      ],
    },
  ];
}

function bookingRow(booking: Booking): MobileRow {
  const releases = tLabels("T-5206", SPACE_BOOKING_RELEASES);
  return {
    id: booking.id,
    title: `${booking.name} · ${booking.release ? releases[booking.release] : boardApprovalLabel(booking.status)}`,
    meta: `${booking.scopeLabel} · ${booking.requesterName}`,
    detail: lines(
      period(booking),
      booking.purpose,
      booking.decidedAt &&
        dots(
          booking.decidedByName,
          boardSeatLabel("VP_ADMIN", booking.decidedAs),
          formatDateTime(booking.decidedAt),
          booking.decisionNote,
        ),
      booking.releasedAt &&
        booking.release &&
        dots(
          releases[booking.release],
          booking.releasedByName,
          booking.release === "REVOKED" && boardSeatLabel("VP_ADMIN", booking.releasedAs),
          formatDateTime(booking.releasedAt),
          booking.releaseNote,
        ),
    ),
  };
}

function bookingActionRows(
  booking: Booking,
  day: string,
  actor: Actor,
  manager: boolean,
): MobileRow[] {
  const can = bookingActions(booking, actor.personId, manager);
  const [withdraw, cancel, revoke, revokeNote] = tList("T-5207");
  const [, , , , , , , , , note, approve, reject] = tList("T-5197");
  const values = { id: booking.id, fecha: day };
  const decide = (decision: "APPROVED" | "REJECTED", label: string) => ({
    ...action("space.decide", label, { ...values, decision }, [
      field("note", note, "multiline", false),
    ]),
    id: booking.id + decision,
  });
  return [
    ...(can.withdraw ? [action("space.withdraw", withdraw, values)] : []),
    ...(can.cancel ? [action("space.cancel", cancel, values)] : []),
    ...(can.revoke
      ? [action("space.revoke", revoke, values, [field("note", revokeNote, "multiline")])]
      : []),
    ...(can.decide ? [decide("APPROVED", approve), decide("REJECTED", reject)] : []),
  ];
}

function spaceSections(actor: Actor, day: string, loaded: Spaces): MobileSection[] {
  const { spaces, booked, bookings, manager, empty } = loaded;
  if (empty) return [];
  const [, , , , , , , title, none] = tList("T-5197");
  return [
    ...(manager ? [catalogSection(day, spaces)] : []),
    ...(spaces.length
      ? []
      : [{ id: "empty-catalog", rows: [textRow("empty", tList("T-5196")[7])] }]),
    ...filledSection(
      "occupied",
      tList("T-5202")[0],
      booked.map((space) => textRow(space.id, space.name, period(space))),
    ),
    ...requestSection(day, loaded),
    {
      id: "bookings",
      title,
      rows: rowsOr(
        bookings.flatMap((booking) => [
          bookingRow(booking),
          ...bookingActionRows(booking, day, actor, manager),
        ]),
        none,
      ),
    },
  ];
}

type Conflict = Awaited<ReturnType<typeof reportedConflictsFor>>[number];

function conflictRow(conflict: Conflict, weekStart: string): MobileRow {
  const [, , , , , , , prompt, save, pending, resolved] = tList("T-5195");
  const [closed, closedText] = tList("T-5210");
  const settled = conflict.resolvedById ? resolved : closed;
  const resolution =
    conflict.resolvedAt &&
    (conflict.resolvedById
      ? dots(
          conflict.resolvedByName,
          boardSeatLabel(conflict.seat, conflict.resolvedAs),
          formatDateTime(conflict.resolvedAt),
          conflict.resolution,
        )
      : `${closedText} · ${formatDateTime(conflict.resolvedAt)}`);
  return {
    id: conflict.id,
    title: `${conflict.firstTitle} · ${conflict.secondTitle}`,
    meta: [
      conflict.resolvedAt ? settled : pending,
      boardSeatLabel(conflict.seat),
      period(conflict),
    ].join(" · "),
    detail: lines(`${conflict.requesterName} · ${conflict.attempts}`, resolution),
    action:
      !conflict.resolvedAt && conflict.canResolve
        ? {
            id: "coordination.resolve",
            label: save,
            values: { id: conflict.id, fecha: weekStart },
            fields: [field("resolution", prompt, "multiline")],
          }
        : undefined,
  };
}

export async function coordinationScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const day = weekStart(url.searchParams.get("fecha"));
  const [{ open, reported }, spaces] = await Promise.all([
    loadConflicts(actor.personId, day),
    loadSpaces(actor.personId, day),
  ]);
  const [title, week, weekOf, show, attempts, send, reports, , , , , noPairs, , noReports] =
    tList("T-5195");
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
              detail: `${period(p)} · ${boardSeatLabel(p.seat)}`,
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
      ...spaceSections(actor, day, spaces),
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
  "marketing.feedback": commandAt(marketingPath, async (who, v) => {
    await leaveCreativeFeedbackAs(who, {
      id: v.id ?? "",
      pieceId: v.piece ?? "",
      body: v.body ?? "",
    });
    revalidatePath(marketingPath);
  }),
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
