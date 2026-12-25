import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { judgeCommands, judgeScreen } from "@/app/api/mobile/_lib/field-judge";
import { closeDb } from "@/db/client";
import {
  advanceRotationAs,
  assignStaffAs,
  generateDayScheduleAs,
  getLiveRotations,
  getRecordingTracker,
  judgeView,
  recordResultAs,
  saveBaseAs,
  startMatchupAs,
} from "@/modules/competition";
import { t } from "@/shared/copy";
import { seedCompetitionSupport, seedMember, seedTerm } from "../factories";
import { memberActor } from "../factories/actor";
import { gamesAdmin, gamesMember, seedTeams, seedTheGames } from "../factories/competition";
import { truncateAll } from "./db";

// El seguimiento del registro (ADR-105): la lista de la rotación en curso con el líder y el
// calificador, las deudas de las rotaciones cerradas, quién se demora más y el aviso al líder.

/** Seis equipos y tres bases el jueves: la base A con líder y calificador, la B con líder y la C sin
 *  nadie. */
async function seedField() {
  await seedTerm();
  const admin = gamesAdmin(await seedMember("admin-seguimiento@example.com"));
  const { id } = await seedTheGames(admin);
  await seedTeams(admin, id, 6);
  const bases: string[] = [];
  for (const [index, name] of ["A", "B", "C"].entries()) {
    const base = await saveBaseAs(admin, id, null, {
      day: 1,
      orderIndex: index,
      name,
    });
    bases.push(base.id);
  }
  const [baseA = "", baseB = "", baseC = ""] = bases;
  const judgeA = await seedMember("lider-a@example.com", { firstName: "Líder", lastName: "Uno" });
  const judgeB = await seedMember("lider-b@example.com", { firstName: "Líder", lastName: "Dos" });
  const grader = await seedMember("calificador@example.com", {
    firstName: "Calificador",
    lastName: "Uno",
  });
  await assignStaffAs(admin, id, { personId: judgeA, role: "JUDGE", baseId: baseA });
  await assignStaffAs(admin, id, { personId: judgeB, role: "JUDGE", baseId: baseB });
  await seedCompetitionSupport(id, baseA, grader, "GRADER");
  await generateDayScheduleAs(admin, id, {
    day: 1,
    rotations: 3,
    plannedMinutes: 20,
  });
  return { id, admin, judgeA, judgeB, baseA, baseB, baseC };
}

async function currentMatchup(id: string, baseId: string) {
  const { current } = await getLiveRotations(id);
  const found = current?.matchups.find((matchup) => matchup.base.id === baseId);
  if (!found) throw new Error("sin enfrentamiento");
  return found;
}

describe("seguimiento del registro", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("la consola móvil del juez muestra su base, exige confirmar y vuelve a consultar su asignación", async () => {
    const { id, admin, judgeA, baseA, baseB } = await seedField();
    await advanceRotationAs(admin, id);
    const judge = memberActor(judgeA);
    const outsider = memberActor(await seedMember("sin-base@example.org"));
    expect(await judgeScreen(outsider, id)).toBeNull();
    expect(await judgeScreen({ ...judge, membershipStatus: "ON_LEAVE" }, id)).toBeNull();
    const screen = await judgeScreen(judge, id);
    const matchup = await currentMatchup(id, baseA);
    const other = await currentMatchup(id, baseB);
    expect(screen?.sections.find((s) => s.id === other.id)).toBeUndefined();
    const resultAction = screen?.sections
      .find((s) => s.id === matchup.id)
      ?.rows.find((r) => r.action?.id === "judge.result")?.action;
    expect(resultAction?.fields).toEqual([
      expect.objectContaining({ type: "checkbox", required: true }),
    ]);
    const command = judgeCommands["judge.result"];
    if (!command || !resultAction) throw new Error("Falta el resultado de la base asignada");
    const confirmed = { ...resultAction.values, confirm: "on" };
    await expect(command.run(judge, resultAction.values ?? {})).rejects.toThrow(t("T-412"));
    await expect(command.run(outsider, confirmed)).rejects.toThrow(t("T-412"));
    expect((await currentMatchup(id, baseA)).outcome).toBeNull();
    await command.run(judge, confirmed);
    expect((await currentMatchup(id, baseA)).outcome).toBe(resultAction.values?.outcome);
  });

  it("la lista, el aviso, las deudas y quién se demora más", async () => {
    const { id, admin, judgeA, judgeB, baseA, baseB, baseC } = await seedField();
    expect((await getRecordingTracker(id)).current).toBeNull();

    await advanceRotationAs(admin, id);
    const a1 = await currentMatchup(id, baseA);
    const b1 = await currentMatchup(id, baseB);
    await recordResultAs(gamesMember(judgeA), id, { matchupId: a1.id, outcome: "A_WIN" });
    await startMatchupAs(gamesMember(judgeB), id, b1.id);
    // Corregir después no cambia el primer registro ni quién lo hizo.
    await recordResultAs(admin, id, { matchupId: a1.id, outcome: "B_WIN" });

    const live = await getRecordingTracker(id);
    expect(live.day).toBe(1);
    expect(live.current).toMatchObject({ rotation: { number: 1, day: 1 }, recorded: 1, total: 3 });
    const rows = live.current?.rows ?? [];
    expect(rows.map((row) => [row.base.name, row.state.kind])).toEqual([
      ["B", "PLAYING"],
      ["C", "NOT_STARTED"],
      ["A", "RECORDED"],
    ]);
    expect(rows[2]?.state).toMatchObject({ by: "JUDGE" });
    expect(rows[2]?.base).toMatchObject({ judges: ["Líder Uno"], graders: ["Calificador Uno"] });
    expect(rows[1]?.base).toMatchObject({ judges: [], graders: [] });

    const leaderB = await judgeView(id, judgeB);
    expect(leaderB.nudges).toEqual([{ matchupId: b1.id, recorded: 1, total: 3 }]);
    expect((await judgeView(id, judgeA)).nudges).toEqual([]);

    // Cerrar la rotación 1 deja debiendo a B y a C; B se lo pasa a la operación.
    await advanceRotationAs(admin, id);
    const owed = await getRecordingTracker(id);
    expect(owed.debts.map((debt) => [debt.rotation.number, debt.base.name])).toEqual([
      [1, "B"],
      [1, "C"],
    ]);
    expect(owed.current?.rotation.number).toBe(2);
    expect((await judgeView(id, judgeB)).debts).toMatchObject([{ number: 1, baseName: "B" }]);
    await recordResultAs(admin, id, { matchupId: b1.id, outcome: "DRAW" });

    const after = await getRecordingTracker(id);
    expect(after.debts.map((debt) => debt.base.id)).toEqual([baseC]);
    expect((await judgeView(id, judgeB)).debts).toEqual([]);
    expect(after.playedRotations).toBe(2);
    expect(
      after.ranking.map((row) => [row.base.name, row.owed, row.byJudge, row.byOperation]),
    ).toEqual([
      ["C", 1, 0, 0],
      ["B", 0, 0, 1],
      ["A", 0, 1, 0],
    ]);
    expect(after.ranking[0]?.lastCount).toBe(1);

    const friday = await getRecordingTracker(id, 2);
    expect(friday).toMatchObject({ day: 2, playedRotations: 0, ranking: [] });
  });
});
