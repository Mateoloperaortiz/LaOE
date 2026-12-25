import { createId } from "@paralleldrive/cuid2";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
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
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  textRow,
} from "./model";

const path = "/app/coordinacion",
  marketing = "/app/mercadeo";
const stringField = (
  name: string,
  label: string,
  type: MobileField["type"] = "text",
  required = true,
): MobileField => ({ name, label, type, required });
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
              meta: [
                position.replace("{n}", String(p.position)),
                p.publishedAt ? formatDateTime(p.publishedAt) : null,
              ]
                .filter(Boolean)
                .join(" · "),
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
                      fields: [stringField("body", prompt, "multiline")],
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
type Bookings = Awaited<ReturnType<typeof spaceBookingsFor>>;
function spaceSections(
  actor: Actor,
  day: string,
  catalog: Spaces,
  bookings: Bookings,
): MobileSection[] {
  if (!catalog.manager && !catalog.sources.length && !bookings.length) return [];
  const [title, name, add, retire, restore, available, retired, empty] = tList("T-5196");
  const [
    requestTitle,
    space,
    logistics,
    starts,
    ends,
    purpose,
    send,
    bookingsTitle,
    none,
    note,
    approve,
    reject,
  ] = tList("T-5197");
  const [withdraw, cancel, revoke, revokeNote] = tList("T-5207"),
    releases = tLabels("T-5206", SPACE_BOOKING_RELEASES),
    seats = tLabels("T-444", APPOINTMENT_KINDS);
  const sections: MobileSection[] = [];
  if (catalog.manager) {
    sections.push({
      id: "catalog",
      title,
      rows: [
        action("space.add", add, { fecha: day }, [stringField("name", name)]),
        ...catalog.spaces.map((s) => ({
          ...action("space.active", s.active ? retire : restore, {
            id: s.id,
            active: s.active ? "0" : "1",
            fecha: day,
          }),
          title: s.name,
          meta: s.active ? available : retired,
        })),
      ],
    });
  }
  if (!catalog.spaces.length)
    sections.push({ id: "empty-catalog", rows: [textRow("empty", empty)] });
  if (catalog.booked.length)
    sections.push({
      id: "occupied",
      title: tList("T-5202")[0],
      rows: catalog.booked.map((s) =>
        textRow(s.id, s.name, `${formatDateTime(s.startsAt)} – ${formatDateTime(s.endsAt)}`),
      ),
    });
  const offered = catalog.spaces.filter((s) => s.active);
  if (catalog.sources.length && offered.length)
    sections.push({
      id: "request",
      title: requestTitle,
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
            options: catalog.sources.map((s) => ({ value: `${s.kind}:${s.id}`, label: s.label })),
          },
          stringField("startsAt", starts, "datetime"),
          stringField("endsAt", ends, "datetime"),
          stringField("purpose", purpose, "multiline"),
        ]),
      ],
    });
  sections.push({
    id: "bookings",
    title: bookingsTitle,
    rows: bookings.length
      ? bookings.flatMap((b) => {
          const values = { id: b.id, fecha: day };
          const rows: MobileRow[] = [
            {
              id: b.id,
              title: `${b.name} · ${b.release ? releases[b.release] : boardApprovalLabel(b.status)}`,
              meta: `${b.scopeLabel} · ${b.requesterName}`,
              detail: [
                `${formatDateTime(b.startsAt)} – ${formatDateTime(b.endsAt)}`,
                b.purpose,
                b.decidedAt
                  ? [
                      b.decidedByName,
                      b.decidedAs === "PRESIDENCY" ? seats.PRESIDENT : seats.VP_ADMIN,
                      formatDateTime(b.decidedAt),
                      b.decisionNote,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : null,
                b.releasedAt && b.release
                  ? [
                      releases[b.release],
                      b.releasedByName,
                      b.release === "REVOKED"
                        ? b.releasedAs === "PRESIDENCY"
                          ? seats.PRESIDENT
                          : seats.VP_ADMIN
                        : null,
                      formatDateTime(b.releasedAt),
                      b.releaseNote,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : null,
              ]
                .filter(Boolean)
                .join("\n"),
            },
          ];
          if (!b.release) {
            if (b.requesterId === actor.personId) {
              if (b.status === "PENDING") rows.push(action("space.withdraw", withdraw, values));
              else if (b.status === "APPROVED" && b.endsAt > new Date())
                rows.push(action("space.cancel", cancel, values));
            }
            if (catalog.manager) {
              if (b.status === "APPROVED")
                rows.push(
                  action("space.revoke", revoke, values, [
                    stringField("note", revokeNote, "multiline"),
                  ]),
                );
              if (b.status === "PENDING")
                for (const [decision, label] of [
                  ["APPROVED", approve],
                  ["REJECTED", reject],
                ] as const)
                  rows.push({
                    ...action("space.decide", label, { ...values, decision }, [
                      stringField("note", note, "multiline", false),
                    ]),
                    id: b.id + decision,
                  });
            }
          }
          return rows;
        })
      : [textRow("empty", none)],
  });
  return sections;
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
  const [
    title,
    week,
    weekOf,
    show,
    attempts,
    send,
    reports,
    prompt,
    save,
    pending,
    resolved,
    noPairs,
    ,
    noReports,
  ] = tList("T-5195");
  const [closed, closedText] = tList("T-5210"),
    seats = tLabels("T-444", APPOINTMENT_KINDS),
    known = new Set(reported.map((r) => r.pairKey)),
    open = pairs.filter((p) => !known.has(p.pairKey));
  return {
    title,
    sections: [
      {
        id: "week",
        title: week,
        rows: [
          action("week", show, { fecha: day }, [stringField("fecha", weekOf, "date")]),
          ...(open.length
            ? open.map((p) => ({
                ...action("report", send, { fecha: day, pairKey: p.pairKey }, [
                  stringField("attempts", attempts, "multiline"),
                ]),
                title: `${p.firstTitle} · ${p.secondTitle}`,
                detail:
                  formatDateTime(p.startsAt) +
                  " – " +
                  formatDateTime(p.endsAt) +
                  " · " +
                  seats[p.seat],
              }))
            : [textRow("empty", noPairs)]),
        ],
      },
      {
        id: "reports",
        title: reports,
        rows: reported.length
          ? reported.map((r) => ({
              id: r.id,
              title: `${r.firstTitle} · ${r.secondTitle}`,
              meta: [
                !r.resolvedAt ? pending : r.resolvedById ? resolved : closed,
                seats[r.seat],
                `${formatDateTime(r.startsAt)} – ${formatDateTime(r.endsAt)}`,
              ].join(" · "),
              detail: [
                `${r.requesterName} · ${r.attempts}`,
                r.resolvedAt
                  ? r.resolvedById
                    ? [
                        r.resolvedByName,
                        r.resolvedAs === "PRESIDENCY" ? seats.PRESIDENT : seats[r.seat],
                        formatDateTime(r.resolvedAt),
                        r.resolution,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : `${closedText} · ${formatDateTime(r.resolvedAt)}`
                  : null,
              ]
                .filter(Boolean)
                .join("\n"),
              action:
                !r.resolvedAt && r.canResolve
                  ? {
                      id: "coordination.resolve",
                      label: save,
                      values: { id: r.id, fecha: day },
                      fields: [stringField("resolution", prompt, "multiline")],
                    }
                  : undefined,
            }))
          : [textRow("empty", noReports)],
      },
      ...spaceSections(actor, day, catalog, bookings),
    ],
  };
}
type CommandContext = Awaited<ReturnType<typeof actorContext>>;
function command(
  run: (actor: CommandContext, v: Record<string, string>) => Promise<unknown>,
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
