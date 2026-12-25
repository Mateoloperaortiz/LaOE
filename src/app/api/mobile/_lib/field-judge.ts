import { z } from "zod";
import { sessionActorContext } from "@/app/_lib/actor";
import {
  competitionRoles,
  declarePowerAs,
  getCompetition,
  type JudgeMatchupPowers,
  judgeView,
  LATE_START_SECONDS,
  type MatchupView,
  matchupStage,
  OUTCOME_BUTTON_ORDER,
  outcomeLabel,
  POWER_EFFECTS,
  POWER_TYPES,
  powerName,
  recordResultAs,
  revertPowerUseAs,
  startMatchupAs,
} from "@/modules/competition";
import type { Actor } from "@/modules/identity";
import { canParticipate } from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatTime } from "@/shared/lib/dates";
import { generatedIdSchema } from "@/shared/lib/record-id";
import { denied } from "./commands";
import {
  emptySection,
  lines,
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  textRow,
} from "./model";

const judgePath = (id: string) => `/admin/the-games/${id}/juez`;
async function judgeAccess(actor: Actor, id: string) {
  if (!canParticipate(actor.membershipStatus)) return null;
  const game = await getCompetition(id);
  if (!game) return null;
  const roles = await competitionRoles(actor, id);
  return roles.operator || roles.judgeBaseIds.length ? { game, roles } : null;
}
const sides = ["A", "B"] as const;
type Side = (typeof sides)[number];
type PowerUse = JudgeMatchupPowers["uses"][number];

const teamOf = (m: MatchupView, side: Side) => (side === "A" ? m.teamA : m.teamB);

/** Una acción del juez, que confirma lo que dice el detalle de la fila. */
function confirmRow(
  command: "declare" | "withdraw" | "start" | "result",
  row: { id: string; title: string; detail: string },
  label: string,
  values: Record<string, string>,
): MobileRow {
  return {
    ...row,
    action: {
      id: `judge.${command}`,
      label,
      values,
      fields: [{ name: "confirm", type: "checkbox", label: row.detail, required: true }],
    },
  };
}

function declareRows(
  target: { competitionId: string; matchupId: string },
  matchup: MatchupView,
  powers: JudgeMatchupPowers | undefined,
): MobileRow[] {
  return sides.flatMap((side) => {
    const team = teamOf(matchup, side);
    const own = powers?.uses.find((u) => u.side === side);
    const available = powers?.available[side] ?? [];
    if (own) {
      const power = powerName(own.power);
      const withdraw = t("T-3103");
      return [
        textRow(
          own.id,
          `${power} · ${team.name}`,
          t("T-3102", { hora: formatTime(own.receivedAt) }),
        ),
        confirmRow(
          "withdraw",
          { id: `withdraw/${own.id}`, title: withdraw, detail: `${team.name} · ${power}` },
          withdraw,
          { ...target, useId: own.id },
        ),
      ];
    }
    if (!available.length) return [textRow(`none-${side}`, team.name, t("T-3097"))];
    return available.map((p) => {
      const power = powerName(p.power);
      return confirmRow(
        "declare",
        {
          id: `declare/${side}/${p.power}`,
          title: t("T-3098", { poder: power, n: p.count }),
          detail: t("T-3099", { poder: power, equipo: team.name }),
        },
        t("T-3101"),
        { ...target, teamId: team.id, power: p.power },
      );
    });
  });
}

function powerUseRows(matchup: MatchupView, use: PowerUse, now: string): MobileRow[] {
  const power = powerName(use.power);
  const title = t("T-3118", { poder: power, equipo: teamOf(matchup, use.side).name });
  if (use.state !== "ACTIVE")
    return [textRow(use.id, title, tLabels("T-3047", POWER_EFFECTS)[use.state])];
  const rows = [textRow(use.id, title)];
  const rival = teamOf(matchup, use.side === "A" ? "B" : "A").name;
  if (use.power === "LATE_START" && matchup.startedAt && !matchup.outcome)
    rows.push({
      id: `late-${use.id}`,
      title: rival,
      timer: {
        ends: new Date(matchup.startedAt.getTime() + LATE_START_SECONDS * 1000).toISOString(),
        now,
        left: t("T-3108", { equipo: rival }),
        done: t("T-3109", { equipo: rival }),
      },
    });
  if (use.power === "ONE_PLAYER_DOWN")
    rows.push(textRow(`down-${use.id}`, t("T-3110", { equipo: rival })));
  return rows;
}

function breakdownRows(matchup: MatchupView): MobileRow[] {
  const powerDetail = matchup.powerDetail;
  if (!powerDetail) return [];
  return [
    textRow(
      "detail",
      t("T-3112", {
        cancha: outcomeLabel(matchup, powerDetail.sporting),
        oficial: outcomeLabel(matchup, powerDetail.official),
      }),
    ),
    ...sides.map((side) => {
      const { total, base, bonus } = powerDetail.teams[side];
      const team = teamOf(matchup, side).name;
      return textRow(
        `score-${side}`,
        bonus > 0
          ? t("T-3113", { equipo: team, total, base, bono: bonus })
          : t("T-3114", { equipo: team, total }),
      );
    }),
  ];
}

function matchupSection(
  competitionId: string,
  matchup: MatchupView,
  powers: JudgeMatchupPowers | undefined,
  now: string,
): MobileSection {
  const uses = powers?.uses ?? [];
  const normal = matchup.base.kind === "NORMAL";
  const target = { competitionId, matchupId: matchup.id };
  const stage = matchupStage(matchup, powers);
  const rows: MobileRow[] = [
    textRow(
      "teams",
      sides
        .map((side) => `${teamOf(matchup, side).number}. ${teamOf(matchup, side).name}`)
        .join(" · "),
      normal ? undefined : tList("T-2824")[1],
    ),
  ];
  if (stage.powers)
    rows.push(
      ...declareRows(target, matchup, powers),
      confirmRow(
        "start",
        { id: "start", title: t("T-3104"), detail: t("T-3105") },
        t("T-3106"),
        target,
      ),
    );
  else {
    if (matchup.startedAt && !matchup.outcome)
      rows.push(textRow("started", t("T-3107", { hora: formatTime(matchup.startedAt) })));
    rows.push(...uses.flatMap((use) => powerUseRows(matchup, use, now)));
  }
  if (stage.confirmFirst) rows.push(textRow("confirm-first", t("T-3201")));
  if (stage.results)
    for (const outcome of OUTCOME_BUTTON_ORDER) {
      const preview = powers?.preview?.[outcome];
      const result = outcomeLabel(matchup, outcome);
      const detail = lines(
        t("T-3196", { resultado: result }),
        preview &&
          t("T-3111", {
            resultado: outcomeLabel(matchup, preview.official),
            puntosA: preview.points.a,
            puntosB: preview.points.b,
          }),
        stage.powers && t("T-3197"),
      );
      rows.push(
        confirmRow("result", { id: `result/${outcome}`, title: result, detail }, t("T-3198"), {
          ...target,
          outcome,
        }),
      );
    }
  if (stage.locked && matchup.outcome)
    rows.push(
      textRow("locked", t("T-3199", { resultado: outcomeLabel(matchup, matchup.outcome) })),
    );
  rows.push(...breakdownRows(matchup));
  return { id: matchup.id, title: matchup.base.name, rows };
}
export async function judgeScreen(actor: Actor, id: string): Promise<MobileScreen | null> {
  const access = await judgeAccess(actor, id);
  if (!access) return null;
  const view = await judgeView(id, actor.personId);
  const now = new Date().toISOString();
  const [, grader, overseer, VAR] = tList("T-3155");
  const sections: MobileSection[] = [];
  for (const base of view.bases) {
    const crew = view.crew.get(base.id);
    if (crew)
      sections.push({
        id: base.id,
        title: t("T-3161", { base: base.name }),
        rows: (
          [
            [grader, crew.GRADER],
            [overseer, crew.OVERSEER],
            [VAR, crew.VAR],
          ] as const
        ).flatMap(([label, names]) =>
          names.length ? [textRow(label, label, names.join(", "))] : [],
        ),
      });
  }
  if (view.debts.length)
    sections.push({
      id: "debt",
      rows: view.debts.map((d) =>
        textRow(d.matchupId, t("T-3195", { n: d.number, base: d.baseName })),
      ),
    });
  if (view.current && view.currentMatchups.length) {
    const [left, done] = tList("T-2881");
    sections.push({
      id: "rotation",
      style: "card",
      rows: [
        {
          id: "current",
          title: t("T-2837", { n: view.current.number, dia: view.current.day }),
          ...(view.current.endsAt
            ? { timer: { now, ends: view.current.endsAt.toISOString(), left, done } }
            : {}),
        },
      ],
    });
    for (const matchup of view.currentMatchups) {
      const section = matchupSection(id, matchup, view.powers.get(matchup.id), now);
      const nudge = view.nudges.find((n) => n.matchupId === matchup.id);
      if (nudge)
        section.rows.unshift(
          textRow(
            "nudge",
            t("T-3194", {
              registradas: nudge.recorded,
              total: nudge.total,
              base: matchup.base.name,
            }),
          ),
        );
      sections.push(section);
    }
  } else sections.push(emptySection(t(view.bases.length ? "T-2877" : "T-2876")));
  if (view.nextMatchups.length)
    sections.push({
      id: "next",
      rows: view.nextMatchups.map((m) =>
        textRow(m.id, t("T-2878", { a: m.teamA.name, b: m.teamB.name })),
      ),
    });
  if (access.roles.operator)
    sections.push({
      id: "operations",
      rows: [link(`/admin/the-games/${id}?area=resultados`, t("T-2845"))],
    });
  return { title: t("T-2875"), eyebrow: access.game.name, subtitle: t("T-2880"), sections };
}
type JudgeActor = Awaited<ReturnType<typeof sessionActorContext<Actor>>>;
function command(
  run: (
    actor: JudgeActor,
    id: string,
    values: Record<string, string>,
    matchupId: string,
  ) => Promise<unknown>,
): MobileCommand {
  return {
    path: "/admin/the-games",
    async run(actor, v) {
      const id = generatedIdSchema.parse(v.competitionId);
      if (v.confirm !== "on" || !(await judgeAccess(actor, id))) throw denied();
      await run(await sessionActorContext(actor), id, v, v.matchupId ?? "");
      return judgePath(id);
    },
  };
}
export const judgeActions: Record<string, MobileCommand> = {
  "judge.declare": command((actor, id, v, matchupId) =>
    declarePowerAs(actor, id, {
      matchupId,
      teamId: v.teamId ?? "",
      power: z.enum(POWER_TYPES).parse(v.power),
    }),
  ),
  "judge.withdraw": command((actor, id, v) =>
    revertPowerUseAs(actor, id, { useId: v.useId ?? "" }),
  ),
  "judge.start": command((actor, id, _, matchupId) => startMatchupAs(actor, id, matchupId)),
  "judge.result": command((actor, id, v, matchupId) =>
    recordResultAs(actor, id, {
      matchupId,
      outcome: z.enum(["A_WIN", "B_WIN", "DRAW"]).parse(v.outcome),
    }),
  ),
};
