import { loadOccasionConsole } from "@/app/_reads/occasion-console";
import { canRegisterByHand } from "@/app/admin/ocasiones/[id]/manual-check-in";
import type { Actor } from "@/modules/identity";
import {
  ATTENDANCE_EXTENTS,
  ATTENDANCE_LISTS,
  CHECK_IN_SOURCES,
  CHECK_IN_STATUSES,
  canOpenOccasion,
  canRequestExcuse,
  type OccasionListRow,
  SURVEY_TEXT_MIN,
  surveySummary,
} from "@/modules/participation";
import {
  attendanceCell,
  excuseCell,
  occasionKindLabel,
  occasionPointsText,
  occasionStatusCell,
} from "@/modules/participation/admin";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateRange, formatDateTime } from "@/shared/lib/dates";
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

type Console = Awaited<ReturnType<typeof loadOccasionConsole>>;
type CheckIn = Console["entries"][number]["checkIn"];
type Survey = NonNullable<Awaited<ReturnType<typeof surveySummary>>>;
type Polls = Awaited<ReturnType<typeof occasionLive>>["polls"];

function commandRow(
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
  checkIn: CheckIn,
  decision: "APPROVE" | "REJECT" | "CANCEL",
  label: string,
  name: string | undefined,
  fields?: MobileField[],
): MobileRow {
  const values = { checkInId: checkIn.id, seen: checkIn.status, decision };
  return commandRow(checkIn.occasionId, "decide", label, values, fields, name);
}

function summary(occasion: OccasionListRow): string {
  return dots(
    occasionStatusCell(occasion.status).text,
    occasionKindLabel(occasion),
    formatDateRange(occasion.startsAt, occasion.endsAt),
    occasion.location,
    occasionPointsText(occasion),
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
  return commandRow(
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
        ? commandRow(id, "open", open)
        : textRow("requires", t("T-653")),
    );
  if (status === "OPEN") rows.push(commandRow(id, "close", close));
  if (status !== "CANCELLED")
    rows.push(
      ...(occasion.requireRotatingCode
        ? [commandRow(id, "rotate", rotate), commandRow(id, "disable", disable)]
        : [commandRow(id, "enable", enable)]),
    );
  if (canRegisterByHand(actor, occasion))
    rows.push(link(`${consolePath(id)}/anfitrion`, t("T-607")));
  if (actor.isAdmin && status !== "CANCELLED") rows.push(cancelRow(actor, occasion, cancelling));
  return rows.length ? [{ id: "manage", rows }] : [];
}

function pendingSection(
  id: string,
  { pending, people }: Pick<Console, "pending" | "people">,
): MobileSection[] {
  if (!pending.length) return [];
  const [approve, reject] = tList("T-592");
  return [
    {
      id: "pending",
      title: t("T-591"),
      rows: [
        commandRow(id, "approveAll", t("T-593")),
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
  found: Console["results"],
): MobileSection {
  const [title, register] = tList("T-598");
  const fields = occasion.kind === "ASSEMBLY" ? [attendanceField()] : [];
  return {
    id: "manual",
    title,
    rows: [
      commandRow(occasion.id, "search", t("T-250"), {}, [field("q", t("T-599"))]),
      ...found.map((p) => ({
        ...commandRow(occasion.id, "register", register, { personId: p.id }, fields),
        title: p.fullName.trim(),
      })),
      ...(q && !found.length ? [textRow("empty", t("T-600"))] : []),
    ],
  };
}

function scoresSection({
  scores,
  committeeNames,
}: Pick<Console, "scores" | "committeeNames">): MobileSection {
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
  annullingId: string | null,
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
  if (annullingId !== check.id)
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
      commandRow(id, "pollCreate", create, {}, [
        field("question", question),
        field("options", options, "multiline"),
        field("secret", secret, "checkbox", false),
      ]),
      ...polls
        .filter((p) => p.status !== "CLOSED")
        .map((p) =>
          p.status === "DRAFT"
            ? commandRow(id, "pollOpen", openPoll, { pollId: p.id }, [], p.question)
            : commandRow(id, "pollClose", closePoll, { pollId: p.id }, [], p.question),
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

type Registration = { check: CheckIn; name: string; cells: string[] };

/** Cada registro con las celdas que van en la lista y en la hoja impresa. */
function registrations(entries: Console["entries"]): Registration[] {
  const statuses = tLabels("T-597", CHECK_IN_STATUSES),
    sources = tLabels("T-596", CHECK_IN_SOURCES);
  return entries.map(({ checkIn: check, name = "", committees, excuse }) => ({
    check,
    name,
    cells: [
      committees.join(", "),
      formatDateTime(check.at),
      sources[check.source],
      statuses[check.status],
      attendanceCell(check),
      excuseCell(check, excuse),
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
    status = CHECK_IN_STATUSES.find((s) => s === url.searchParams.get("estado")),
    canRegister = canRegisterByHand(actor, occasion);
  const [live, loaded, survey] = await Promise.all([
    occasionLive(occasion),
    loadOccasionConsole(occasion, { q: canRegister ? q : "", status }),
    occasion.status === "CLOSED" ? surveySummary(id) : null,
  ]);
  const records = registrations(loaded.entries);
  const title = t("T-584", { título: occasion.title }),
    subtitle = summary(occasion),
    columns = [...tList("T-595"), t("T-3577"), t("T-3581")],
    assembly = occasion.kind === "ASSEMBLY",
    annullingId = operation === "anular" ? url.searchParams.get("checkIn") : null;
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
        columns: [...tList("T-595"), t("T-3577"), t("T-3581")],
        rows: records.map((r) => [r.name, ...r.cells]),
      },
    },
    sections: [
      ...managementSection(actor, occasion, operation === "cancelar"),
      ...(actor.isAdmin ? pendingSection(id, loaded) : []),
      ...(canRegister ? [registerSection(occasion, q, loaded.results)] : []),
      ...(occasion.points ? [scoresSection(loaded)] : []),
      filtersSection(id),
      {
        id: "registrations",
        title: `${t("T-594")} · ${records.length}`,
        rows: rowsOr(
          records.flatMap((record) => registrationRows(actor, record, annullingId)),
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
