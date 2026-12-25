import { z } from "zod";
import { sessionActorContext } from "@/app/_lib/actor";
import {
  competitionRoles,
  declarePowerAs,
  getCompetition,
  type JudgeMatchupPowers,
  judgeStage,
  judgeView,
  LATE_START_SECONDS,
  type MatchupView,
  type Outcome,
  POWER_EFFECTS,
  POWER_TYPES,
  recordResultAs,
  revertPowerUseAs,
  startMatchupAs,
} from "@/modules/competition";
import { type Actor, canOperate } from "@/modules/identity";
import { t, tLabels, tList } from "@/shared/copy";
import { formatTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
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

const route = (id: string) => `/admin/the-games/${id}/juez`;
async function staff(actor: Actor, id: string) {
  if (!canOperate(actor)) return null;
  const game = await getCompetition(id);
  if (!game) return null;
  const roles = await competitionRoles(actor, id);
  return roles.operator || roles.judgeBaseIds.length ? { game, roles } : null;
}
const sides = ["A", "B"] as const;
type Side = (typeof sides)[number];
type PowerUse = JudgeMatchupPowers["uses"][number];

const teamOf = (m: MatchupView, side: Side) => (side === "A" ? m.teamA : m.teamB);

function resultText(m: MatchupView, outcome: Outcome): string {
  if (outcome === "DRAW") return t("T-2847");
  return t("T-2846", { equipo: teamOf(m, outcome === "A_WIN" ? "A" : "B").name });
}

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
  m: MatchupView,
  powers: JudgeMatchupPowers | undefined,
): MobileRow[] {
  const labels = tLabels("T-3040", POWER_TYPES);
  return sides.flatMap((side) => {
    const team = teamOf(m, side),
      own = powers?.uses.find((u) => u.side === side),
      available = powers?.available[side] ?? [];
    if (own) {
      const power = labels[own.power],
        withdraw = t("T-3103");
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
      const power = labels[p.power];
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

function useRows(m: MatchupView, use: PowerUse, now: string): MobileRow[] {
  const power = tLabels("T-3040", POWER_TYPES)[use.power];
  const title = t("T-3118", { poder: power, equipo: teamOf(m, use.side).name });
  if (use.state !== "ACTIVE")
    return [textRow(use.id, title, tLabels("T-3047", POWER_EFFECTS)[use.state])];
  const rows = [textRow(use.id, title)];
  const rival = teamOf(m, use.side === "A" ? "B" : "A").name;
  if (use.power === "LATE_START" && m.startedAt && !m.outcome)
    rows.push({
      id: `late-${use.id}`,
      title: rival,
      timer: {
        ends: new Date(m.startedAt.getTime() + LATE_START_SECONDS * 1000).toISOString(),
        now,
        left: t("T-3108", { equipo: rival }),
        done: t("T-3109", { equipo: rival }),
      },
    });
  if (use.power === "ONE_PLAYER_DOWN")
    rows.push(textRow(`down-${use.id}`, t("T-3110", { equipo: rival })));
  return rows;
}

function breakdownRows(m: MatchupView): MobileRow[] {
  const d = m.powerDetail;
  if (!d) return [];
  return [
    textRow(
      "detail",
      t("T-3112", { cancha: resultText(m, d.sporting), oficial: resultText(m, d.official) }),
    ),
    ...sides.map((side) => {
      const { total, base, bonus } = d.teams[side],
        team = teamOf(m, side).name;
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
  m: MatchupView,
  powers: JudgeMatchupPowers | undefined,
  now: string,
): MobileSection {
  const uses = powers?.uses ?? [],
    normal = m.base.kind === "NORMAL",
    target = { competitionId, matchupId: m.id };
  const stage = judgeStage({
    normal,
    powersClosed: !!m.startedAt,
    recorded: !!m.outcome,
    declared: uses.length,
    available: (powers?.available.A.length ?? 0) + (powers?.available.B.length ?? 0),
  });
  const rows: MobileRow[] = [
    textRow(
      "teams",
      sides.map((side) => `${teamOf(m, side).number}. ${teamOf(m, side).name}`).join(" · "),
      normal ? undefined : tList("T-2824")[1],
    ),
  ];
  if (stage.powers)
    rows.push(
      ...declareRows(target, m, powers),
      confirmRow(
        "start",
        { id: "start", title: t("T-3104"), detail: t("T-3105") },
        t("T-3106"),
        target,
      ),
    );
  else {
    if (m.startedAt && !m.outcome)
      rows.push(textRow("started", t("T-3107", { hora: formatTime(m.startedAt) })));
    rows.push(...uses.flatMap((use) => useRows(m, use, now)));
  }
  if (stage.confirmFirst) rows.push(textRow("confirm-first", t("T-3201")));
  if (stage.results)
    for (const outcome of ["A_WIN", "DRAW", "B_WIN"] as const) {
      const preview = powers?.preview?.[outcome],
        result = resultText(m, outcome);
      const detail = lines(
        t("T-3196", { resultado: result }),
        preview &&
          t("T-3111", {
            resultado: resultText(m, preview.official),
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
  if (stage.locked && m.outcome)
    rows.push(textRow("locked", t("T-3199", { resultado: resultText(m, m.outcome) })));
  rows.push(...breakdownRows(m));
  return { id: m.id, title: m.base.name, rows };
}
export async function judgeScreen(actor: Actor, id: string): Promise<MobileScreen | null> {
  const access = await staff(actor, id);
  if (!access) return null;
  const view = await judgeView(id, actor.personId);
  const now = new Date().toISOString();
  const [, grader, overseer, VAR] = tList("T-3155");
  const sections: MobileSection[] = [];
  for (const b of view.bases) {
    const crew = view.crew.get(b.id);
    if (crew)
      sections.push({
        id: b.id,
        title: t("T-3161", { base: b.name }),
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
    for (const m of view.currentMatchups) {
      const section = matchupSection(id, m, view.powers.get(m.id), now),
        nudge = view.nudges.find((n) => n.matchupId === m.id);
      if (nudge)
        section.rows.unshift(
          textRow(
            "nudge",
            t("T-3194", { registradas: nudge.recorded, total: nudge.total, base: m.base.name }),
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
      const id = z
        .string()
        .regex(/^[a-z0-9]{10,40}$/)
        .parse(v.competitionId);
      if (v.confirm !== "on" || !(await staff(actor, id))) throw new DomainError(t("T-412"));
      await run(await sessionActorContext(actor), id, v, v.matchupId ?? "");
      return route(id);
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
  "judge.start": command((actor, id, _, m) => startMatchupAs(actor, id, m)),
  "judge.result": command((actor, id, v, matchupId) =>
    recordResultAs(actor, id, {
      matchupId,
      outcome: z.enum(["A_WIN", "B_WIN", "DRAW"]).parse(v.outcome),
    }),
  ),
};
