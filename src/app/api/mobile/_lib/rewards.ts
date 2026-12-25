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
import { FAMILY_ELEMENT } from "@/modules/participation/components/badge-element";
import { presencePauseText } from "@/modules/participation/components/PresenceStreak";
import { getMembershipRef, listCommitteesByIds } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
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
import {
  boosterScreen,
  challengeActions,
  challengeDetail,
  challengeList,
  challengeRow,
} from "./rewards-challenges";
import { permanenceScreen, semesterScreen } from "./rewards-semester";

const base = "/app/gh-points",
  collection = `${base}/coleccion`;
function unseenSection(items: Awaited<ReturnType<typeof unseenBadgesFor>>): MobileSection[] {
  if (!items.length) return [];
  return [
    {
      id: "new-badges",
      title: t("T-2471"),
      rows: items.map((item) => ({
        id: item.achievement.id,
        title: item.badge.name,
        emblem: {
          element: FAMILY_ELEMENT[item.badge.family],
          level: item.badge.level,
          unlocked: true,
        },
        detail: t("T-2482", { nivel: item.badge.level }),
        action: {
          id: "rewards.seen",
          label: tList("T-5058")[2],
          values: { achievementId: item.achievement.id },
        },
      })),
    },
  ];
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
  const board = url.searchParams.get("tablero"),
    route = `${base}?semestre=${term.id}`;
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
    level = levelFor(balance, cutoffs),
    kindLabels = tLabels("T-085", POINT_ENTRY_KINDS);
  const [title, claim, claimed, delivered] = tList("T-4978");
  const sections: MobileSection[] = [
    ...unseenSection(unseen),
    {
      id: "balance",
      style: "feature",
      rows: [
        textRow(
          "balance",
          t("T-081", { n: balance }),
          term.pointsClosedAt
            ? t("T-549", { fecha: formatDate(term.pointsClosedAt) })
            : [
                t("T-535", { nivel: pointLevelLabel(level.index) }),
                level.remaining !== null
                  ? t("T-536", { n: level.remaining, nivel: pointLevelLabel(level.index + 1) })
                  : t("T-537"),
              ].join(" · "),
        ),
        textRow(
          "rank",
          position?.rank ? t("T-540", { puesto: position.rank, total: position.of }) : t("T-541"),
        ),
      ],
    },
  ];
  if (terms.length > 1)
    sections.push({
      id: "semester",
      title: t("T-550"),
      rows: terms.map((item) =>
        link(`${base}?semestre=${item.id}&tablero=${board ?? "nuevos"}`, item.code),
      ),
    });
  if (rewards.length)
    sections.push({
      id: "rewards",
      title,
      rows: rewards.map((r) => ({
        id: r.id,
        title: r.title,
        detail: r.description ?? undefined,
        meta: [
          t("T-3436", { n: r.points }),
          r.deliveredAt
            ? delivered
            : r.claimedAt
              ? claimed
              : balance < r.points
                ? t("T-4979", { n: r.points - balance })
                : null,
        ]
          .filter(Boolean)
          .join(" · "),
        action:
          !r.claimedAt && !r.deliveredAt && balance >= r.points
            ? { id: "rewards.claim", label: claim, values: { rewardId: r.id } }
            : undefined,
      })),
    });
  sections.push({
    id: "levels",
    title: t("T-3435"),
    rows: cutoffs.map((limit, i) =>
      textRow(String(i), pointLevelLabel(i), t("T-3436", { n: limit })),
    ),
  });
  if (streak) {
    const rows: MobileRow[] = [];
    if (streak.launched && streak.recognitionAvailable) {
      const labels = {
        COMPLETED: "T-3443",
        PENDING: "T-3444",
        PAUSED: "T-3445",
        MISSED: "T-3446",
      } as const;
      rows.push(
        textRow(
          "current",
          t("T-3411"),
          t(streak.currentStreak === 1 ? "T-3456" : "T-3442", { n: streak.currentStreak }),
        ),
        textRow(
          "best",
          t("T-3412"),
          t(streak.longestStreak === 1 ? "T-3456" : "T-3442", { n: streak.longestStreak }),
        ),
        textRow(
          "week",
          t(labels[streak.weekStatus]),
          t(streak.weekStatus === "COMPLETED" ? "T-3447" : "T-3448", {
            n: streak.weekStatus === "COMPLETED" ? streak.bonus : streak.nextBonus,
          }),
        ),
      );
      if (streak.weekStatus === "PAUSED")
        rows.push(
          ...(streak.weekPauseReasons?.length
            ? streak.weekPauseReasons.map((reason) => textRow(reason, presencePauseText(reason)))
            : [textRow("pause", t("T-3475"))]),
        );
      rows.push(textRow("how", t("T-3449"), t("T-3450")));
    } else rows.push(textRow("empty", t(streak.recognitionAvailable ? "T-3462" : "T-3469")));
    sections.push({ id: "streak", title: t("T-3440"), rows });
  }
  if (enabled && member)
    sections.push({
      id: "next",
      title: t("T-2445"),
      rows: [next ? challengeRow(next) : textRow("empty", t("T-2447"))],
    });
  sections.push(
    {
      id: "games",
      title: t("T-2621"),
      rows: [
        link("/app/juegos", t("T-2625"), t("T-3429")),
        link("/app/juegos/wordle", t("T-1257")),
      ],
    },
    {
      id: "entries",
      title: t("T-538"),
      rows: entries.length
        ? entries.map((e) => ({
            id: e.id,
            title: kindLabels[e.kind],
            detail: e.reason,
            meta: `${formatDateTime(e.createdAt)} · ${e.points < 0 ? "" : "+"}${e.points}`,
          }))
        : [textRow("empty", t("T-086"))],
    },
  );
  const aKind = tLabels("T-546", ASSEMBLY_KINDS),
    [signed, pending, absent] = tList("T-547");
  sections.push({
    id: "assemblies",
    title: t("T-544"),
    rows: [
      textRow(
        "count",
        t("T-545", {
          n: attendedRequired(assembly.requirement, assembly.compliance),
          total: requiredTotal(assembly.requirement),
        }),
      ),
      ...assembly.assemblies.map((a) => ({
        id: a.occasion.id,
        title: a.occasion.title,
        detail:
          aKind[a.occasion.assemblyKind ?? "ORDINARY"] +
          " · " +
          formatDateTime(a.occasion.startsAt),
        meta:
          a.status === "APPROVED"
            ? signed
            : a.occasion.checkInClosesAt < new Date()
              ? absent
              : pending,
      })),
    ],
  });
  const boardLabels = tLabels("T-083", BOARDS),
    ranking: MobileRow[] = people
      .filter((p) => p.total > 0)
      .slice(0, 10)
      .map((p) =>
        textRow(
          p.row.personId,
          `${p.rank}. ${p.row.anonymized ? t("T-223") : p.row.name}`,
          t("T-3436", { n: p.total }),
        ),
      );
  if (committees.length) {
    const currentNames = new Map(
      (await listCommitteesByIds(committees.map((v) => v.row.committeeId))).map((c) => [
        c.id,
        c.name,
      ]),
    );
    const [raw, adjustment, score, occasions] = tList("T-2608");
    const none = t("T-3574");
    for (const entry of committeeEntries(committees, currentNames)) {
      const rows: Array<[string, string | number]> = [
        [raw, entry.rawScore],
        [adjustment, entry.adjustment],
        [score, entry.attendanceScore],
        [occasions, entry.occasions],
      ];
      if (entry.rankingMetric === "COMBINED")
        rows.push(
          [t("T-3559"), entry.ghAverage ?? none],
          [t("T-3560"), entry.activeMembers ?? none],
          [t("T-3561"), entry.ghTotal ?? none],
          [t("T-3568") + " · " + t("T-3563"), entry.ghNormalized ?? none],
          [t("T-3568") + " · " + t("T-3564"), entry.ghContribution ?? none],
          [t("T-3569") + " · " + t("T-3563"), entry.attendanceNormalized ?? none],
          [t("T-3569") + " · " + t("T-3564"), entry.attendanceContribution ?? none],
        );
      ranking.push({
        id: entry.id,
        title: `${entry.rank}. ${entry.name}`,
        meta: entry.score,
        detail: rows.map(([label, value]) => `${label} · ${value}`).join("\n"),
      });
    }
  }
  sections.push(
    {
      id: "boards",
      title: t("T-539"),
      rows: BOARDS.map((key) => link(`${route}&tablero=${key}`, boardLabels[key])),
    },
    { id: "ranking", rows: ranking.length ? ranking : [textRow("empty", t("T-542"))] },
  );
  return { title: t("T-080"), eyebrow: term.code, sections };
}
async function badges(actor: Actor, url: URL): Promise<MobileScreen> {
  const selected = url.searchParams.get("semestre"),
    [data, terms] = await Promise.all([
      collectionFor(actor.personId, { termId: selected }),
      listAllTerms(),
    ]);
  const names = tLabels("T-2473", BADGE_FAMILIES);
  const descriptions = {
    EN_PARCHE: "T-2474",
    EXPLORADOR: "T-2476",
    RELAMPAGO: "T-2478",
    PALABRA_A_PALABRA: "T-2480",
  } as const;
  const sections: MobileSection[] = [...unseenSection(data.unseen)];
  function feature(id: string, featured: boolean) {
    return {
      id: "rewards.feature",
      label: t(featured ? "T-2492" : "T-2491"),
      values: { achievementId: id, featured: featured ? "0" : "1", semester: selected ?? "" },
    };
  }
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
  for (const f of data.families) {
    sections.push({
      id: f.family,
      title: names[f.family],
      rows: [
        textRow(
          "progress",
          t("T-2483", {
            n: f.progress.current,
            total: f.progress.next ?? f.levels.at(-1)?.badge.threshold ?? f.progress.current,
          }),
        ),
        ...f.levels.map((l) => ({
          id: l.badge.id,
          title: l.badge.name,
          emblem: {
            element: FAMILY_ELEMENT[l.badge.family],
            level: l.badge.level,
            unlocked: !!l.achievement && !l.achievement.revokedAt,
          },
          meta: t("T-2482", { nivel: l.badge.level }),
          detail: l.achievement
            ? l.achievement.revokedAt
              ? t("T-2488", { motivo: l.achievement.revokeReason ?? t(descriptions[f.family]) })
              : t("T-2485", { fecha: formatDate(l.achievement.unlockedAt), origen: l.origin })
            : t("T-2484", { condición: badgeCondition(f.family, l.badge.level) }),
          action:
            l.achievement && !l.achievement.revokedAt
              ? feature(l.achievement.id, !!l.achievement.featuredPosition)
              : undefined,
        })),
      ],
    });
  }
  if (data.specials.length)
    sections.push({
      id: "special",
      title: names.SPECIAL,
      rows: data.specials.map((s) => ({
        id: s.achievement.id,
        title: s.badge.name,
        emblem: {
          element: FAMILY_ELEMENT[s.badge.family],
          level: s.badge.level,
          unlocked: !s.achievement.revokedAt,
        },
        detail: [
          t("T-2501", { origen: s.origin }),
          t("T-2485", { fecha: formatDate(s.achievement.unlockedAt), origen: s.origin }),
        ].join("\n"),
      })),
    });
  return { title: t("T-2471"), subtitle: `${t("T-2472")} ${t("T-2494")}`, sections };
}
export const rewardsActions: Record<string, MobileCommand> = {
  ...challengeActions,
  "rewards.claim": {
    path: base,
    async run(actor, v) {
      if (!v.rewardId || v.rewardId.length > 64) throw new DomainError(t("T-032"));
      await claimRewardAs(await actorContext(actor), v.rewardId);
      return base;
    },
  },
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
  "rewards.seen": {
    path: collection,
    async run(actor, v) {
      if (!v.achievementId) throw new DomainError(t("T-032"));
      await markSeenAs(await actorContext(actor), [v.achievementId]);
      revalidatePath(collection);
      revalidatePath(base);
      return collection;
    },
  },
};
export async function resolveRewardsScreen(actor: Actor, url: URL): Promise<MobileScreen | null> {
  if (url.pathname === "/app/permanencia") return permanenceScreen(actor, url);
  if (url.pathname === "/app/semestre") return semesterScreen(actor, url);
  const detail = /^\/app\/gh-points\/retos\/([a-z0-9]{10,40})$/.exec(url.pathname)?.[1];
  if (!HREFS.some((path) => path === url.pathname) && !detail) return null;
  const enabled = (await loadGamificationSettings()).enabled;
  let screen: MobileScreen | null = null;
  if (url.pathname === base || !enabled) screen = await points(actor, url, enabled);
  else if (url.pathname === HREFS[1]) screen = await challengeList(actor, url);
  else if (url.pathname === HREFS[2]) screen = await boosterScreen(actor);
  else if (url.pathname === collection) screen = await badges(actor, url);
  else if (detail) screen = await challengeDetail(actor, detail);
  if (screen && enabled) {
    const names = tLabels("T-2402", HREFS);
    screen.links = HREFS.map((path) => ({ id: path, title: names[path], href: path }));
  }
  return screen;
}
