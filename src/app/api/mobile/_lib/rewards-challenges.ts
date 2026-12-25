import { randomUUID } from "node:crypto";
import { actorContext } from "@/app/_lib/actor";
import { submitEvidenceAction, submitTriviaAction } from "@/app/app/gh-points/retos/[id]/actions";
import type { Actor } from "@/modules/identity";
import {
  BOOSTER_KINDS,
  BOOSTER_STATES,
  CHALLENGE_KINDS,
  discardEvidenceUploadAs,
  EVIDENCE_KEY_PATTERN,
  EVIDENCE_TEXT_MAX,
  EVIDENCE_TEXT_MIN,
  getChallengeForMember,
  listActiveCampaignsForMember,
  listBoostersFor,
  listBoosterTargetsForMember,
  listChallengesForMember,
  type MemberChallengeCard,
  type MemberChallengeDetail,
  setBoosterTargetAs,
} from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  dots,
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  textRow,
} from "./model";

const challenges = "/app/gh-points/retos",
  boosters = "/app/gh-points/boosters";
const statuses = ["AVAILABLE", "SENT", "PENDING", "COMPLETED", "REJECTED", "EXPIRED"] as const;

/** Lo que se entregó o, si todavía no, lo que vale el reto. */
export const prizeOf = (card: MemberChallengeCard) => card.rewardPoints ?? card.basePoints;

export function challengeRow(card: MemberChallengeCard): MobileRow {
  const status = tLabels("T-2410", statuses),
    kinds = tLabels("T-2409", CHALLENGE_KINDS);
  return {
    ...link(
      `${challenges}/${card.id}`,
      card.title,
      [t("T-2413", { n: prizeOf(card) }), formatDateTime(card.closesAt)].join(" · "),
    ),
    meta: [kinds[card.kind], status[card.status]].join(" · "),
  };
}
const challengeFilters = {
  abiertos: ["AVAILABLE", "PENDING"],
  mios: ["PENDING", "COMPLETED", "REJECTED"],
  cerrados: ["COMPLETED", "REJECTED", "EXPIRED"],
};
const filterKeys = ["abiertos", "mios", "cerrados"] as const;

export async function challengeList(actor: Actor, url: URL): Promise<MobileScreen> {
  const labels = tLabels("T-2448", filterKeys);
  const filter = filterKeys.find((key) => key === url.searchParams.get("filtro")) ?? "abiertos";
  const term = await getCurrentTerm();
  const cards = term ? await listChallengesForMember(actor.personId, term.id) : [];
  const items = cards.filter((c) => challengeFilters[filter].includes(c.status));
  return {
    title: t("T-2406"),
    subtitle: t("T-2407"),
    sections: [
      { id: "filters", rows: filterKeys.map((f) => link(`${challenges}?filtro=${f}`, labels[f])) },
      { id: "challenges", rows: rowsOr(items.map(challengeRow), t(term ? "T-2408" : "T-548")) },
    ],
  };
}

type Participation = NonNullable<MemberChallengeDetail["participation"]>;

function outcomeText(c: MemberChallengeDetail, { status, reason }: Participation): string {
  if (status === "COMPLETED") return t("T-2434", { n: prizeOf(c) });
  if (status === "PENDING") return t(c.kind === "PRESENTIAL" ? "T-2449" : "T-2433");
  return c.kind === "TRIVIA" ? (reason ?? t("T-2573")) : t("T-2432", { motivo: reason ?? "—" });
}

function rewardRows(reward: Participation["reward"]): MobileRow[] {
  if (!reward) return [];
  const rows: MobileRow[] = [];
  if (reward.extra > 0)
    rows.push(textRow("reward", t("T-2435", { base: reward.base, extra: reward.extra })));
  if (reward.capped) rows.push(textRow("cap", t("T-2436")));
  if (reward.boosterRequested && !reward.personalConsumed)
    rows.push(textRow("booster", t("T-2437")));
  return rows;
}

/** El puntaje y las respuestas dadas. Las correctas solo salen con el reto ya terminado. */
function triviaRows(c: MemberChallengeDetail, p: Participation): MobileRow[] {
  const reveal = c.state === "CLOSED" || c.state === "CANCELLED",
    [chosen, correct] = tList("T-2673");
  const rows: MobileRow[] = [];
  if (p.score !== null && p.total !== null)
    rows.push(
      textRow(
        "score",
        p.status === "COMPLETED"
          ? t("T-2422", { aciertos: p.score, total: p.total, n: prizeOf(c) })
          : `${p.score} / ${p.total}`,
      ),
    );
  for (const [i, q] of c.questions.entries()) {
    const options = q.options.map((option, j) =>
      dots(option, p.answers?.[i] === j && chosen, reveal && q.correctIndex === j && correct),
    );
    rows.push(textRow(`answer-${q.ordinal}`, q.prompt, options.join("\n")));
  }
  if (!reveal) rows.push(textRow("reveal", t("T-2425")));
  return rows;
}

function resultSection(c: MemberChallengeDetail, p: Participation): MobileSection {
  return {
    id: "result",
    rows: [
      textRow("result", outcomeText(c, p)),
      ...(p.status === "PENDING" && c.pendingPoints !== null
        ? [textRow("reserved", t("T-2572", { n: c.pendingPoints }))]
        : []),
      ...rewardRows(p.reward),
      ...(p.evidenceText ? [textRow("evidence", p.evidenceText)] : []),
      ...p.files
        .filter((f) => f.status === "READY")
        .map((f) => link(`/api/retos/evidencia/${f.id}`, t("T-2429"))),
      ...(c.kind === "TRIVIA" ? triviaRows(c, p) : []),
    ],
  };
}

function takeSection(c: MemberChallengeDetail): MobileSection[] {
  const [, submitTrivia, submitEvidence, toOccasion] = tList("T-2420");
  const values = { challengeId: c.id, requestId: randomUUID() };
  if (c.kind === "PRESENTIAL") {
    if (!c.occasion) return [];
    const { publicId, title, startsAt } = c.occasion;
    const row = { ...link(`/a/${publicId}`, toOccasion, title), meta: formatDateTime(startsAt) };
    return [{ id: "occasion", rows: [row] }];
  }
  if (c.kind === "TRIVIA")
    return [
      {
        id: "questions",
        rows: [
          {
            id: "answers",
            title: t("T-2418", { n: c.questions.length, porcentaje: c.passPercent ?? 100 }),
            action: {
              id: "rewards.trivia",
              label: submitTrivia,
              values,
              fields: c.questions.map((q, i) => ({
                name: `q${i}`,
                label: q.prompt,
                type: "select",
                required: true,
                options: q.options.map((label, i) => ({ label, value: String(i) })),
              })),
            },
          },
        ],
      },
    ];
  return [
    {
      id: "evidence",
      rows: [
        {
          id: "submit",
          title: t("T-2419"),
          detail: t("T-2427", { min: EVIDENCE_TEXT_MIN, max: EVIDENCE_TEXT_MAX }),
          action: {
            id: "rewards.evidence",
            label: submitEvidence,
            values,
            fields: [
              { name: "text", type: "multiline", label: t("T-2428") },
              { name: "keys", type: "evidence", label: t("T-2429") },
            ],
          },
        },
      ],
    },
  ];
}

async function challengeBoosters(actor: Actor, challengeId: string): Promise<MobileSection[]> {
  const boosters = await listBoostersFor(actor.personId);
  const available = boosters.filter((b) => b.state === "AVAILABLE");
  if (!available.length) return [];
  const names = tLabels("T-2451", BOOSTER_KINDS),
    [, , , , change, remove] = tList("T-2420"),
    back = `${challenges}/${challengeId}`;
  const here = available.find((b) => b.target?.kind === "CHALLENGE" && b.target.id === challengeId);
  const rows: MobileRow[] = [
    {
      id: "set",
      title: change,
      action: {
        id: "rewards.booster",
        label: change,
        values: { target: `challenge:${challengeId}`, back },
        fields: [
          {
            name: "boosterId",
            label: t("T-2452"),
            type: "select",
            required: true,
            options: available.map((b) => ({
              label: `${names[b.kind]} · ${formatDate(b.expiresAt)}`,
              value: b.id,
            })),
          },
        ],
      },
    },
  ];
  if (here)
    rows.push({
      id: "remove",
      title: remove,
      action: {
        id: "rewards.booster",
        label: remove,
        values: { boosterId: here.id, target: "", back },
      },
    });
  return [{ id: "boosters", rows }];
}

export async function challengeDetail(actor: Actor, id: string): Promise<MobileScreen | null> {
  const term = await getCurrentTerm();
  if (!term) return { title: t("T-2406"), subtitle: t("T-548"), sections: [] };
  const c = await getChallengeForMember(id, actor.personId);
  if (!c) return null;
  const { participation, state } = c;
  const brief: MobileRow[] = [
    {
      id: "brief",
      title: t("T-2413", { n: c.basePoints }),
      markdown: c.description,
      meta: formatDateTime(c.closesAt),
    },
  ];
  if (c.campaignPercent && c.campaignEndsAt)
    brief.push(
      textRow(
        "campaign",
        t("T-2464", {
          n: c.campaignPercent,
          objetivo: c.title,
          fecha: formatDate(c.campaignEndsAt),
        }),
      ),
    );
  const sections: MobileSection[] = [{ id: "brief", rows: brief }];
  if (participation) sections.push(resultSection(c, participation));
  else if (state === "OPEN") sections.push(...takeSection(c));
  else if (state !== "SCHEDULED")
    sections.push({ id: "closed", rows: [textRow("closed", t("T-2438"))] });
  if (!participation && c.basePoints > 0 && (state === "OPEN" || state === "SCHEDULED"))
    sections.push(...(await challengeBoosters(actor, id)));
  return { title: c.title, subtitle: challengeRow(c).meta, sections };
}

type Booster = Awaited<ReturnType<typeof listBoostersFor>>[number];

function originText({ origin }: Booster): string | undefined {
  if (!origin) return undefined;
  return origin.kind === "MANUAL"
    ? t("T-2468", { motivo: origin.reason })
    : t("T-2467", { origen: origin.label });
}

function boosterRows(b: Booster, options: NonNullable<MobileField["options"]>): MobileRow[] {
  const [, , , , change, remove] = tList("T-2420"),
    states = tLabels("T-2455", BOOSTER_STATES);
  const rows: MobileRow[] = [
    {
      id: b.id,
      title: states[b.state],
      detail: t("T-2456", { fecha: formatDate(b.expiresAt) }),
      meta: originText(b),
    },
  ];
  if (b.target) rows.push(link(b.target.href, b.target.title));
  if (b.state !== "AVAILABLE") return rows;
  if (options.length)
    rows.push({
      id: "set",
      title: t("T-2457"),
      action: {
        id: "rewards.booster",
        label: change,
        values: { boosterId: b.id },
        fields: [{ name: "target", type: "select", label: t("T-2457"), required: true, options }],
      },
    });
  if (b.target)
    rows.push({
      id: "remove",
      title: t("T-2460", { objetivo: b.target.title }),
      action: {
        id: "rewards.booster",
        label: remove,
        values: { boosterId: b.id, target: "" },
      },
    });
  return rows;
}

export async function boosterScreen(actor: Actor): Promise<MobileScreen> {
  const term = await getCurrentTerm();
  if (!term)
    return {
      title: t("T-2452"),
      sections: [{ id: "empty", rows: [textRow("empty", t("T-548"))] }],
    };
  const [items, targets, campaigns] = await Promise.all([
    listBoostersFor(actor.personId),
    listBoosterTargetsForMember(actor.personId, term.id),
    listActiveCampaignsForMember(term.id),
  ]);
  const names = tLabels("T-2451", BOOSTER_KINDS);
  const options = [
    ...targets.challenges.map((c) => ({
      value: `challenge:${c.id}`,
      label: `${c.title} · ${t("T-2413", { n: c.basePoints })}`,
    })),
    ...targets.occasions.map((c) => ({
      value: `occasion:${c.id}`,
      label: `${c.title} · ${formatDateTime(c.startsAt)}`,
    })),
  ];
  return {
    title: t("T-2452"),
    subtitle: t("T-2453"),
    sections: [
      ...items.map((b) => ({ id: b.id, title: names[b.kind], rows: boosterRows(b, options) })),
      ...(items.length ? [] : [{ id: "empty", rows: [textRow("empty", t("T-2454"))] }]),
      {
        id: "campaigns",
        title: t("T-2463"),
        rows: rowsOr(
          campaigns.map((c) =>
            link(
              c.target.href,
              t("T-2464", { n: c.percent, objetivo: c.target.title, fecha: formatDate(c.endsAt) }),
            ),
          ),
          t("T-2465"),
        ),
      },
    ],
  };
}

function parseList(value: string | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    if (Array.isArray(parsed) && parsed.every((v) => typeof v === "string")) return parsed;
  } catch {}
  throw new DomainError(t("T-2426"));
}
const errors = {
  DISABLED: "T-2442",
  NOT_FOUND: "T-2441",
  NOT_OPEN: "T-2438",
  NOT_ELIGIBLE: "T-2440",
  ALREADY: "T-2439",
  TERM_CLOSED: "T-2443",
  INVALID_INPUT: "T-2426",
  REQUEST_CONFLICT: "T-2444",
  INCOMPLETE: "T-2426",
} as const;
function submitted(
  result: Awaited<ReturnType<typeof submitTriviaAction | typeof submitEvidenceAction>>,
  challengeId: string | undefined,
) {
  if (!result.ok) throw new DomainError(t(errors[result.reason]));
  return `${challenges}/${challengeId}`;
}
export const challengeActions: Record<string, MobileCommand> = {
  "rewards.trivia": {
    path: challenges,
    async run(_, v) {
      const result = await submitTriviaAction({
        challengeId: v.challengeId,
        requestId: v.requestId,
        answers: Array.from({ length: 5 }, (_, i) => v[`q${i}`])
          .filter((a) => a !== undefined)
          .map(Number),
      });
      return submitted(result, v.challengeId);
    },
  },
  "rewards.evidence": {
    path: challenges,
    async run(_, v) {
      const result = await submitEvidenceAction({
        challengeId: v.challengeId,
        requestId: v.requestId,
        text: v.text ?? "",
        keys: parseList(v.keys),
      });
      return submitted(result, v.challengeId);
    },
  },
  "rewards.discard": {
    path: challenges,
    async run(actor, v) {
      if (!EVIDENCE_KEY_PATTERN.test(v.key ?? "")) throw new DomainError(t("T-2441"));
      await discardEvidenceUploadAs(await actorContext(actor), { key: v.key ?? "" });
      return challenges;
    },
  },
  "rewards.booster": {
    path: boosters,
    async run(actor, v) {
      const raw = v.target ?? "";
      const match = /^(challenge|occasion):([a-z0-9]{10,40})$/.exec(raw);
      if (!v.boosterId || (!match && raw)) throw new DomainError(t("T-2441"));
      await setBoosterTargetAs(await actorContext(actor), {
        boosterId: v.boosterId,
        target: match
          ? match[1] === "challenge"
            ? { challengeId: match[2] ?? "" }
            : { occasionId: match[2] ?? "" }
          : null,
      });
      return v.back && /^\/app\/gh-points\/retos\/[a-z0-9]{10,40}$/.test(v.back)
        ? v.back
        : boosters;
    },
  },
};
