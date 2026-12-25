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
function matchupSection(
  id: string,
  m: MatchupView,
  powers: JudgeMatchupPowers | undefined,
  now: string,
): MobileSection {
  const teams = { A: m.teamA, B: m.teamB },
    sides = ["A", "B"] as const,
    uses = powers?.uses ?? [],
    normal = m.base.kind === "NORMAL";
  const labels = tLabels("T-3040", POWER_TYPES),
    effects = tLabels("T-3047", POWER_EFFECTS);
  const result = (outcome: Outcome) =>
    outcome === "DRAW"
      ? t("T-2847")
      : t("T-2846", { equipo: outcome === "A_WIN" ? teams.A.name : teams.B.name });
  const stage = judgeStage({
    normal,
    powersClosed: !!m.startedAt,
    recorded: !!m.outcome,
    declared: uses.length,
    available: (powers?.available.A.length ?? 0) + (powers?.available.B.length ?? 0),
  });
  const base = { competitionId: id, matchupId: m.id };
  const rows: MobileRow[] = [
    textRow(
      "teams",
      sides.map((side) => `${teams[side].number}. ${teams[side].name}`).join(" · "),
      normal ? undefined : tList("T-2824")[1],
    ),
  ];
  function confirm(
    key: string,
    title: string,
    label: string,
    detail: string,
    values: Record<string, string>,
  ) {
    rows.push({
      id: key,
      title,
      detail,
      action: {
        id: `judge.${key.split("/")[0]}`,
        label,
        values: { ...base, ...values },
        fields: [{ name: "confirm", type: "checkbox", label: detail, required: true }],
      },
    });
  }
  if (stage.powers) {
    for (const side of sides) {
      const own = uses.find((u) => u.side === side),
        available = powers?.available[side] ?? [];
      if (own) {
        rows.push(
          textRow(
            own.id,
            `${labels[own.power]} · ${teams[side].name}`,
            t("T-3102", { hora: formatTime(own.receivedAt) }),
          ),
        );
        confirm(
          `withdraw/${own.id}`,
          t("T-3103"),
          t("T-3103"),
          `${teams[side].name} · ${labels[own.power]}`,
          { useId: own.id },
        );
      } else if (!available.length)
        rows.push(textRow(`none-${side}`, teams[side].name, t("T-3097")));
      else
        for (const p of available)
          confirm(
            `declare/${side}/${p.power}`,
            t("T-3098", { poder: labels[p.power], n: p.count }),
            t("T-3101"),
            t("T-3099", { poder: labels[p.power], equipo: teams[side].name }),
            { teamId: teams[side].id, power: p.power },
          );
    }
    confirm("start", t("T-3104"), t("T-3106"), t("T-3105"), {});
  } else {
    if (m.startedAt && !m.outcome)
      rows.push(textRow("started", t("T-3107", { hora: formatTime(m.startedAt) })));
    for (const u of uses) {
      rows.push(
        textRow(
          u.id,
          t("T-3118", { poder: labels[u.power], equipo: teams[u.side].name }),
          u.state !== "ACTIVE" ? effects[u.state] : undefined,
        ),
      );
      const rival = teams[u.side === "A" ? "B" : "A"].name;
      if (u.state === "ACTIVE" && u.power === "LATE_START" && m.startedAt && !m.outcome)
        rows.push({
          id: `late-${u.id}`,
          title: rival,
          timer: {
            ends: new Date(m.startedAt.getTime() + LATE_START_SECONDS * 1000).toISOString(),
            now,
            left: t("T-3108", { equipo: rival }),
            done: t("T-3109", { equipo: rival }),
          },
        });
      if (u.state === "ACTIVE" && u.power === "ONE_PLAYER_DOWN")
        rows.push(textRow(`down-${u.id}`, t("T-3110", { equipo: rival })));
    }
  }
  if (stage.confirmFirst) rows.push(textRow("confirm-first", t("T-3201")));
  if (stage.results)
    for (const outcome of ["A_WIN", "DRAW", "B_WIN"] as const) {
      const preview = powers?.preview?.[outcome],
        confirmation = t("T-3196", { resultado: result(outcome) });
      confirm(
        `result/${outcome}`,
        result(outcome),
        t("T-3198"),
        [
          confirmation,
          preview
            ? t("T-3111", {
                resultado: result(preview.official),
                puntosA: preview.points.a,
                puntosB: preview.points.b,
              })
            : null,
          stage.powers ? t("T-3197") : null,
        ]
          .filter(Boolean)
          .join("\n"),
        { outcome },
      );
    }
  if (stage.locked && m.outcome)
    rows.push(textRow("locked", t("T-3199", { resultado: result(m.outcome) })));
  if (m.powerDetail) {
    const d = m.powerDetail;
    rows.push(
      textRow("detail", t("T-3112", { cancha: result(d.sporting), oficial: result(d.official) })),
    );
    for (const side of sides) {
      const a = d.teams[side];
      rows.push(
        textRow(
          `score-${side}`,
          a.bonus > 0
            ? t("T-3113", { equipo: teams[side].name, total: a.total, base: a.base, bono: a.bonus })
            : t("T-3114", { equipo: teams[side].name, total: a.total }),
        ),
      );
    }
  }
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
