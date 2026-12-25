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
  WORK_GROUP_KINDS,
} from "@/modules/permanence";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { link, type MobileRow, type MobileScreen, type MobileSection, textRow } from "./model";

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
  const sections: MobileSection[] = [
    {
      id: "summary",
      style: "feature",
      rows: semesterCards(summary).map((card) =>
        textRow(card.key, String(card.value), labels[card.key]),
      ),
    },
  ];
  if (groups.length)
    sections.push({
      id: "committees",
      title: t("T-4963"),
      rows: groups.map((g) =>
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
    });
  if (closed.length > 1)
    sections.push({
      id: "terms",
      title: t("T-550"),
      rows: closed.map((term) =>
        link(`/app/semestre?semestre=${encodeURIComponent(term.code)}`, term.code),
      ),
    });
  return {
    title,
    eyebrow: term.code,
    subtitle: t("T-4961", { término: term.code }).split(" · ")[1],
    sections,
  };
}

function criterionRow(
  c: CriterionResult,
  closed: boolean,
  people: ReadonlyMap<string, string>,
): MobileRow {
  const d = c.detail,
    detail: string[] = [],
    states = tLabels("T-4943", STOP_STATES);
  if (d.type === "CHECKIN_COUNT" || d.type === "CHECKIN_THRESHOLD") {
    if (d.type === "CHECKIN_THRESHOLD")
      detail.push(t("T-686", { n: d.attended, minimo: d.minCount }));
    const pending = d.opportunities ?? d.upcoming.length,
      first = d.upcoming[0];
    detail.push(
      !closed && pending > 0 && first
        ? t("T-684", { n: d.attended, m: pending, fecha: formatDate(new Date(first.startsAt)) })
        : t("T-685", { n: d.attended }),
    );
  } else if (d.type === "CHECKIN_RATE")
    detail.push(
      t("T-687", { n: d.attended, m: d.held, tasa: Math.round(d.rate * 100), k: d.future }),
    );
  else if (d.type === "GROUP_EVALUATED" || d.type === "COMPOSITE") {
    const evaluations = tLabels("T-750", ["PENDING", "GOOD", "INSUFFICIENT"] as const),
      kinds = tLabels("T-725", WORK_GROUP_KINDS);
    if (d.type === "COMPOSITE") {
      if (d.eitherEvidence) detail.push(t("T-4859"));
      detail.push(t("T-686", { n: d.attended, minimo: d.minCount }));
    }
    const groups = d.type === "GROUP_EVALUATED" ? d.groups : d.group ? [d.group] : [];
    if (!groups.length) detail.push(t("T-688"));
    for (const g of groups) {
      detail.push(t("T-689", { grupo: g.name, evaluacion: evaluations[g.evaluation] }));
      if (g.equivalentKind) detail.push(t("T-2617", { tipo: kinds[g.equivalentKind] }));
      if (g.evaluation === "PENDING")
        detail.push(
          t("T-123", {
            evaluador:
              g.evaluatorIds
                .map((id) => people.get(id))
                .filter(Boolean)
                .join(", ") || "GH",
          }),
        );
    }
  } else if (d.type === "LEADER_SCORE") {
    detail.push(d.value === null ? t("T-691") : t("T-690", { valor: d.value, peso: c.weight }));
    if (d.note) detail.push(d.note);
  } else if (d.type === "MANUAL")
    detail.push(
      d.credited === null ? t("T-693") : t("T-692", { valor: d.credited, peso: c.weight }),
    );
  if (!closed && c.remaining > 0) detail.push(t("T-683", { n: c.remaining }));
  for (const bonus of c.bonusBreakdown?.grants ?? []) {
    detail.push(
      t(bonus.applied === bonus.value ? "T-4876" : "T-4878", {
        n: bonus.value,
        aplicado: bonus.applied,
      }) +
        " · " +
        bonus.reason,
    );
  }
  return {
    id: c.ruleId,
    title: c.label,
    detail: detail.join("\n"),
    meta: `${states[stopState(c)]} · ${t("T-682", { logrado: c.achieved, peso: c.weight })}`,
  };
}

export async function permanenceScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const [terms, current] = await Promise.all([listAllTerms(), getCurrentTerm()]);
  const term = terms.find((item) => item.id === url.searchParams.get("semestre")) ?? current;
  const title = t("T-110");
  if (!term) return { title, subtitle: t("T-548"), sections: [] };
  const view = await getPersonPermanence(actor.personId, term),
    result = view?.result;
  const ids = result?.results.map((c) => c.committeeId) ?? [],
    evaluatorIds = new Set<string>();
  for (const c of [
    ...(result?.general ?? []),
    ...(result?.results.flatMap((v) => v.criteria) ?? []),
  ]) {
    const d = c.detail;
    const groups =
      d.type === "GROUP_EVALUATED" ? d.groups : d.type === "COMPOSITE" && d.group ? [d.group] : [];
    for (const g of groups) for (const id of g.evaluatorIds) evaluatorIds.add(id);
  }
  const [committees, people, onboarding, history, sanctions, state] = await Promise.all([
    listCommitteesByIds(ids),
    getPeopleByIds([...evaluatorIds]),
    result?.isNew && term.id === current?.id ? getOnboarding(actor.personId, term.id) : null,
    listInteractions(actor.personId, "PERMANENCE", 30),
    listSanctionsForPerson(actor.personId),
    sanctionStateFor(actor.personId),
  ]);
  const committeeNames = new Map(committees.map((c) => [c.id, c.name])),
    names = new Map([...people.values()].map((p) => [p.id, p.fullName]));
  const closed = term.permanenceClosedAt !== null;
  const sections: MobileSection[] = [
    {
      id: "terms",
      title: t("T-550"),
      rows: terms.map((v) => link(`/app/permanencia?semestre=${v.id}`, v.code)),
    },
  ];
  const notices = (actor.membershipStatus === "ON_LEAVE" ? [] : (view?.notices ?? [])).filter(
    (n) => n.kind !== "TERM_CLOSED",
  );
  const alerts = notices.map((n, i) => textRow(`notice-${i}`, noticeText(n, committeeNames)));
  const dateOf = (s: string) => formatDate(new Date(`${s}T12:00:00Z`));
  if (state.suspendedUntil)
    alerts.push(textRow("rights", t("T-2237", { fecha: dateOf(state.suspendedUntil) })));
  if (alerts.length) sections.push({ id: "notices", rows: alerts });
  if (sanctions.length) {
    const active = sanctions.filter((s) => s.state === "LIVE");
    sections.push({
      id: "sanctions",
      title: t("T-2235"),
      rows: active.length
        ? active.map((s) =>
            textRow(
              s.id,
              t("T-2236", {
                tipo: s.kindLabel,
                fecha: dateOf(s.occurredOn),
                causal: s.cause,
                vence: dateOf(s.expiresOn),
              }),
            ),
          )
        : [textRow("empty", t("T-2245"))],
    });
  }
  const steps = onboarding?.filter((s) => !s.doneAt) ?? [];
  if (steps.length)
    sections.push({
      id: "onboarding",
      title: t("T-066"),
      rows: [...steps.map((s) => textRow(s.key, s.label)), link("/app", tList("T-061")[0])],
    });
  if (!result) sections.push({ id: "empty", rows: [textRow("empty", t("T-548"))] });
  else if (!result.evaluated)
    sections.push({
      id: "status",
      rows: [
        textRow(
          "status",
          t("T-680", {
            estado: tLabels("T-381", ["ACTIVE", "ON_LEAVE", "HONORARY", "INACTIVE"] as const)[
              result.status
            ],
          }),
        ),
      ],
    });
  else {
    for (const r of result.results) {
      const committee = committeeNames.get(r.committeeId) ?? "";
      const code = closed
        ? r.finalState === "CUMPLE"
          ? "T-117"
          : r.finalState === "PRUEBA"
            ? "T-118"
            : "T-119"
        : r.total >= r.threshold
          ? "T-681"
          : r.state === "EN_CAMINO"
            ? "T-114"
            : r.state === "EN_RIESGO"
              ? "T-115"
              : "T-116";
      sections.push({
        id: r.committeeId,
        title: t("T-113", { comité: committee, n: Math.round(r.total) }),
        rows: [
          textRow(
            "threshold",
            t(code, { n: Math.round(r.remaining), umbral: r.threshold, comité: committee }),
            t("T-705", { g: result.generalTotal, comité: committee, c: r.committeeTotal }),
          ),
          ...r.criteria.map((c) => criterionRow(c, closed, names)),
        ],
      });
    }
    sections.push({
      id: "general",
      title: t("T-120"),
      rows: result.general.length
        ? result.general.map((c) => criterionRow(c, closed, names))
        : [textRow("empty", t("T-678"))],
    });
    const { attended, total } = mandatoryCounts(result.mandatory),
      kinds = tLabels("T-546", ASSEMBLY_KINDS);
    sections.push({
      id: "mandatory",
      title: t("T-544"),
      rows: [
        textRow("count", t("T-124", { n: attended, total })),
        ...result.mandatory.lost.map((kind) =>
          textRow(kind, t("T-694", { asamblea: kinds[kind] })),
        ),
      ],
    });
  }
  if (history.length)
    sections.push({
      id: "history",
      title: t("T-697"),
      rows: history.map((h) => textRow(h.id, h.summary, formatDateTime(h.occurredAt))),
    });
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
      : t("T-111", { umbral: Math.max(60, ...(result?.results.map((r) => r.threshold) ?? [])) }),
    sections,
  };
}
