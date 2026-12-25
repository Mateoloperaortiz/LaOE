import { randomUUID } from "node:crypto";
import { actorContext } from "@/app/_lib/actor";
import { CHALLENGE_FILTER_KEYS, filterChallenges } from "@/app/_lib/challenge-filters";
import { loadChallengeBoosters } from "@/app/_reads/points";
import { submitEvidenceAction, submitTriviaAction } from "@/app/app/gh-points/retos/[id]/actions";
import type { Actor } from "@/modules/identity";
import {
  BOOSTER_STATES,
  boosterName,
  CHALLENGE_KINDS,
  challengePrize,
  discardEvidenceUploadAs,
  EVIDENCE_KEY_PATTERN,
  EVIDENCE_TEXT_MAX,
  EVIDENCE_TEXT_MIN,
  getChallengeForMember,
  listActiveCampaignsForMember,
  listBoostersFor,
  listBoosterTargetsForMember,
  listChallengesForMember,
  MEMBER_CHALLENGE_STATES,
  type MemberChallengeCard,
  type MemberChallengeDetail,
  setBoosterTargetAs,
  TRIVIA_MAX_QUESTIONS,
} from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { commandAt } from "./commands";
import {
  actionRow,
  dots,
  emptySection,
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

const challengesPath = "/app/gh-points/retos";
const boostersPath = "/app/gh-points/boosters";

export function challengeRow(card: MemberChallengeCard): MobileRow {
  const status = tLabels("T-2410", MEMBER_CHALLENGE_STATES);
  const kinds = tLabels("T-2409", CHALLENGE_KINDS);
  return {
    ...link(
      `${challengesPath}/${card.id}`,
      card.title,
      [t("T-2413", { n: challengePrize(card) }), formatDateTime(card.closesAt)].join(" · "),
    ),
    meta: [kinds[card.kind], status[card.status]].join(" · "),
  };
}
export async function challengeList(actor: Actor, url: URL): Promise<MobileScreen> {
  const labels = tLabels("T-2448", CHALLENGE_FILTER_KEYS);
  const term = await getCurrentTerm();
  const cards = term ? await listChallengesForMember(actor.personId, term.id) : [];
  const { cards: items } = filterChallenges(cards, url.searchParams.get("filtro"));
  return {
    title: t("T-2406"),
    subtitle: t("T-2407"),
    sections: [
      {
        id: "filters",
        rows: CHALLENGE_FILTER_KEYS.map((f) => link(`${challengesPath}?filtro=${f}`, labels[f])),
      },
      { id: "challenges", rows: rowsOr(items.map(challengeRow), t(term ? "T-2408" : "T-548")) },
    ],
  };
}

type Participation = NonNullable<MemberChallengeDetail["participation"]>;

function outcomeText(challenge: MemberChallengeDetail, { status, reason }: Participation): string {
  if (status === "COMPLETED") return t("T-2434", { n: challengePrize(challenge) });
  if (status === "PENDING") return t(challenge.kind === "PRESENTIAL" ? "T-2449" : "T-2433");
  return challenge.kind === "TRIVIA"
    ? (reason ?? t("T-2573"))
    : t("T-2432", { motivo: reason ?? "—" });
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
function triviaRows(challenge: MemberChallengeDetail, participation: Participation): MobileRow[] {
  const reveal = challenge.state === "CLOSED" || challenge.state === "CANCELLED";
  const [chosen, correct] = tList("T-2673");
  const rows: MobileRow[] = [];
  if (participation.score !== null && participation.total !== null)
    rows.push(
      textRow(
        "score",
        participation.status === "COMPLETED"
          ? t("T-2422", {
              aciertos: participation.score,
              total: participation.total,
              n: challengePrize(challenge),
            })
          : `${participation.score} / ${participation.total}`,
      ),
    );
  for (const [i, q] of challenge.questions.entries()) {
    const options = q.options.map((option, j) =>
      dots(
        option,
        participation.answers?.[i] === j && chosen,
        reveal && q.correctIndex === j && correct,
      ),
    );
    rows.push(textRow(`answer-${q.ordinal}`, q.prompt, options.join("\n")));
  }
  if (!reveal) rows.push(textRow("reveal", t("T-2425")));
  return rows;
}

function resultSection(
  challenge: MemberChallengeDetail,
  participation: Participation,
): MobileSection {
  return {
    id: "result",
    rows: [
      textRow("result", outcomeText(challenge, participation)),
      ...(participation.status === "PENDING" && challenge.pendingPoints !== null
        ? [textRow("reserved", t("T-2572", { n: challenge.pendingPoints }))]
        : []),
      ...rewardRows(participation.reward),
      ...(participation.evidenceText ? [textRow("evidence", participation.evidenceText)] : []),
      ...participation.files
        .filter((f) => f.status === "READY")
        .map((f) => link(`/api/retos/evidencia/${f.id}`, t("T-2429"))),
      ...(challenge.kind === "TRIVIA" ? triviaRows(challenge, participation) : []),
    ],
  };
}

function takeSection(challenge: MemberChallengeDetail): MobileSection[] {
  const [, submitTrivia, submitEvidence, toOccasion] = tList("T-2420");
  const values = { challengeId: challenge.id, requestId: randomUUID() };
  if (challenge.kind === "PRESENTIAL") {
    if (!challenge.occasion) return [];
    const { publicId, title, startsAt } = challenge.occasion;
    const row = { ...link(`/a/${publicId}`, toOccasion, title), meta: formatDateTime(startsAt) };
    return [{ id: "occasion", rows: [row] }];
  }
  if (challenge.kind === "TRIVIA")
    return [
      {
        id: "questions",
        rows: [
          actionRow(
            "answers",
            t("T-2418", {
              n: challenge.questions.length,
              porcentaje: challenge.passPercent ?? 100,
            }),
            {
              id: "rewards.trivia",
              label: submitTrivia,
              values,
              fields: challenge.questions.map((q, i) =>
                selectField(
                  `q${i}`,
                  q.prompt,
                  q.options.map((label, i) => ({ label, value: String(i) })),
                ),
              ),
            },
          ),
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

/** Aplicar un booster o quitarlo de donde está. */
function boosterRow(
  id: "set" | "remove",
  title: string,
  values: Record<string, string>,
  fields?: MobileField[],
): MobileRow {
  const [, , , , change, remove] = tList("T-2420");
  const label = id === "set" ? change : remove;
  return actionRow(id, title, {
    id: "rewards.booster",
    label,
    values,
    ...(fields ? { fields } : {}),
  });
}

async function challengeBoosters(
  actor: Actor,
  challenge: MemberChallengeDetail,
): Promise<MobileSection[]> {
  const { available, targeted: here } = await loadChallengeBoosters(actor.personId, challenge);
  if (!available.length) return [];
  const [, , , , change, remove] = tList("T-2420");
  const back = `${challengesPath}/${challenge.id}`;
  const rows: MobileRow[] = [
    boosterRow("set", change, { target: `challenge:${challenge.id}`, back }, [
      selectField(
        "boosterId",
        t("T-2452"),
        available.map((b) => ({
          label: `${boosterName(b.kind)} · ${formatDate(b.expiresAt)}`,
          value: b.id,
        })),
      ),
    ]),
  ];
  if (here) rows.push(boosterRow("remove", remove, { boosterId: here.id, target: "", back }));
  return [{ id: "boosters", rows }];
}

export async function challengeDetail(actor: Actor, id: string): Promise<MobileScreen | null> {
  const term = await getCurrentTerm();
  if (!term) return { title: t("T-2406"), subtitle: t("T-548"), sections: [] };
  const challenge = await getChallengeForMember(id, actor.personId);
  if (!challenge) return null;
  const { participation, state } = challenge;
  const brief: MobileRow[] = [
    {
      id: "brief",
      title: t("T-2413", { n: challenge.basePoints }),
      markdown: challenge.description,
      meta: formatDateTime(challenge.closesAt),
    },
  ];
  if (challenge.campaignPercent && challenge.campaignEndsAt)
    brief.push(
      textRow(
        "campaign",
        t("T-2464", {
          n: challenge.campaignPercent,
          objetivo: challenge.title,
          fecha: formatDate(challenge.campaignEndsAt),
        }),
      ),
    );
  const sections: MobileSection[] = [{ id: "brief", rows: brief }];
  if (participation) sections.push(resultSection(challenge, participation));
  else if (state === "OPEN") sections.push(...takeSection(challenge));
  else if (state !== "SCHEDULED")
    sections.push({ id: "closed", rows: [textRow("closed", t("T-2438"))] });
  sections.push(...(await challengeBoosters(actor, challenge)));
  return { title: challenge.title, subtitle: challengeRow(challenge).meta, sections };
}

type Booster = Awaited<ReturnType<typeof listBoostersFor>>[number];

function originText({ origin }: Booster): string | undefined {
  if (!origin) return undefined;
  return origin.kind === "MANUAL"
    ? t("T-2468", { motivo: origin.reason })
    : t("T-2467", { origen: origin.label });
}

function boosterRows(booster: Booster, options: NonNullable<MobileField["options"]>): MobileRow[] {
  const states = tLabels("T-2455", BOOSTER_STATES);
  const rows: MobileRow[] = [
    {
      id: booster.id,
      title: states[booster.state],
      detail: t("T-2456", { fecha: formatDate(booster.expiresAt) }),
      meta: originText(booster),
    },
  ];
  if (booster.target) rows.push(link(booster.target.href, booster.target.title));
  if (booster.state !== "AVAILABLE") return rows;
  if (options.length)
    rows.push(
      boosterRow("set", t("T-2457"), { boosterId: booster.id }, [
        { name: "target", type: "select", label: t("T-2457"), required: true, options },
      ]),
    );
  if (booster.target)
    rows.push(
      boosterRow("remove", t("T-2460", { objetivo: booster.target.title }), {
        boosterId: booster.id,
        target: "",
      }),
    );
  return rows;
}

export async function boosterScreen(actor: Actor): Promise<MobileScreen> {
  const term = await getCurrentTerm();
  if (!term)
    return {
      title: t("T-2452"),
      sections: [emptySection(t("T-548"))],
    };
  const [items, targets, campaigns] = await Promise.all([
    listBoostersFor(actor.personId),
    listBoosterTargetsForMember(actor.personId, term.id),
    listActiveCampaignsForMember(term.id),
  ]);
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
      ...items.map((b) => ({
        id: b.id,
        title: boosterName(b.kind),
        rows: boosterRows(b, options),
      })),
      ...(items.length ? [] : [emptySection(t("T-2454"))]),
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
function pathAfterSubmit(
  result: Awaited<ReturnType<typeof submitTriviaAction | typeof submitEvidenceAction>>,
  challengeId: string | undefined,
) {
  if (!result.ok) throw new DomainError(t(errors[result.reason]));
  return `${challengesPath}/${challengeId}`;
}
export const challengeActions: Record<string, MobileCommand> = {
  "rewards.trivia": {
    path: challengesPath,
    async run(_, values) {
      const result = await submitTriviaAction({
        challengeId: values.challengeId,
        requestId: values.requestId,
        answers: Array.from({ length: TRIVIA_MAX_QUESTIONS }, (_, i) => values[`q${i}`])
          .filter((a) => a !== undefined)
          .map(Number),
      });
      return pathAfterSubmit(result, values.challengeId);
    },
  },
  "rewards.evidence": {
    path: challengesPath,
    async run(_, values) {
      const result = await submitEvidenceAction({
        challengeId: values.challengeId,
        requestId: values.requestId,
        text: values.text ?? "",
        keys: parseList(values.keys),
      });
      return pathAfterSubmit(result, values.challengeId);
    },
  },
  "rewards.discard": commandAt(challengesPath, async (who, v) => {
    if (!EVIDENCE_KEY_PATTERN.test(v.key ?? "")) throw new DomainError(t("T-2441"));
    await discardEvidenceUploadAs(who, { key: v.key ?? "" });
  }),
  "rewards.booster": {
    path: boostersPath,
    async run(actor, values) {
      const raw = values.target ?? "";
      const [, kind, id = ""] = /^(challenge|occasion):([a-z0-9]{10,40})$/.exec(raw) ?? [];
      if (!values.boosterId || (!id && raw)) throw new DomainError(t("T-2441"));
      const target = kind === "challenge" ? { challengeId: id } : { occasionId: id };
      await setBoosterTargetAs(await actorContext(actor), {
        boosterId: values.boosterId,
        target: id ? target : null,
      });
      return values.back && /^\/app\/gh-points\/retos\/[a-z0-9]{10,40}$/.test(values.back)
        ? values.back
        : boostersPath;
    },
  },
};
