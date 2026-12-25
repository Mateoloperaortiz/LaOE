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

/** Una acción del juez: `key` empieza por el comando y `detail` es lo que se confirma. */
function confirmRow(
  target: { competitionId: string; matchupId: string },
  key: string,
  title: string,
  label: string,
  detail: string,
  values: Record<string, string> = {},
): MobileRow {
  return {
    id: key,
    title,
    detail,
    action: {
      id: `judge.${key.split("/")[0]}`,
      label,
      values: { ...target, ...values },
      fields: [{ name: "confirm", type: "checkbox", label: detail, required: true }],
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
        confirmRow(target, `withdraw/${own.id}`, withdraw, withdraw, `${team.name} · ${power}`, {
          useId: own.id,
        }),
      ];
    }
    if (!available.length) return [textRow(`none-${side}`, team.name, t("T-3097"))];
    return available.map((p) => {
      const poder = labels[p.power];
      return confirmRow(
        target,
        `declare/${side}/${p.power}`,
        t("T-3098", { poder, n: p.count }),
        t("T-3101"),
        t("T-3099", { poder, equipo: team.name }),
        { teamId: team.id, power: p.power },
      );
    });
  });
}

function useRows(m: MatchupView, use: PowerUse, now: string): MobileRow[] {
  const poder = tLabels("T-3040", POWER_TYPES)[use.power];
  const title = t("T-3118", { poder, equipo: teamOf(m, use.side).name });
  if (use.state !== "ACTIVE")
    return [textRow(use.id, title, tLabels("T-3047", POWER_EFFECTS)[use.state])];
  const rows = [textRow(use.id, title)];
  const equipo = teamOf(m, use.side === "A" ? "B" : "A").name;
  if (use.power === "LATE_START" && m.startedAt && !m.outcome)
    rows.push({
      id: `late-${use.id}`,
      title: equipo,
      timer: {
        ends: new Date(m.startedAt.getTime() + LATE_START_SECONDS * 1000).toISOString(),
        now,
        left: t("T-3108", { equipo }),
        done: t("T-3109", { equipo }),
      },
    });
  if (use.power === "ONE_PLAYER_DOWN")
    rows.push(textRow(`down-${use.id}`, t("T-3110", { equipo })));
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
        equipo = teamOf(m, side).name;
      return textRow(
        `score-${side}`,
        bonus > 0
          ? t("T-3113", { equipo, total, base, bono: bonus })
          : t("T-3114", { equipo, total }),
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
      confirmRow(target, "start", t("T-3104"), t("T-3106"), t("T-3105")),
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
        resultado = resultText(m, outcome);
      const detail = lines(
        t("T-3196", { resultado }),
        preview &&
          t("T-3111", {
            resultado: resultText(m, preview.official),
            puntosA: preview.points.a,
            puntosB: preview.points.b,
          }),
        stage.powers && t("T-3197"),
      );
      rows.push(
        confirmRow(target, `result/${outcome}`, resultado, t("T-3198"), detail, { outcome }),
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
  } else
    sections.push({
      id: "empty",
      rows: [textRow("empty", t(view.bases.length ? "T-2877" : "T-2876"))],
    });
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
