import { revalidatePath } from "next/cache";
import { actorContext } from "@/app/_lib/actor";
import { committeeEntries } from "@/app/app/gh-points/committee-entries";
import { badgeCondition, pointLevelLabel } from "@/app/app/gh-points/point-labels";
import { BOARDS, HREFS } from "@/app/app/gh-points/point-routes";
import type { Actor } from "@/modules/identity";
import {
  ASSEMBLY_KINDS,
  assemblyStatusFor,
  attendedRequired,
  BADGE_FAMILIES,
  balanceFor,
  claimRewardAs,
  collectionFor,
  getPresenceStreak,
  levelCutoffsForTerm,
  levelFor,
  listEntriesFor,
  listRewardsFor,
  loadGamificationSettings,
  markSeenAs,
  nextChallengeForMember,
  POINT_ENTRY_KINDS,
  peopleBoards,
  rankCommittees,
  requiredTotal,
  setFeaturedAs,
  unseenBadgesFor,
} from "@/modules/participation";
import { presencePauseText } from "@/modules/participation/components/PresenceStreak";
import { getMembershipRef, listCommitteesByIds } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { commandAt } from "./commands";
import {
  dots,
  emblem,
  lines,
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  termsSection,
  textRow,
} from "./model";
import {
  boosterScreen,
  challengeActions,
  challengeDetail,
  challengeList,
  challengeRow,
} from "./rewards-challenges";
import { permanenceScreen, semesterScreen } from "./rewards-semester";

const [base, challengesPath, boostersPath, collection] = HREFS;

type Loaded<Read extends (...args: never[]) => unknown> = Awaited<ReturnType<Read>>;
type Committees = Loaded<typeof rankCommittees>;
type Term = Loaded<typeof listAllTerms>[number];
type Cutoffs = ReturnType<typeof levelCutoffsForTerm>;
type Position = Loaded<ReturnType<typeof peopleBoards>["position"]>;
type Collection = Loaded<typeof collectionFor>;

function unseenSection(items: Loaded<typeof unseenBadgesFor>): MobileSection[] {
  if (!items.length) return [];
  return [
    {
      id: "new-badges",
      title: t("T-2471"),
      rows: items.map(({ achievement, badge }) => ({
        id: achievement.id,
        title: badge.name,
        emblem: emblem(badge, true),
        detail: t("T-2482", { nivel: badge.level }),
        action: {
          id: "rewards.seen",
          label: tList("T-5058")[2],
          values: { achievementId: achievement.id },
        },
      })),
    },
  ];
}

function levelText({ index, remaining }: ReturnType<typeof levelFor>): string {
  return dots(
    t("T-535", { nivel: pointLevelLabel(index) }),
    remaining === null
      ? t("T-537")
      : t("T-536", { n: remaining, nivel: pointLevelLabel(index + 1) }),
  );
}

function rewardsSection(rewards: Loaded<typeof listRewardsFor>, balance: number): MobileSection[] {
  if (!rewards.length) return [];
  const [title, claim, claimed, delivered] = tList("T-4978");
  return [
    {
      id: "rewards",
      title,
      rows: rewards.map((r) => {
        const open = !r.claimedAt && !r.deliveredAt,
          missing = r.points - balance;
        const settled = r.deliveredAt ? delivered : claimed;
        return {
          id: r.id,
          title: r.title,
          detail: r.description,
          meta: dots(
            t("T-3436", { n: r.points }),
            open ? missing > 0 && t("T-4979", { n: missing }) : settled,
          ),
          action:
            open && missing <= 0
              ? { id: "rewards.claim", label: claim, values: { rewardId: r.id } }
              : undefined,
        };
      }),
    },
  ];
}

const weekStates = {
  COMPLETED: "T-3443",
  PENDING: "T-3444",
  PAUSED: "T-3445",
  MISSED: "T-3446",
} as const;

function streakRows(streak: Loaded<typeof getPresenceStreak>): MobileRow[] {
  if (!streak.recognitionAvailable) return [textRow("empty", t("T-3469"))];
  if (!streak.launched) return [textRow("empty", t("T-3462"))];
  const weeks = (n: number) => t(n === 1 ? "T-3456" : "T-3442", { n });
  const reasons = streak.weekPauseReasons ?? [];
  return [
    textRow("current", t("T-3411"), weeks(streak.currentStreak)),
    textRow("best", t("T-3412"), weeks(streak.longestStreak)),
    textRow(
      "week",
      t(weekStates[streak.weekStatus]),
      streak.weekStatus === "COMPLETED"
        ? t("T-3447", { n: streak.bonus })
        : t("T-3448", { n: streak.nextBonus }),
    ),
    ...(streak.weekStatus === "PAUSED"
      ? reasons.map((reason) => textRow(reason, presencePauseText(reason)))
      : []),
    ...(streak.weekStatus === "PAUSED" && !reasons.length ? [textRow("pause", t("T-3475"))] : []),
    textRow("how", t("T-3449"), t("T-3450")),
  ];
}

function entriesSection(entries: Loaded<typeof listEntriesFor>): MobileSection {
  const kinds = tLabels("T-085", POINT_ENTRY_KINDS);
  return {
    id: "entries",
    title: t("T-538"),
    rows: rowsOr(
      entries.map((e) => ({
        id: e.id,
        title: kinds[e.kind],
        detail: e.reason,
        meta: `${formatDateTime(e.createdAt)} · ${e.points < 0 ? "" : "+"}${e.points}`,
      })),
      t("T-086"),
    ),
  };
}

function assembliesSection({
  requirement,
  compliance,
  assemblies,
}: Loaded<typeof assemblyStatusFor>): MobileSection {
  const kinds = tLabels("T-546", ASSEMBLY_KINDS),
    [signed, pending, absent] = tList("T-547");
  return {
    id: "assemblies",
    title: t("T-544"),
    rows: [
      textRow(
        "count",
        t("T-545", {
          n: attendedRequired(requirement, compliance),
          total: requiredTotal(requirement),
        }),
      ),
      ...assemblies.map(({ occasion, status }) => {
        const unsigned = occasion.checkInClosesAt < new Date() ? absent : pending;
        return {
          id: occasion.id,
          title: occasion.title,
          detail: `${kinds[occasion.assemblyKind ?? "ORDINARY"]} · ${formatDateTime(occasion.startsAt)}`,
          meta: status === "APPROVED" ? signed : unsigned,
        };
      }),
    ],
  };
}

function peopleRanking(people: Loaded<ReturnType<typeof peopleBoards>["rank"]>): MobileRow[] {
  return people
    .filter((p) => p.total > 0)
    .slice(0, 10)
    .map((p) =>
      textRow(
        p.row.personId,
        `${p.rank}. ${p.row.anonymized ? t("T-223") : p.row.name}`,
        t("T-3436", { n: p.total }),
      ),
    );
}

function scoreLines(entry: ReturnType<typeof committeeEntries>[number]): string {
  const [raw, adjustment, score, occasions] = tList("T-2608");
  const members = t("T-3568"),
    attendance = t("T-3569"),
    normalized = t("T-3563"),
    contribution = t("T-3564");
  const rows = [
    [raw, entry.rawScore],
    [adjustment, entry.adjustment],
    [score, entry.attendanceScore],
    [occasions, entry.occasions],
    ...(entry.rankingMetric === "COMBINED"
      ? [
          [t("T-3559"), entry.ghAverage],
          [t("T-3560"), entry.activeMembers],
          [t("T-3561"), entry.ghTotal],
          [`${members} · ${normalized}`, entry.ghNormalized],
          [`${members} · ${contribution}`, entry.ghContribution],
          [`${attendance} · ${normalized}`, entry.attendanceNormalized],
          [`${attendance} · ${contribution}`, entry.attendanceContribution],
        ]
      : []),
  ];
  return rows.map(([label, value]) => `${label} · ${value ?? t("T-3574")}`).join("\n");
}

async function committeeRanking(committees: Committees): Promise<MobileRow[]> {
  if (!committees.length) return [];
  const current = await listCommitteesByIds(committees.map((v) => v.row.committeeId));
  const names = new Map(current.map((c) => [c.id, c.name]));
  return committeeEntries(committees, names).map((entry) => ({
    id: entry.id,
    title: `${entry.rank}. ${entry.name}`,
    meta: entry.score,
    detail: scoreLines(entry),
  }));
}

function balanceSection(
  term: Term,
  balance: number,
  position: Position | null,
  cutoffs: Cutoffs,
): MobileSection {
  const standing = term.pointsClosedAt
    ? t("T-549", { fecha: formatDate(term.pointsClosedAt) })
    : levelText(levelFor(balance, cutoffs));
  return {
    id: "balance",
    style: "feature",
    rows: [
      textRow("balance", t("T-081", { n: balance }), standing),
      textRow(
        "rank",
        position?.rank ? t("T-540", { puesto: position.rank, total: position.of }) : t("T-541"),
      ),
    ],
  };
}

async function points(actor: Actor, url: URL, enabled: boolean): Promise<MobileScreen> {
  const id = actor.personId;
  const [terms, current, member, config] = await Promise.all([
    listAllTerms(),
    getCurrentTerm(),
    getMembershipRef(id),
    requireConfig("points.levels"),
  ]);
  const term = terms.find((item) => item.id === url.searchParams.get("semestre")) ?? current;
  if (!term)
    return {
      title: t("T-080"),
      sections: [
        { id: "empty", rows: [textRow("empty", t("T-548")), link("/app/juegos", t("T-2625"))] },
      ],
    };
  const board = url.searchParams.get("tablero");
  const ranks = peopleBoards(term.id);
  const [balance, entries, position, assembly, streak, rewards, next, unseen, people, committees] =
    await Promise.all([
      balanceFor(id, term.id),
      listEntriesFor(id, term.id),
      member ? ranks.position(id, member.firstTermId) : null,
      assemblyStatusFor(id, term),
      getPresenceStreak(id, term.id),
      listRewardsFor(id, term.id),
      enabled && member ? nextChallengeForMember(id, term.id) : null,
      enabled ? unseenBadgesFor(id) : [],
      board === "comites" ? [] : ranks.rank(board === "veteranos" ? "VETERAN" : "NEW"),
      board === "comites" ? rankCommittees(term.id) : [],
    ]);
  const cutoffs = levelCutoffsForTerm(term, config),
    boards = tLabels("T-083", BOARDS);
  const ranking = board === "comites" ? await committeeRanking(committees) : peopleRanking(people);
  return {
    title: t("T-080"),
    eyebrow: term.code,
    sections: [
      ...unseenSection(unseen),
      balanceSection(term, balance, position, cutoffs),
      ...termsSection(
        "semester",
        terms,
        ({ id }) => `${base}?semestre=${id}&tablero=${board ?? "nuevos"}`,
      ),
      ...rewardsSection(rewards, balance),
      {
        id: "levels",
        title: t("T-3435"),
        rows: cutoffs.map((limit, i) =>
          textRow(String(i), pointLevelLabel(i), t("T-3436", { n: limit })),
        ),
      },
      { id: "streak", title: t("T-3440"), rows: streakRows(streak) },
      ...(enabled && member
        ? [
            {
              id: "next",
              title: t("T-2445"),
              rows: [next ? challengeRow(next) : textRow("empty", t("T-2447"))],
            },
          ]
        : []),
      {
        id: "games",
        title: t("T-2621"),
        rows: [
          link("/app/juegos", t("T-2625"), t("T-3429")),
          link("/app/juegos/wordle", t("T-1257")),
        ],
      },
      entriesSection(entries),
      assembliesSection(assembly),
      {
        id: "boards",
        title: t("T-539"),
        rows: BOARDS.map((key) => link(`${base}?semestre=${term.id}&tablero=${key}`, boards[key])),
      },
      { id: "ranking", rows: rowsOr(ranking, t("T-542")) },
    ],
  };
}

const familyDescriptions = {
  EN_PARCHE: "T-2474",
  EXPLORADOR: "T-2476",
  RELAMPAGO: "T-2478",
  PALABRA_A_PALABRA: "T-2480",
} as const;

function levelDetail(
  family: Collection["families"][number]["family"],
  { badge, achievement, origin }: Collection["families"][number]["levels"][number],
): string {
  if (!achievement) return t("T-2484", { condición: badgeCondition(family, badge.level) });
  if (achievement.revokedAt)
    return t("T-2488", {
      motivo: achievement.revokeReason ?? t(familyDescriptions[family]),
    });
  return t("T-2485", { fecha: formatDate(achievement.unlockedAt), origen: origin });
}

async function badges(actor: Actor, url: URL): Promise<MobileScreen> {
  const selected = url.searchParams.get("semestre"),
    [data, terms] = await Promise.all([
      collectionFor(actor.personId, { termId: selected }),
      listAllTerms(),
    ]);
  const names = tLabels("T-2473", BADGE_FAMILIES);
  function feature(id: string, featured: boolean) {
    return {
      id: "rewards.feature",
      label: t(featured ? "T-2492" : "T-2491"),
      values: { achievementId: id, featured: featured ? "0" : "1", semester: selected ?? "" },
    };
  }
  const sections = unseenSection(data.unseen);
  if (data.terms.length)
    sections.push({
      id: "semesters",
      title: t("T-2489"),
      rows: [
        link(collection, t("T-2490")),
        ...terms
          .filter((term) => data.terms.includes(term.id))
          .map((term) => link(`${collection}?semestre=${term.id}`, term.code)),
      ],
    });
  for (const { family, levels, progress } of data.families)
    sections.push({
      id: family,
      title: names[family],
      rows: [
        textRow(
          "progress",
          t("T-2483", {
            n: progress.current,
            total: progress.next ?? levels.at(-1)?.badge.threshold ?? progress.current,
          }),
        ),
        ...levels.map((level) => {
          const { badge, achievement } = level;
          const live = achievement && !achievement.revokedAt ? achievement : null;
          return {
            id: badge.id,
            title: badge.name,
            emblem: emblem(badge, !!live),
            meta: t("T-2482", { nivel: badge.level }),
            detail: levelDetail(family, level),
            action: live ? feature(live.id, !!live.featuredPosition) : undefined,
          };
        }),
      ],
    });
  if (data.specials.length)
    sections.push({
      id: "special",
      title: names.SPECIAL,
      rows: data.specials.map(({ achievement, badge, origin }) => ({
        id: achievement.id,
        title: badge.name,
        emblem: emblem(badge, !achievement.revokedAt),
        detail: lines(
          t("T-2501", { origen: origin }),
          t("T-2485", { fecha: formatDate(achievement.unlockedAt), origen: origin }),
        ),
      })),
    });
  return { title: t("T-2471"), subtitle: `${t("T-2472")} ${t("T-2494")}`, sections };
}

export const rewardsActions: Record<string, MobileCommand> = {
  ...challengeActions,
  "rewards.claim": commandAt(base, async (who, v) => {
    if (!v.rewardId || v.rewardId.length > 64) throw new DomainError(t("T-032"));
    await claimRewardAs(who, v.rewardId);
  }),
  "rewards.feature": {
    path: collection,
    async run(actor, v) {
      if (!v.achievementId || !["0", "1"].includes(v.featured ?? ""))
        throw new DomainError(t("T-032"));
      await setFeaturedAs(await actorContext(actor), {
        achievementId: v.achievementId,
        featured: v.featured === "1",
      });
      revalidatePath(collection);
      revalidatePath("/app/personas");
      return collection + (v.semester ? `?semestre=${encodeURIComponent(v.semester)}` : "");
    },
  },
  "rewards.seen": commandAt(collection, async (who, v) => {
    if (!v.achievementId) throw new DomainError(t("T-032"));
    await markSeenAs(who, [v.achievementId]);
    revalidatePath(collection);
    revalidatePath(base);
  }),
};
export async function resolveRewardsScreen(actor: Actor, url: URL): Promise<MobileScreen | null> {
  if (url.pathname === "/app/permanencia") return permanenceScreen(actor, url);
  if (url.pathname === "/app/semestre") return semesterScreen(actor, url);
  const detail = /^\/app\/gh-points\/retos\/([a-z0-9]{10,40})$/.exec(url.pathname)?.[1];
  if (!HREFS.some((path) => path === url.pathname) && !detail) return null;
  const enabled = (await loadGamificationSettings()).enabled;
  let screen: MobileScreen | null = null;
  if (url.pathname === base || !enabled) screen = await points(actor, url, enabled);
  else if (url.pathname === challengesPath) screen = await challengeList(actor, url);
  else if (url.pathname === boostersPath) screen = await boosterScreen(actor);
  else if (url.pathname === collection) screen = await badges(actor, url);
  else if (detail) screen = await challengeDetail(actor, detail);
  if (screen && enabled) {
    const names = tLabels("T-2402", HREFS);
    screen.links = HREFS.map((path) => ({ id: path, title: names[path], href: path }));
  }
  return screen;
}
