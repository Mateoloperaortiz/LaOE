import { noticeText } from "@/app/app/_ui/avisos";
import { STOP_STATES, stopState } from "@/app/app/permanencia/_ui/route-stops";
import { SEMESTER_CARDS, semesterCards } from "@/app/app/semestre/semester-cards";
import { getOnboarding, listInteractions } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { ASSEMBLY_KINDS, semesterSummaryFor } from "@/modules/participation";
import {
  getPeopleByIds,
  listCommitteeMembershipsByTerm,
  listCommitteesByIds,
  listSanctionsForPerson,
  sanctionStateFor,
} from "@/modules/people";
import {
  type CriterionResult,
  getPersonPermanence,
  mandatoryCounts,
  resultEvaluatorIds,
  WORK_GROUP_KINDS,
} from "@/modules/permanence";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime, formatDay } from "@/shared/lib/dates";
import {
  emptySection,
  filledSection,
  link,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  termsSection,
  textRow,
} from "./model";

export async function semesterScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const terms = await listAllTerms(),
    selected = url.searchParams.get("semestre");
  const closed = terms
    .filter((item) => item.permanenceClosedAt)
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const term = terms.find((item) => item.code === selected) ?? closed[0];
  const [title, , open, empty] = tList("T-4961");
  if (!term?.permanenceClosedAt) return { title, subtitle: term ? open : empty, sections: [] };
  const [summary, history] = await Promise.all([
    semesterSummaryFor(actor.personId, term.id),
    listCommitteeMembershipsByTerm(actor.personId),
  ]);
  const groups = history.find((by) => by.termId === term.id)?.items ?? [],
    labels = tLabels("T-4962", SEMESTER_CARDS);
  return {
    title,
    eyebrow: term.code,
    subtitle: t("T-4961", { término: term.code }).split(" · ")[1],
    sections: [
      {
        id: "summary",
        style: "feature",
        rows: semesterCards(summary).map((card) =>
          textRow(card.key, String(card.value), labels[card.key]),
        ),
      },
      ...filledSection(
        "committees",
        t("T-4963"),
        groups.map((g) =>
          textRow(
            g.id,
            g.roles.length
              ? t("T-4950", {
                  cargo: g.roles.map((r) => r.roleLabel).join(" y "),
                  comité: g.committeeName,
                })
              : t("T-4949", { comité: g.committeeName }),
          ),
        ),
      ),
      ...termsSection(
        "terms",
        closed,
        ({ code }) => `/app/semestre?semestre=${encodeURIComponent(code)}`,
      ),
    ],
  };
}

type Names = ReadonlyMap<string, string>;
type Permanence = NonNullable<Awaited<ReturnType<typeof getPersonPermanence>>>;
type Result = NonNullable<Permanence["result"]>;
type Detail = CriterionResult["detail"];
type Group = Extract<Detail, { type: "GROUP_EVALUATED" }>["groups"][number];

function attendanceLine(
  d: Extract<Detail, { type: "CHECKIN_COUNT" | "CHECKIN_THRESHOLD" }>,
  closed: boolean,
): string {
  const pending = d.opportunities ?? d.upcoming.length,
    first = d.upcoming[0];
  return !closed && pending > 0 && first
    ? t("T-684", { n: d.attended, m: pending, fecha: formatDate(new Date(first.startsAt)) })
    : t("T-685", { n: d.attended });
}

function groupLines(group: Group, people: Names): string[] {
  const evaluations = tLabels("T-750", ["PENDING", "GOOD", "INSUFFICIENT"] as const),
    kinds = tLabels("T-725", WORK_GROUP_KINDS);
  const evaluators = group.evaluatorIds.map((id) => people.get(id)).filter(Boolean);
  return [
    t("T-689", { grupo: group.name, evaluacion: evaluations[group.evaluation] }),
    ...(group.equivalentKind ? [t("T-2617", { tipo: kinds[group.equivalentKind] })] : []),
    ...(group.evaluation === "PENDING"
      ? [t("T-123", { evaluador: evaluators.join(", ") || "GH" })]
      : []),
  ];
}

function groupsLines(groups: Group[], people: Names): string[] {
  return groups.length ? groups.flatMap((g) => groupLines(g, people)) : [t("T-688")];
}

function criterionLines(c: CriterionResult, closed: boolean, people: Names): string[] {
  const d = c.detail;
  switch (d.type) {
    case "CHECKIN_COUNT":
      return [attendanceLine(d, closed)];
    case "CHECKIN_THRESHOLD":
      return [t("T-686", { n: d.attended, minimo: d.minCount }), attendanceLine(d, closed)];
    case "CHECKIN_RATE":
      return [
        t("T-687", { n: d.attended, m: d.held, tasa: Math.round(d.rate * 100), k: d.future }),
      ];
    case "GROUP_EVALUATED":
      return groupsLines(d.groups, people);
    case "COMPOSITE":
      return [
        ...(d.eitherEvidence ? [t("T-4859")] : []),
        t("T-686", { n: d.attended, minimo: d.minCount }),
        ...groupsLines(d.group ? [d.group] : [], people),
      ];
    case "LEADER_SCORE":
      return [
        d.value === null ? t("T-691") : t("T-690", { valor: d.value, peso: c.weight }),
        ...(d.note ? [d.note] : []),
      ];
    case "MANUAL":
      return [d.credited === null ? t("T-693") : t("T-692", { valor: d.credited, peso: c.weight })];
  }
}

function criterionRow(c: CriterionResult, closed: boolean, people: Names): MobileRow {
  const states = tLabels("T-4943", STOP_STATES);
  const bonuses = (c.bonusBreakdown?.grants ?? []).map(({ value, applied, reason }) => {
    const text = t(applied === value ? "T-4876" : "T-4878", { n: value, aplicado: applied });
    return `${text} · ${reason}`;
  });
  return {
    id: c.ruleId,
    title: c.label,
    detail: [
      ...criterionLines(c, closed, people),
      ...(!closed && c.remaining > 0 ? [t("T-683", { n: c.remaining })] : []),
      ...bonuses,
    ].join("\n"),
    meta: `${states[stopState(c)]} · ${t("T-682", { logrado: c.achieved, peso: c.weight })}`,
  };
}

function standingCode(r: Result["results"][number], closed: boolean) {
  if (closed && r.finalState === "CUMPLE") return "T-117";
  if (closed) return r.finalState === "PRUEBA" ? "T-118" : "T-119";
  if (r.total >= r.threshold) return "T-681";
  if (r.state === "EN_CAMINO") return "T-114";
  return r.state === "EN_RIESGO" ? "T-115" : "T-116";
}

function resultSections(
  result: Result | null | undefined,
  closed: boolean,
  committees: Names,
  people: Names,
): MobileSection[] {
  if (!result) return [emptySection(t("T-548"))];
  if (!result.evaluated) {
    const statuses = tLabels("T-381", ["ACTIVE", "ON_LEAVE", "HONORARY", "INACTIVE"] as const);
    const status = t("T-680", { estado: statuses[result.status] });
    return [{ id: "status", rows: [textRow("status", status)] }];
  }
  const { attended, total } = mandatoryCounts(result.mandatory),
    assemblies = tLabels("T-546", ASSEMBLY_KINDS);
  return [
    ...result.results.map((r) => {
      const committeeName = committees.get(r.committeeId) ?? "";
      return {
        id: r.committeeId,
        title: t("T-113", { comité: committeeName, n: Math.round(r.total) }),
        rows: [
          textRow(
            "threshold",
            t(standingCode(r, closed), {
              n: Math.round(r.remaining),
              umbral: r.threshold,
              comité: committeeName,
            }),
            t("T-705", { g: result.generalTotal, comité: committeeName, c: r.committeeTotal }),
          ),
          ...r.criteria.map((c) => criterionRow(c, closed, people)),
        ],
      };
    }),
    {
      id: "general",
      title: t("T-120"),
      rows: rowsOr(
        result.general.map((c) => criterionRow(c, closed, people)),
        t("T-678"),
      ),
    },
    {
      id: "mandatory",
      title: t("T-544"),
      rows: [
        textRow("count", t("T-124", { n: attended, total })),
        ...result.mandatory.lost.map((kind) =>
          textRow(kind, t("T-694", { asamblea: assemblies[kind] })),
        ),
      ],
    },
  ];
}

function sanctionsSection(
  sanctions: Awaited<ReturnType<typeof listSanctionsForPerson>>,
): MobileSection[] {
  if (!sanctions.length) return [];
  const live = sanctions
    .filter((s) => s.state === "LIVE")
    .map((s) =>
      textRow(
        s.id,
        t("T-2236", {
          tipo: s.kindLabel,
          fecha: formatDay(s.occurredOn),
          causal: s.cause,
          vence: formatDay(s.expiresOn),
        }),
      ),
    );
  return [{ id: "sanctions", title: t("T-2235"), rows: rowsOr(live, t("T-2245")) }];
}

/** Los avisos vivos y, si la hay, la suspensión de derechos. */
function alertRows(
  actor: Actor,
  notices: Permanence["notices"],
  suspendedUntil: string | null,
  committees: Names,
): MobileRow[] {
  const live =
    actor.membershipStatus === "ON_LEAVE" ? [] : notices.filter((n) => n.kind !== "TERM_CLOSED");
  return [
    ...live.map((n, i) => textRow(`notice-${i}`, noticeText(n, committees))),
    ...(suspendedUntil
      ? [textRow("rights", t("T-2237", { fecha: formatDay(suspendedUntil) }))]
      : []),
  ];
}

function onboardingSection(steps: Awaited<ReturnType<typeof getOnboarding>>): MobileSection[] {
  const pending = steps.filter((s) => !s.doneAt).map((s) => textRow(s.key, s.label));
  if (!pending.length) return [];
  const rows = [...pending, link("/app", tList("T-061")[0])];
  return [{ id: "onboarding", title: t("T-066"), rows }];
}

export async function permanenceScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const [terms, current] = await Promise.all([listAllTerms(), getCurrentTerm()]);
  const term = terms.find((item) => item.id === url.searchParams.get("semestre")) ?? current;
  const title = t("T-110");
  if (!term) return { title, subtitle: t("T-548"), sections: [] };
  const view = await getPersonPermanence(actor.personId, term),
    result = view?.result,
    results = result?.results ?? [];
  const [committees, people, onboarding, history, sanctions, state] = await Promise.all([
    listCommitteesByIds(results.map((r) => r.committeeId)),
    getPeopleByIds(result ? resultEvaluatorIds(result) : []),
    result?.isNew && term.id === current?.id ? getOnboarding(actor.personId, term.id) : null,
    listInteractions(actor.personId, "PERMANENCE", 30),
    listSanctionsForPerson(actor.personId),
    sanctionStateFor(actor.personId),
  ]);
  const committeeNames = new Map(committees.map((c) => [c.id, c.name])),
    names = new Map([...people.values()].map((p) => [p.id, p.fullName]));
  const closed = term.permanenceClosedAt !== null;
  const alerts = alertRows(actor, view?.notices ?? [], state.suspendedUntil, committeeNames);
  const sections: MobileSection[] = [
    {
      id: "terms",
      title: t("T-550"),
      rows: terms.map((v) => link(`/app/permanencia?semestre=${v.id}`, v.code)),
    },
    ...(alerts.length ? [{ id: "notices", rows: alerts }] : []),
    ...sanctionsSection(sanctions),
    ...onboardingSection(onboarding ?? []),
    ...resultSections(result, closed, committeeNames, names),
    ...filledSection(
      "history",
      t("T-697"),
      history.map((h) => textRow(h.id, h.summary, formatDateTime(h.occurredAt))),
    ),
  ];
  if (view?.computedAt)
    sections.push({
      id: "computed",
      rows: [textRow("when", t("T-796", { fecha: formatDateTime(view.computedAt) }))],
    });
  return {
    title,
    eyebrow: closed ? t("T-698", { término: term.code }) : term.code,
    subtitle: closed
      ? undefined
      : t("T-111", { umbral: Math.max(60, ...results.map((r) => r.threshold)) }),
    sections,
  };
}
