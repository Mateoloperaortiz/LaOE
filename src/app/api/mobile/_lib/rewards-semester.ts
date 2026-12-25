import { loadPermanence } from "@/app/_reads/permanence";
import { loadSemester } from "@/app/_reads/semester";
import { noticeText } from "@/app/app/_ui/notices";
import { STOP_STATES, stopState } from "@/app/app/permanencia/_ui/route-stops";
import { SEMESTER_CARDS } from "@/app/app/semestre/semester-cards";
import type { Actor } from "@/modules/identity";
import { ASSEMBLY_KINDS } from "@/modules/participation";
import { membershipTitle } from "@/modules/people";
import { type CriterionResult, type GroupStanding, mandatoryCounts } from "@/modules/permanence";
import {
  groupTexts,
  progressText,
  stateText,
} from "@/modules/permanence/components/criterion-text";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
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
  const selected = url.searchParams.get("semestre");
  const { term, closed, summary } = await loadSemester(actor.personId, selected);
  const [title, , open, empty] = tList("T-4961");
  if (!term || !summary) return { title, subtitle: term ? open : empty, sections: [] };
  const labels = tLabels("T-4962", SEMESTER_CARDS);
  return {
    title,
    eyebrow: term.code,
    subtitle: t("T-4961", { término: term.code }).split(" · ")[1],
    sections: [
      {
        id: "summary",
        style: "feature",
        rows: summary.cards.map((card) => textRow(card.key, String(card.value), labels[card.key])),
      },
      ...filledSection(
        "committees",
        t("T-4963"),
        summary.committees.map((item) => textRow(item.id, membershipTitle(item))),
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
type Permanence = NonNullable<Awaited<ReturnType<typeof loadPermanence>>>;
type Result = NonNullable<Permanence["view"]>["result"];

function groupsLines(groups: GroupStanding[], people: Names): string[] {
  return groups.length ? groups.flatMap((g) => groupTexts(g, people)) : [t("T-688")];
}

function criterionLines(criterion: CriterionResult, closed: boolean, people: Names): string[] {
  const detail = criterion.detail;
  switch (detail.type) {
    case "GROUP_EVALUATED":
      return groupsLines(detail.groups, people);
    case "COMPOSITE":
      return [
        ...(detail.eitherEvidence ? [t("T-4859")] : []),
        t("T-686", { n: detail.attended, minimo: detail.minCount }),
        ...groupsLines(detail.group ? [detail.group] : [], people),
      ];
    case "CHECKIN_THRESHOLD":
      return [
        t("T-686", { n: detail.attended, minimo: detail.minCount }),
        progressText(detail, criterion.weight, closed),
      ];
    case "LEADER_SCORE":
      return [
        progressText(detail, criterion.weight, closed),
        ...(detail.note ? [detail.note] : []),
      ];
    default:
      return [progressText(detail, criterion.weight, closed)];
  }
}

function criterionRow(criterion: CriterionResult, closed: boolean, people: Names): MobileRow {
  const states = tLabels("T-4943", STOP_STATES);
  const bonuses = (criterion.bonusBreakdown?.grants ?? []).map(({ value, applied, reason }) => {
    const text = t(applied === value ? "T-4876" : "T-4878", { n: value, aplicado: applied });
    return `${text} · ${reason}`;
  });
  return {
    id: criterion.ruleId,
    title: criterion.label,
    detail: [
      ...criterionLines(criterion, closed, people),
      ...(!closed && criterion.remaining > 0 ? [t("T-683", { n: criterion.remaining })] : []),
      ...bonuses,
    ].join("\n"),
    meta: `${states[stopState(criterion)]} · ${t("T-682", { logrado: criterion.achieved, peso: criterion.weight })}`,
  };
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
  const { attended, total } = mandatoryCounts(result.mandatory);
  const assemblies = tLabels("T-546", ASSEMBLY_KINDS);
  return [
    ...result.results.map((committeeResult) => {
      const committeeName = committees.get(committeeResult.committeeId) ?? "";
      return {
        id: committeeResult.committeeId,
        title: t("T-113", { comité: committeeName, n: Math.round(committeeResult.total) }),
        rows: [
          textRow(
            "threshold",
            stateText(committeeResult, committeeName, closed),
            t("T-705", {
              g: result.generalTotal,
              comité: committeeName,
              c: committeeResult.committeeTotal,
            }),
          ),
          ...committeeResult.criteria.map((c) => criterionRow(c, closed, people)),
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

function sanctionsSection(sanctions: Permanence["sanctions"]): MobileSection[] {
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
  notices: NonNullable<Permanence["view"]>["notices"],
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

function onboardingSection(steps: Permanence["pendingSteps"]): MobileSection[] {
  if (!steps.length) return [];
  const rows = [...steps.map((s) => textRow(s.key, s.label)), link("/app", tList("T-061")[0])];
  return [{ id: "onboarding", title: t("T-066"), rows }];
}

export async function permanenceScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const loaded = await loadPermanence(actor.personId, url.searchParams.get("semestre"));
  const title = t("T-110");
  if (!loaded) return { title, subtitle: t("T-548"), sections: [] };
  const { terms, term, closed, view, committeeNames, personNames, history } = loaded;
  const result = view?.result,
    results = result?.results ?? [];
  const alerts = alertRows(actor, view?.notices ?? [], loaded.suspendedUntil, committeeNames);
  const sections: MobileSection[] = [
    {
      id: "terms",
      title: t("T-550"),
      rows: terms.map((v) => link(`/app/permanencia?semestre=${v.id}`, v.code)),
    },
    ...(alerts.length ? [{ id: "notices", rows: alerts }] : []),
    ...sanctionsSection(loaded.sanctions),
    ...onboardingSection(loaded.pendingSteps),
    ...resultSections(result, closed, committeeNames, personNames),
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
      : t("T-111", { umbral: Math.max(60, ...results.map((result) => result.threshold)) }),
    sections,
  };
}
