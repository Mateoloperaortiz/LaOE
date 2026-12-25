import { canRegisterByHand } from "@/app/admin/ocasiones/[id]/manual-check-in";
import { listExcuseStates } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import {
  ATTENDANCE_EXTENTS,
  ATTENDANCE_LISTS,
  CHECK_IN_SOURCES,
  CHECK_IN_STATUSES,
  canOpenOccasion,
  canRequestExcuse,
  listCheckIns,
  listOccasionScores,
  type OccasionListRow,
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
  personNameOf,
  searchMembersByName,
} from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateRange, formatDateTime } from "@/shared/lib/dates";
import { groupBy } from "@/shared/lib/group-by";
import { fieldOccasion } from "./field";
import {
  dots,
  field,
  link,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  textRow,
} from "./model";
import { cancelStepPath, consolePath } from "./occasion-actions";
import { occasionLive } from "./occasion-live";

type Check = Awaited<ReturnType<typeof listCheckIns>>[number];
type People = Awaited<ReturnType<typeof getPeopleByIds>>;
type Survey = NonNullable<Awaited<ReturnType<typeof surveySummary>>>;
type Polls = Awaited<ReturnType<typeof occasionLive>>["polls"];

function command(
  occasionId: string,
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
    action: { id: "occasion.operate", label, values: { occasionId, operation, ...values }, fields },
  };
}

function decisionRow(
  check: Check,
  decision: "APPROVE" | "REJECT" | "CANCEL",
  label: string,
  name: string | undefined,
  fields?: MobileField[],
): MobileRow {
  const values = { checkInId: check.id, seen: check.status, decision };
  return command(check.occasionId, "decide", label, values, fields, name);
}

function summary(occasion: OccasionListRow): string {
  return dots(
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
  );
}

function cancelRow(actor: Actor, occasion: OccasionListRow, cancelling: boolean): MobileRow {
  const [, , cancel] = tList("T-589");
  const step = cancelStepPath(actor, occasion);
  if (step || !cancelling)
    return link(step ?? `${consolePath(occasion.id)}?accion=cancelar`, cancel);
  return command(
    occasion.id,
    "cancel",
    t("T-590"),
    {},
    [field("reason", t("T-434"), "multiline")],
    t("T-161", { actividad: occasion.title, n: occasion.approvedCount }),
  );
}

function managementSection(
  actor: Actor,
  occasion: OccasionListRow,
  cancelling: boolean,
): MobileSection[] {
  const { id, status } = occasion;
  const [open, close] = tList("T-589"),
    [enable, rotate, disable] = tList("T-588");
  const rows: MobileRow[] = [];
  if (status === "DRAFT")
    rows.push(
      canOpenOccasion(actor, occasion)
        ? command(id, "open", open)
        : textRow("requires", t("T-653")),
    );
  if (status === "OPEN") rows.push(command(id, "close", close));
  if (status !== "CANCELLED")
    rows.push(
      ...(occasion.requireRotatingCode
        ? [command(id, "rotate", rotate), command(id, "disable", disable)]
        : [command(id, "enable", enable)]),
    );
  if (canRegisterByHand(actor, occasion))
    rows.push(link(`${consolePath(id)}/anfitrion`, t("T-607")));
  if (actor.isAdmin && status !== "CANCELLED") rows.push(cancelRow(actor, occasion, cancelling));
  return rows.length ? [{ id: "manage", rows }] : [];
}

function pendingSection(id: string, checks: Check[], people: People): MobileSection[] {
  const pending = checks.filter((c) => c.status === "PENDING");
  if (!pending.length) return [];
  const [approve, reject] = tList("T-592");
  return [
    {
      id: "pending",
      title: t("T-591"),
      rows: [
        command(id, "approveAll", t("T-593")),
        ...pending.flatMap((c) => {
          const name = people.get(c.personId)?.fullName;
          return [decisionRow(c, "APPROVE", approve, name), decisionRow(c, "REJECT", reject, name)];
        }),
      ],
    },
  ];
}

function attendanceField(): MobileField {
  const lists = tLabels("T-3579", ATTENDANCE_LISTS);
  return {
    name: "attendanceChoice",
    label: t("T-3577"),
    help: t("T-3587"),
    type: "select",
    options: [
      { value: "FULL", label: tLabels("T-3578", ATTENDANCE_EXTENTS).FULL },
      ...ATTENDANCE_LISTS.map((l) => ({ value: l, label: t("T-3586", { lista: lists[l] }) })),
    ],
  };
}

function registerSection(
  occasion: OccasionListRow,
  q: string,
  found: Awaited<ReturnType<typeof searchMembersByName>>,
): MobileSection {
  const [title, register] = tList("T-598");
  const fields = occasion.kind === "ASSEMBLY" ? [attendanceField()] : [];
  return {
    id: "manual",
    title,
    rows: [
      command(occasion.id, "search", t("T-250"), {}, [field("q", t("T-599"))]),
      ...found.map((p) => ({
        ...command(occasion.id, "register", register, { personId: p.id }, fields),
        title: p.fullName.trim(),
      })),
      ...(q && !found.length ? [textRow("empty", t("T-600"))] : []),
    ],
  };
}

function scoresSection(
  scores: Awaited<ReturnType<typeof listOccasionScores>>,
  committeeNames: ReadonlyMap<string, string>,
): MobileSection {
  const [, present, eligible, rate, smoothedRate] = tList("T-605");
  return {
    id: "scores",
    title: t("T-604"),
    rows: rowsOr(
      scores.map((s) => ({
        id: s.id,
        title: committeeNames.get(s.committeeId) ?? "",
        detail: [
          `${present} · ${s.present}`,
          `${eligible} · ${s.eligible}`,
          `${rate} · ${Math.round(s.rate * 100)} %`,
          `${smoothedRate} · ${Math.round(s.smoothedRate * 100)} %`,
        ].join("\n"),
      })),
      t("T-606"),
    ),
  };
}

function filtersSection(id: string): MobileSection {
  const statuses = tLabels("T-597", CHECK_IN_STATUSES);
  return {
    id: "filters",
    title: tList("T-595")[4],
    rows: [
      link(consolePath(id), tList("T-639")[0]),
      ...CHECK_IN_STATUSES.map((s) => link(`${consolePath(id)}?estado=${s}`, statuses[s])),
    ],
  };
}

/** La fila del registro y, para ADMIN, la decisión que admite su estado. */
function registrationRows(
  actor: Actor,
  { check, name, cells }: Registration,
  annulling: string | null,
): MobileRow[] {
  const record = {
    id: check.id,
    title: name,
    detail: dots(
      ...cells,
      check.attendanceExtent === "PARTIAL" && canRequestExcuse(check) && t("T-3588"),
    ),
  };
  if (!actor.isAdmin) return [record];
  const [approve, , annul] = tList("T-592");
  if (check.status === "REJECTED") return [record, decisionRow(check, "APPROVE", approve, name)];
  if (check.status !== "APPROVED") return [record];
  if (annulling !== check.id)
    return [
      record,
      link(`${consolePath(check.occasionId)}?accion=anular&checkIn=${check.id}`, annul, name),
    ];
  const reason = { ...field("reason", t("T-434"), "multiline"), help: t("T-609") };
  return [record, decisionRow(check, "CANCEL", annul, name, [reason])];
}

function pollSection(id: string, polls: Polls): MobileSection {
  const [title, question, options, secret, create, openPoll, closePoll] = tList("T-4992");
  return {
    id: "poll-actions",
    title,
    rows: [
      command(id, "pollCreate", create, {}, [
        field("question", question),
        field("options", options, "multiline"),
        field("secret", secret, "checkbox", false),
      ]),
      ...polls
        .filter((p) => p.status !== "CLOSED")
        .map((p) =>
          p.status === "DRAFT"
            ? command(id, "pollOpen", openPoll, { pollId: p.id }, [], p.question)
            : command(id, "pollClose", closePoll, { pollId: p.id }, [], p.question),
        ),
    ],
  };
}

function answerLabel(type: Survey["questions"][number]["type"], value: string): string {
  if (type === "CHECKBOX") {
    const [yes, no] = tList("T-1058");
    return value === "true" ? yes : no;
  }
  if (type !== "RATING") return value;
  const [low, high] = tList("T-1102");
  if (value === "1") return `${low} ${value}`;
  return value === "5" ? `${high} ${value}` : value;
}

function questionLines(question: Survey["questions"][number]): string[] {
  const { type, average, texts } = question;
  const counts = question.distribution.map((d) => `${answerLabel(type, d.value)} · ${d.count}`);
  if (type === "RATING")
    return [average === null ? "—" : t("T-1164", { promedio: average.toFixed(1) }), ...counts];
  return counts.length ? counts : (texts ?? [t("T-1165", { n: SURVEY_TEXT_MIN })]);
}

function surveyRows(survey: Survey | null): MobileRow[] {
  if (!survey) return [textRow("none", t("T-1166"))];
  const count = textRow(
    "count",
    survey.formTitle,
    t("T-1162", { respondieron: survey.answered, invitados: survey.invited }),
  );
  if (!survey.answered) return [count, textRow("none", t("T-1163"))];
  return [
    count,
    ...survey.questions.map((q) => textRow(q.key, q.label, questionLines(q).join("\n"))),
  ];
}

/** Los comités vigentes de cada persona, en el orden de la nómina. */
function committeesByPerson(
  roster: Awaited<ReturnType<typeof listTermCommitteeMembers>>,
  committeeNames: ReadonlyMap<string, string>,
) {
  return groupBy(
    roster.filter((member) => !member.leftAt),
    (member) => member.personId,
    (member) => committeeNames.get(member.committeeId) ?? "",
  );
}

type Registration = { check: Check; name: string; cells: string[] };

/** Cada registro con las celdas que van en la lista y en la hoja impresa. */
function registrations(
  checks: Check[],
  people: People,
  committeesOf: ReadonlyMap<string, string[]>,
  excuses: Awaited<ReturnType<typeof listExcuseStates>>,
): Registration[] {
  const statuses = tLabels("T-597", CHECK_IN_STATUSES),
    sources = tLabels("T-596", CHECK_IN_SOURCES),
    excusesById = new Map(excuses.map((e) => [e.personId, e.status]));
  return checks.map((check) => ({
    check,
    name: personNameOf(people, check.personId),
    cells: [
      committeesOf.get(check.personId)?.join(", ") ?? "",
      formatDateTime(check.at),
      sources[check.source],
      statuses[check.status],
      attendanceCell(check),
      excuseCell(check, excusesById.get(check.personId)),
    ],
  }));
}

export async function occasionConsole(
  actor: Actor,
  id: string,
  url: URL,
): Promise<MobileScreen | null> {
  const occasion = await fieldOccasion(actor, id);
  if (!occasion) return null;
  const operation = url.searchParams.get("accion"),
    q = url.searchParams.get("q")?.trim().slice(0, 160) ?? "",
    filter = CHECK_IN_STATUSES.find((s) => s === url.searchParams.get("estado")),
    registers = canRegisterByHand(actor, occasion);
  const [live, checks, roster, committees, scores, found, excuses, survey] = await Promise.all([
    occasionLive(occasion),
    listCheckIns(id, filter ? [filter] : undefined),
    listTermCommitteeMembers(occasion.termId),
    listAllCommittees(),
    listOccasionScores(id),
    q && registers ? searchMembersByName(q) : [],
    listExcuseStates({ occasionId: id }),
    occasion.status === "CLOSED" ? surveySummary(id) : null,
  ]);
  const people = await getPeopleByIds(checks.map((c) => c.personId));
  const committeeNames = new Map(committees.map((c) => [c.id, c.name])),
    committeesOf = committeesByPerson(roster, committeeNames),
    records = registrations(checks, people, committeesOf, excuses);
  const title = t("T-584", { título: occasion.title }),
    subtitle = summary(occasion),
    columns = [...tList("T-595"), t("T-3577"), t("T-3581")],
    assembly = occasion.kind === "ASSEMBLY",
    annulling = operation === "anular" ? url.searchParams.get("checkIn") : null;
  return {
    title,
    subtitle,
    links: [{ id: "field", title: tList("T-4909")[0], href: "/admin/campo" }],
    logistics: {
      kind: "console",
      id,
      title: occasion.title,
      assembly,
      live,
      print: {
        heading: title,
        summary: subtitle,
        columns,
        rows: records.map((r) => [r.name, ...r.cells]),
      },
    },
    sections: [
      ...managementSection(actor, occasion, operation === "cancelar"),
      ...(actor.isAdmin ? pendingSection(id, checks, people) : []),
      ...(registers ? [registerSection(occasion, q, found)] : []),
      ...(occasion.points ? [scoresSection(scores, committeeNames)] : []),
      filtersSection(id),
      {
        id: "registrations",
        title: `${t("T-594")} · ${checks.length}`,
        rows: rowsOr(
          records.flatMap((record) => registrationRows(actor, record, annulling)),
          t("T-671"),
        ),
      },
      ...(assembly ? [pollSection(id, live.polls)] : []),
      ...(occasion.status === "CLOSED"
        ? [{ id: "survey", title: t("T-1161"), rows: surveyRows(survey) }]
        : []),
    ],
  };
}
