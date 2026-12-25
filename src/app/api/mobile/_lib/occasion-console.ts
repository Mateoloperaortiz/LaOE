import { listExcuseStates } from "@/modules/crm";
import { type Actor, hasRecentStepUp } from "@/modules/identity";
import {
  ATTENDANCE_EXTENTS,
  ATTENDANCE_LISTS,
  CHECK_IN_SOURCES,
  CHECK_IN_STATUSES,
  canOpenOccasion,
  canRequestExcuse,
  listCheckIns,
  listOccasionScores,
  SURVEY_TEXT_MIN,
  surveySummary,
} from "@/modules/participation";
import {
  attendanceCell,
  excuseCell,
  occasionKindLabel,
  occasionStatusCell,
} from "@/modules/participation/admin";
import {
  getPeopleByIds,
  listAllCommittees,
  listTermCommitteeMembers,
  searchMembersByName,
} from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateRange, formatDateTime } from "@/shared/lib/dates";
import { fieldOccasion } from "./field";
import { link, type MobileField, type MobileRow, type MobileScreen, textRow } from "./model";
import { consolePath } from "./occasion-actions";
import { occasionLive } from "./occasion-live";

const field = (
  name: string,
  label: string,
  type: MobileField["type"] = "text",
  required = true,
): MobileField => ({ name, label, type, required });
export async function occasionConsole(
  actor: Actor,
  id: string,
  url: URL,
): Promise<MobileScreen | null> {
  const occasion = await fieldOccasion(actor, id);
  if (!occasion) return null;
  const path = consolePath(id),
    op = url.searchParams.get("accion"),
    q = url.searchParams.get("q")?.trim().slice(0, 160) ?? "";
  const filter = CHECK_IN_STATUSES.find((s) => s === url.searchParams.get("estado")),
    canRegister = occasion.status === "OPEN" || (actor.isAdmin && occasion.status === "CLOSED");
  const [live, checks, roster, committees, scores, search, excuses, survey] = await Promise.all([
    occasionLive(occasion),
    listCheckIns(id, filter ? [filter] : undefined),
    listTermCommitteeMembers(occasion.termId),
    listAllCommittees(),
    listOccasionScores(id),
    q && canRegister ? searchMembersByName(q) : [],
    listExcuseStates({ occasionId: id }),
    occasion.status === "CLOSED" ? surveySummary(id) : null,
  ]);
  const people = await getPeopleByIds(checks.map((c) => c.personId)),
    excusesById = new Map(excuses.map((e) => [e.personId, e.status]));
  const byId = new Map(committees.map((c) => [c.id, c.name])),
    teams = new Map<string, string[]>();
  for (const r of roster) {
    if (r.leftAt) continue;
    const values = teams.get(r.personId) ?? [];
    values.push(byId.get(r.committeeId) ?? "");
    teams.set(r.personId, values);
  }
  const title = t("T-584", { título: occasion.title }),
    subtitle = [
      occasionStatusCell(occasion.status).text,
      occasionKindLabel(occasion),
      formatDateRange(occasion.startsAt, occasion.endsAt),
      occasion.location,
      occasion.points ? t("T-529", { n: occasion.points }) : t("T-530"),
      occasion.status === "CLOSED" &&
        occasion.closedAt &&
        t("T-612", { fecha: formatDateTime(occasion.closedAt) }),
      occasion.status === "CANCELLED" &&
        t("T-613", {
          fecha: formatDateTime(occasion.updatedAt),
          motivo: occasion.cancelReason ?? "—",
        }),
    ]
      .filter(Boolean)
      .join(" · ");
  const statuses = tLabels("T-597", CHECK_IN_STATUSES),
    sources = tLabels("T-596", CHECK_IN_SOURCES),
    extent = tLabels("T-3578", ATTENDANCE_EXTENTS),
    lists = tLabels("T-3579", ATTENDANCE_LISTS),
    columns = [...tList("T-595"), t("T-3577"), t("T-3581")];
  const rows = checks.map((c) => [
    people.get(c.personId)?.fullName.trim() ?? "",
    teams.get(c.personId)?.join(", ") ?? "",
    formatDateTime(c.at),
    sources[c.source],
    statuses[c.status],
    attendanceCell(c),
    excuseCell(c, excusesById.get(c.personId)),
  ]);
  const screen: MobileScreen = {
    title,
    subtitle,
    links: [{ id: "field", title: tList("T-4909")[0] ?? "", href: "/admin/campo" }],
    logistics: {
      kind: "console",
      id,
      title: occasion.title,
      assembly: occasion.kind === "ASSEMBLY",
      live,
      print: { heading: title, summary: subtitle, columns, rows },
    },
    sections: [],
  };
  function command(
    operation: string,
    label: string,
    values: Record<string, string> = {},
    fields: MobileField[] = [],
    detail?: string,
  ): MobileRow {
    return {
      id: operation + Object.values(values).join("-"),
      title: label,
      detail,
      action: {
        id: "occasion.operate",
        label,
        values: { occasionId: id, operation, ...values },
        fields,
      },
    };
  }
  const [open = "", close = "", cancel = ""] = tList("T-589"),
    [enable = "", rotate = "", disable = ""] = tList("T-588"),
    [approve = "", reject = "", annul = ""] = tList("T-592");
  const management: MobileRow[] = [];
  if (occasion.status === "DRAFT")
    management.push(
      canOpenOccasion(actor, occasion) ? command("open", open) : textRow("requires", t("T-653")),
    );
  if (occasion.status === "OPEN") management.push(command("close", close));
  if (occasion.status !== "CANCELLED")
    management.push(
      ...(occasion.requireRotatingCode
        ? [command("rotate", rotate), command("disable", disable)]
        : [command("enable", enable)]),
    );
  if (canRegister) management.push(link(`${path}/anfitrion`, t("T-607")));
  if (actor.isAdmin && occasion.status !== "CANCELLED") {
    const needStep = occasion.points > 0 && occasion.approvedCount > 0 && !hasRecentStepUp(actor);
    if (op === "cancelar" && !needStep)
      management.push(
        command(
          "cancel",
          t("T-590"),
          {},
          [field("reason", t("T-434"), "multiline")],
          t("T-161", { actividad: occasion.title, n: occasion.approvedCount }),
        ),
      );
    else
      management.push(
        link(
          needStep ? `/app/ajustes/verificar?volver=ocasion-${id}` : `${path}?accion=cancelar`,
          cancel,
        ),
      );
  }
  if (management.length) screen.sections.push({ id: "manage", rows: management });
  const pending = checks.filter((c) => c.status === "PENDING");
  if (actor.isAdmin && pending.length)
    screen.sections.push({
      id: "pending",
      title: t("T-591"),
      rows: [
        command("approveAll", t("T-593")),
        ...pending.flatMap((c) => [
          command(
            "decide",
            approve,
            { checkInId: c.id, seen: c.status, decision: "APPROVE" },
            [],
            people.get(c.personId)?.fullName,
          ),
          command(
            "decide",
            reject,
            { checkInId: c.id, seen: c.status, decision: "REJECT" },
            [],
            people.get(c.personId)?.fullName,
          ),
        ]),
      ],
    });
  if (canRegister) {
    const [label = "", register = ""] = tList("T-598");
    const options: MobileField[] =
      occasion.kind === "ASSEMBLY"
        ? [
            {
              name: "attendanceChoice",
              label: t("T-3577"),
              help: t("T-3587"),
              type: "select",
              options: [
                { value: "FULL", label: extent.FULL },
                ...ATTENDANCE_LISTS.map((l) => ({
                  value: l,
                  label: t("T-3586", { lista: lists[l] }),
                })),
              ],
            },
          ]
        : [];
    screen.sections.push({
      id: "manual",
      title: label,
      rows: [
        command("search", t("T-250"), {}, [field("q", t("T-599"))]),
        ...search.map((p) => ({
          ...command("register", register, { personId: p.id }, options),
          title: p.fullName.trim(),
        })),
        ...(q && !search.length ? [textRow("empty", t("T-600"))] : []),
      ],
    });
  }
  if (occasion.points) {
    const [, present, eligible, rate, smoothedRate] = tList("T-605");
    screen.sections.push({
      id: "scores",
      title: t("T-604"),
      rows: scores.length
        ? scores.map((s) => ({
            id: s.id,
            title: byId.get(s.committeeId) ?? "",
            detail: [
              `${present} · ${s.present}`,
              `${eligible} · ${s.eligible}`,
              `${rate} · ${Math.round(s.rate * 100)} %`,
              `${smoothedRate} · ${Math.round(s.smoothedRate * 100)} %`,
            ].join("\n"),
          }))
        : [textRow("empty", t("T-606"))],
    });
  }
  screen.sections.push({
    id: "filters",
    title: columns[4],
    rows: [
      link(path, tList("T-639")[0] ?? ""),
      ...CHECK_IN_STATUSES.map((s) => link(`${path}?estado=${s}`, statuses[s])),
    ],
  });
  const records: MobileRow[] = [];
  for (const [i, c] of checks.entries()) {
    const values = rows[i] ?? [],
      name = values[0] ?? "";
    records.push({
      id: c.id,
      title: name,
      detail: [
        ...values.slice(1),
        c.attendanceExtent === "PARTIAL" && canRequestExcuse(c) && t("T-3588"),
      ]
        .filter(Boolean)
        .join(" · "),
    });
    if (!actor.isAdmin) continue;
    if (c.status === "REJECTED")
      records.push(
        command(
          "decide",
          approve,
          { checkInId: c.id, seen: c.status, decision: "APPROVE" },
          [],
          name,
        ),
      );
    if (c.status === "APPROVED")
      records.push(
        op === "anular" && url.searchParams.get("checkIn") === c.id
          ? command(
              "decide",
              annul,
              { checkInId: c.id, seen: c.status, decision: "CANCEL" },
              [{ ...field("reason", t("T-434"), "multiline"), help: t("T-609") }],
              name,
            )
          : link(`${path}?accion=anular&checkIn=${c.id}`, annul, name),
      );
  }
  screen.sections.push({
    id: "registrations",
    title: `${t("T-594")} · ${checks.length}`,
    rows: records.length ? records : [textRow("empty", t("T-671"))],
  });
  if (occasion.kind === "ASSEMBLY") {
    const [
      label = "",
      question = "",
      options = "",
      secret = "",
      create = "",
      openPoll = "",
      closePoll = "",
    ] = tList("T-4992");
    screen.sections.push({
      id: "poll-actions",
      title: label,
      rows: [
        command("pollCreate", create, {}, [
          field("question", question),
          field("options", options, "multiline"),
          field("secret", secret, "checkbox", false),
        ]),
        ...live.polls
          .filter((p) => p.status !== "CLOSED")
          .map((p) =>
            command(
              p.status === "DRAFT" ? "pollOpen" : "pollClose",
              p.status === "DRAFT" ? openPoll : closePoll,
              { pollId: p.id },
              [],
              p.question,
            ),
          ),
      ],
    });
  }
  if (occasion.status === "CLOSED") {
    const summary: MobileRow[] = [];
    if (!survey) summary.push(textRow("none", t("T-1166")));
    else {
      summary.push(
        textRow(
          "count",
          survey.formTitle,
          t("T-1162", { respondieron: survey.answered, invitados: survey.invited }),
        ),
      );
      if (!survey.answered) summary.push(textRow("none", t("T-1163")));
      else
        for (const q of survey.questions) {
          const rating = tList("T-1102"),
            bool = tList("T-1058");
          const details = q.distribution.map(
            (d) =>
              `${q.type === "CHECKBOX" ? (d.value === "true" ? bool[0] : bool[1]) : q.type === "RATING" ? [d.value === "1" ? rating[0] : d.value === "5" ? rating[1] : "", d.value].filter(Boolean).join(" ") : d.value} · ${d.count}`,
          );
          if (q.type === "RATING")
            details.unshift(
              q.average === null ? "—" : t("T-1164", { promedio: q.average.toFixed(1) }),
            );
          else if (!details.length)
            details.push(...(q.texts ?? [t("T-1165", { n: SURVEY_TEXT_MIN })]));
          summary.push(textRow(q.key, q.label, details.join("\n")));
        }
    }
    screen.sections.push({ id: "survey", title: t("T-1161"), rows: summary });
  }
  return screen;
}
