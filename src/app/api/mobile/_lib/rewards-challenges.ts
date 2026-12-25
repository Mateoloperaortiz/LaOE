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
  setBoosterTargetAs,
} from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  textRow,
} from "./model";

const challenges = "/app/gh-points/retos",
  boosters = "/app/gh-points/boosters";
const statuses = ["AVAILABLE", "SENT", "PENDING", "COMPLETED", "REJECTED", "EXPIRED"] as const;

export function challengeRow(card: MemberChallengeCard): MobileRow {
  const status = tLabels("T-2410", statuses),
    kinds = tLabels("T-2409", CHALLENGE_KINDS);
  return {
    ...link(
      `${challenges}/${card.id}`,
      card.title,
      [
        t("T-2413", { n: card.rewardPoints ?? card.basePoints }),
        formatDateTime(card.closesAt),
      ].join(" · "),
    ),
    meta: [kinds[card.kind], status[card.status]].join(" · "),
  };
}
export async function challengeList(actor: Actor, url: URL): Promise<MobileScreen> {
  const filters = ["abiertos", "mios", "cerrados"] as const,
    labels = tLabels("T-2448", filters);
  const filter = url.searchParams.get("filtro");
  const term = await getCurrentTerm();
  const cards = term ? await listChallengesForMember(actor.personId, term.id) : [];
  const items = cards.filter((c) =>
    filter === "mios"
      ? ["PENDING", "COMPLETED", "REJECTED"].includes(c.status)
      : filter === "cerrados"
        ? ["COMPLETED", "REJECTED", "EXPIRED"].includes(c.status)
        : ["AVAILABLE", "PENDING"].includes(c.status),
  );
  return {
    title: t("T-2406"),
    subtitle: t("T-2407"),
    sections: [
      { id: "filters", rows: filters.map((f) => link(`${challenges}?filtro=${f}`, labels[f])) },
      {
        id: "challenges",
        rows: items.length
          ? items.map(challengeRow)
          : [textRow("empty", t(term ? "T-2408" : "T-548"))],
      },
    ],
  };
}
export async function challengeDetail(actor: Actor, id: string): Promise<MobileScreen | null> {
  const term = await getCurrentTerm();
  if (!term) return { title: t("T-2406"), subtitle: t("T-548"), sections: [] };
  const c = await getChallengeForMember(id, actor.personId);
  if (!c) return null;
  const p = c.participation;
  const [, submitTrivia, submitEvidence, toOccasion, changeBooster, removeBooster] =
    tList("T-2420");
  const sections: MobileSection[] = [
    {
      id: "brief",
      rows: [
        {
          id: "brief",
          title: t("T-2413", { n: c.basePoints }),
          markdown: c.description,
          meta: formatDateTime(c.closesAt),
        },
      ],
    },
  ];
  if (c.campaignPercent && c.campaignEndsAt)
    sections[0]?.rows.push(
      textRow(
        "campaign",
        t("T-2464", {
          n: c.campaignPercent,
          objetivo: c.title,
          fecha: formatDate(c.campaignEndsAt),
        }),
      ),
    );
  if (p) {
    const rows: MobileRow[] = [
      textRow(
        "result",
        p.status === "COMPLETED"
          ? t("T-2434", { n: c.rewardPoints ?? c.basePoints })
          : p.status === "PENDING"
            ? t(c.kind === "PRESENTIAL" ? "T-2449" : "T-2433")
            : c.kind === "TRIVIA"
              ? (p.reason ?? t("T-2573"))
              : t("T-2432", { motivo: p.reason ?? "—" }),
      ),
    ];
    if (p.status === "PENDING" && c.pendingPoints !== null)
      rows.push(textRow("reserved", t("T-2572", { n: c.pendingPoints })));
    if (p.reward) {
      if (p.reward.extra > 0)
        rows.push(textRow("reward", t("T-2435", { base: p.reward.base, extra: p.reward.extra })));
      if (p.reward.capped) rows.push(textRow("cap", t("T-2436")));
      if (p.reward.boosterRequested && !p.reward.personalConsumed)
        rows.push(textRow("booster", t("T-2437")));
    }
    if (p.evidenceText) rows.push(textRow("evidence", p.evidenceText));
    for (const f of p.files)
      if (f.status === "READY") rows.push(link(`/api/retos/evidencia/${f.id}`, t("T-2429")));
    if (c.kind === "TRIVIA") {
      const reveal = c.state === "CLOSED" || c.state === "CANCELLED",
        [chosen, correct] = tList("T-2673");
      if (p.score !== null && p.total !== null)
        rows.push(
          textRow(
            "score",
            p.status === "COMPLETED"
              ? t("T-2422", {
                  aciertos: p.score,
                  total: p.total,
                  n: c.rewardPoints ?? c.basePoints,
                })
              : `${p.score} / ${p.total}`,
          ),
        );
      for (const [i, q] of c.questions.entries()) {
        const answer = p.answers?.[i];
        rows.push(
          textRow(
            `answer-${q.ordinal}`,
            q.prompt,
            q.options
              .map((option, j) =>
                [
                  option,
                  answer === j ? chosen : null,
                  reveal && q.correctIndex === j ? correct : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
              )
              .join("\n"),
          ),
        );
      }
      if (!reveal) rows.push(textRow("reveal", t("T-2425")));
    }
    sections.push({ id: "result", rows });
  } else if (c.state === "OPEN") {
    const choice = { challengeId: id, requestId: randomUUID() };
    if (c.kind === "PRESENTIAL" && c.occasion) {
      sections.push({
        id: "occasion",
        rows: [
          {
            ...link(`/a/${c.occasion.publicId}`, toOccasion, c.occasion.title),
            meta: formatDateTime(c.occasion.startsAt),
          },
        ],
      });
    }
    if (c.kind === "TRIVIA") {
      sections.push({
        id: "questions",
        rows: [
          {
            id: "answers",
            title: t("T-2418", { n: c.questions.length, porcentaje: c.passPercent ?? 100 }),
            action: {
              id: "rewards.trivia",
              label: submitTrivia,
              values: choice,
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
      });
    }
    if (c.kind === "EVIDENCE") {
      sections.push({
        id: "evidence",
        rows: [
          {
            id: "submit",
            title: t("T-2419"),
            detail: t("T-2427", { min: EVIDENCE_TEXT_MIN, max: EVIDENCE_TEXT_MAX }),
            action: {
              id: "rewards.evidence",
              label: submitEvidence,
              values: choice,
              fields: [
                { name: "text", type: "multiline", label: t("T-2428") },
                { name: "keys", type: "evidence", label: t("T-2429") },
              ],
            },
          },
        ],
      });
    }
  } else if (c.state !== "SCHEDULED")
    sections.push({ id: "closed", rows: [textRow("closed", t("T-2438"))] });
  if (!p && c.basePoints > 0 && (c.state === "OPEN" || c.state === "SCHEDULED")) {
    const eligible = (await listBoostersFor(actor.personId)).filter((b) => b.state === "AVAILABLE");
    const names = tLabels("T-2451", BOOSTER_KINDS);
    const here = eligible.find((b) => b.target?.kind === "CHALLENGE" && b.target.id === id);
    const back = `${challenges}/${id}`;
    if (eligible.length)
      sections.push({
        id: "boosters",
        rows: [
          {
            id: "set",
            title: changeBooster,
            action: {
              id: "rewards.booster",
              label: changeBooster,
              values: { target: `challenge:${id}`, back },
              fields: [
                {
                  name: "boosterId",
                  label: t("T-2452"),
                  type: "select",
                  required: true,
                  options: eligible.map((b) => ({
                    label: `${names[b.kind]} · ${formatDate(b.expiresAt)}`,
                    value: b.id,
                  })),
                },
              ],
            },
          },
          ...(here
            ? [
                {
                  id: "remove",
                  title: removeBooster,
                  action: {
                    id: "rewards.booster",
                    label: removeBooster,
                    values: { boosterId: here.id, target: "", back },
                  },
                },
              ]
            : []),
        ],
      });
  }
  return { title: c.title, subtitle: challengeRow(c).meta, sections };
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
  const states = tLabels("T-2455", BOOSTER_STATES),
    names = tLabels("T-2451", BOOSTER_KINDS),
    opts = [
      ...targets.challenges.map((c) => ({
        value: `challenge:${c.id}`,
        label: `${c.title} · ${t("T-2413", { n: c.basePoints })}`,
      })),
      ...targets.occasions.map((c) => ({
        value: `occasion:${c.id}`,
        label: `${c.title} · ${formatDateTime(c.startsAt)}`,
      })),
    ];
  const sections: MobileSection[] = items.map((b) => {
    const rows: MobileRow[] = [
      {
        id: b.id,
        title: states[b.state],
        detail: t("T-2456", { fecha: formatDate(b.expiresAt) }),
        meta:
          b.origin?.kind === "MANUAL"
            ? t("T-2468", { motivo: b.origin.reason })
            : b.origin
              ? t("T-2467", { origen: b.origin.label })
              : undefined,
      },
    ];
    if (b.target) rows.push(link(b.target.href, b.target.title));
    if (b.state === "AVAILABLE") {
      if (opts.length)
        rows.push({
          id: "set",
          title: t("T-2457"),
          action: {
            id: "rewards.booster",
            label: tList("T-2420")[4],
            values: { boosterId: b.id },
            fields: [
              { name: "target", type: "select", label: t("T-2457"), required: true, options: opts },
            ],
          },
        });
      if (b.target)
        rows.push({
          id: "remove",
          title: t("T-2460", { objetivo: b.target.title }),
          action: {
            id: "rewards.booster",
            label: tList("T-2420")[5],
            values: { boosterId: b.id, target: "" },
          },
        });
    }
    return { id: b.id, title: names[b.kind], rows };
  });
  if (!items.length) sections.push({ id: "empty", rows: [textRow("empty", t("T-2454"))] });
  sections.push({
    id: "campaigns",
    title: t("T-2463"),
    rows: campaigns.length
      ? campaigns.map((c) =>
          link(
            c.target.href,
            t("T-2464", { n: c.percent, objetivo: c.target.title, fecha: formatDate(c.endsAt) }),
          ),
        )
      : [textRow("empty", t("T-2465"))],
  });
  return { title: t("T-2452"), subtitle: t("T-2453"), sections };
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
      if (!result.ok) throw new DomainError(t(errors[result.reason]));
      return `${challenges}/${v.challengeId}`;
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
      if (!result.ok) throw new DomainError(t(errors[result.reason]));
      return `${challenges}/${v.challengeId}`;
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
