import { revalidatePath } from "next/cache";
import { actorContext } from "@/app/_lib/actor";
import {
  badgeCondition,
  familyDescription,
  familyProgress,
  pointLevelLabel,
} from "@/app/_lib/point-labels";
import { POINT_BOARDS, POINT_PATHS } from "@/app/_lib/point-routes";
import { loadPoints } from "@/app/_reads/points";
import type { Actor } from "@/modules/identity";
import {
  ASSEMBLY_KINDS,
  attendedRequired,
  BADGE_FAMILIES,
  claimRewardAs,
  collectionFor,
  loadGamificationSettings,
  markSeenAs,
  POINT_ENTRY_KINDS,
  requiredTotal,
  setFeaturedAs,
} from "@/modules/participation";
import { presenceTexts } from "@/modules/participation/components/presence-texts";
import { listAllTerms } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { commandAt } from "./commands";
import {
  dots,
  emblem,
  filledSection,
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

const [base, challengesPath, boostersPath, collection] = POINT_PATHS;

type Loaded<Read extends (...args: never[]) => unknown> = Awaited<ReturnType<Read>>;
type Points = NonNullable<Loaded<typeof loadPoints>>;
type Collection = Loaded<typeof collectionFor>;

function unseenSection(items: Collection["unseen"]): MobileSection[] {
  return filledSection(
    "new-badges",
    t("T-2471"),
    items.map(({ achievement, badge }) => ({
      id: achievement.id,
      title: badge.name,
      emblem: emblem(badge, { unlocked: true }),
      detail: t("T-2482", { nivel: badge.level }),
      action: {
        id: "rewards.seen",
        label: tList("T-5058")[2],
        values: { achievementId: achievement.id },
      },
    })),
  );
}

function levelText({ index, remaining }: Points["level"]): string {
  return dots(
    t("T-535", { nivel: pointLevelLabel(index) }),
    remaining === null
      ? t("T-537")
      : t("T-536", { n: remaining, nivel: pointLevelLabel(index + 1) }),
  );
}

function rewardsSection(rewards: Points["rewards"], balance: number): MobileSection[] {
  const [title, claim, claimed, delivered] = tList("T-4978");
  return filledSection(
    "rewards",
    title,
    rewards.map((r) => {
      const open = !r.claimedAt && !r.deliveredAt;
      const missing = r.points - balance;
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
  );
}

function streakRows(streak: Points["streak"]): MobileRow[] {
  const texts = presenceTexts(streak);
  if (texts.unavailable) return [textRow("empty", texts.unavailable)];
  return [
    textRow("current", t("T-3411"), texts.current),
    textRow("best", t("T-3412"), texts.longest),
    textRow("week", texts.week, texts.bonus),
    ...texts.pause.map(({ id, text }) => textRow(id, text)),
    textRow("how", t("T-3449"), t("T-3450")),
  ];
}

function entriesSection(entries: Points["entries"]): MobileSection {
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
}: Points["assemblies"]): MobileSection {
  const kinds = tLabels("T-546", ASSEMBLY_KINDS);
  const [signed, pending, absent] = tList("T-547");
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

function peopleRanking(people: Points["people"]): MobileRow[] {
  return people.map((p) =>
    textRow(
      p.row.personId,
      `${p.rank}. ${p.row.anonymized ? t("T-223") : p.row.name}`,
      t("T-3436", { n: p.total }),
    ),
  );
}

function scoreLines(entry: Points["committees"][number]): string {
  const [raw, adjustment, score, occasions] = tList("T-2608");
  const members = t("T-3568");
  const attendance = t("T-3569");
  const normalized = t("T-3563");
  const contribution = t("T-3564");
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

function committeeRanking(committees: Points["committees"]): MobileRow[] {
  return committees.map((entry) => ({
    id: entry.id,
    title: `${entry.rank}. ${entry.name}`,
    meta: entry.score,
    detail: scoreLines(entry),
  }));
}

function balanceSection({ term, balance, position, level }: Points): MobileSection {
  const standing = term.pointsClosedAt
    ? t("T-549", { fecha: formatDate(term.pointsClosedAt) })
    : levelText(level);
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

async function pointsScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const board = url.searchParams.get("tablero");
  const loaded = await loadPoints(actor.personId, url.searchParams.get("semestre"), board);
  if (!loaded)
    return {
      title: t("T-080"),
      sections: [
        { id: "empty", rows: [textRow("empty", t("T-548")), link("/app/juegos", t("T-2625"))] },
      ],
    };
  const { terms, term, cutoffs, nextChallenge } = loaded;
  const boards = tLabels("T-083", POINT_BOARDS);
  return {
    title: t("T-080"),
    eyebrow: term.code,
    sections: [
      ...unseenSection(loaded.unseen),
      balanceSection(loaded),
      ...termsSection(
        "semester",
        terms,
        ({ id }) => `${base}?semestre=${id}&tablero=${board ?? "nuevos"}`,
      ),
      ...rewardsSection(loaded.rewards, loaded.balance),
      {
        id: "levels",
        title: t("T-3435"),
        rows: cutoffs.map((limit, i) =>
          textRow(String(i), pointLevelLabel(i), t("T-3436", { n: limit })),
        ),
      },
      { id: "streak", title: t("T-3440"), rows: streakRows(loaded.streak) },
      ...(loaded.showNextChallenge
        ? [
            {
              id: "next",
              title: t("T-2445"),
              rows: [nextChallenge ? challengeRow(nextChallenge) : textRow("empty", t("T-2447"))],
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
      entriesSection(loaded.entries),
      assembliesSection(loaded.assemblies),
      {
        id: "boards",
        title: t("T-539"),
        rows: POINT_BOARDS.map((key) =>
          link(`${base}?semestre=${term.id}&tablero=${key}`, boards[key]),
        ),
      },
      {
        id: "ranking",
        rows: rowsOr(
          [...committeeRanking(loaded.committees), ...peopleRanking(loaded.people)],
          t("T-542"),
        ),
      },
    ],
  };
}

function levelDetail(
  family: Collection["families"][number]["family"],
  { badge, achievement, origin }: Collection["families"][number]["levels"][number],
): string {
  if (!achievement) return t("T-2484", { condición: badgeCondition(family, badge.level) });
  if (achievement.revokedAt)
    return t("T-2488", {
      motivo: achievement.revokeReason ?? familyDescription(family),
    });
  return t("T-2485", { fecha: formatDate(achievement.unlockedAt), origen: origin });
}

async function badgesScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const selected = url.searchParams.get("semestre");
  const [data, terms] = await Promise.all([
    collectionFor(actor.personId, { termId: selected }),
    listAllTerms(),
  ]);
  const names = tLabels("T-2473", BADGE_FAMILIES);
  function featureAction(id: string, featured: boolean) {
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
  for (const item of data.families) {
    const { family, levels } = item;
    sections.push({
      id: family,
      title: names[family],
      rows: [
        textRow("progress", familyProgress(item).text),
        ...levels.map((level) => {
          const { badge, achievement } = level;
          const live = achievement && !achievement.revokedAt ? achievement : null;
          return {
            id: badge.id,
            title: badge.name,
            emblem: emblem(badge, { unlocked: !!live }),
            meta: t("T-2482", { nivel: badge.level }),
            detail: levelDetail(family, level),
            action: live ? featureAction(live.id, !!live.featuredPosition) : undefined,
          };
        }),
      ],
    });
  }
  if (data.specials.length)
    sections.push({
      id: "special",
      title: names.SPECIAL,
      rows: data.specials.map(({ achievement, badge, origin }) => ({
        id: achievement.id,
        title: badge.name,
        emblem: emblem(badge, { unlocked: !achievement.revokedAt }),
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
  if (!POINT_PATHS.some((path) => path === url.pathname) && !detail) return null;
  const { enabled } = await loadGamificationSettings();
  let screen: MobileScreen | null = null;
  if (url.pathname === base || !enabled) screen = await pointsScreen(actor, url);
  else if (url.pathname === challengesPath) screen = await challengeList(actor, url);
  else if (url.pathname === boostersPath) screen = await boosterScreen(actor);
  else if (url.pathname === collection) screen = await badgesScreen(actor, url);
  else if (detail) screen = await challengeDetail(actor, detail);
  if (screen && enabled) {
    const names = tLabels("T-2402", POINT_PATHS);
    screen.links = POINT_PATHS.map((path) => ({ id: path, title: names[path], href: path }));
  }
  return screen;
}
