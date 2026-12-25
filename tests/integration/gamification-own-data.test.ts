import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { finishSudokuAs, startSudokuAs } from "@/modules/participation/domain/sudoku";
import { badgeDefinition, sudokuRun } from "@/modules/participation/schema";
import {
  seedAchievement,
  seedBooster,
  seedChallenge,
  seedChallengeEvidenceFile,
  seedMember,
  seedParticipation,
  seedReward,
  seedTerm,
} from "../factories";
import { memberActor } from "../factories/actor";
import { session } from "../helpers/current-actor";
import { db, truncateAll } from "./db";

// "Mis datos" (ADR-034, ADR-067): el export incluye la actividad de la gamificación — entregas,
// evidencias, boosters, logros y premios — sin los campos internos (`requestId`, `objectKey`) ni la
// posición correcta de la trivia (`correctIndex`).

vi.mock("@/modules/identity/current", () => import("../helpers/current-actor"));

const { GET } = await import("@/app/api/mis-datos/route");

describe("mis datos: gamificación", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("incluye entregas, evidencias, boosters, logros y premios sin campos internos", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("misdatos.gam@test.dev");
    session.actor = memberActor(personId);

    const challengeId = await seedChallenge(termId, { kind: "EVIDENCE", passPercent: null });
    const participationId = await seedParticipation(challengeId, personId, {
      status: "COMPLETED",
      evidenceText: "Fui a la actividad de prueba.",
      answers: [1, 0, 2],
      score: 3,
    });
    await seedChallengeEvidenceFile(participationId, `evidence/${personId}/aaaaaaaaaa.webp`, {
      contentType: "image/webp",
      status: "READY",
    });
    await seedReward(personId, termId, participationId, {
      extraPoints: 5,
      status: "GRANTED",
      dayKey: "2026-08-10",
      weekKey: "2026-08-10",
      decidedAt: new Date(),
    });
    await seedBooster(personId, termId, "PLUS_50");
    const [badge] = await db()
      .select()
      .from(badgeDefinition)
      .where(eq(badgeDefinition.code, "EN_PARCHE_1"));
    await seedAchievement(personId, badge?.id ?? "", termId, {
      sourceKind: "CHECKIN",
      sourceRef: "ref-test",
      historical: true,
    });

    const response = await GET();
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    const serialized = JSON.stringify(body);

    expect(Array.isArray(body.challengeParticipations)).toBe(true);
    const participations = body.challengeParticipations as Array<Record<string, unknown>>;
    expect(participations).toHaveLength(1);
    expect(participations[0]).toMatchObject({
      challengeId,
      status: "COMPLETED",
      answers: [1, 0, 2],
      score: 3,
      evidenceText: "Fui a la actividad de prueba.",
    });

    expect(Array.isArray(body.evidenceFiles)).toBe(true);
    const files = body.evidenceFiles as Array<Record<string, unknown>>;
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ participationId, ordinal: 1, status: "READY" });

    expect(Array.isArray(body.boosters)).toBe(true);
    expect((body.boosters as unknown[]).length).toBe(1);
    expect(Array.isArray(body.achievements)).toBe(true);
    expect((body.achievements as Array<Record<string, unknown>>)[0]).toMatchObject({
      historical: true,
      badge: { code: "EN_PARCHE_1", level: 1 },
    });
    expect(Array.isArray(body.rewards)).toBe(true);
    expect((body.rewards as Array<Record<string, unknown>>)[0]).toMatchObject({
      source: "CHALLENGE",
      status: "GRANTED",
      basePoints: 10,
      extraPoints: 5,
    });

    // Campos internos que no salen (privacidad y antitrampa).
    expect(serialized).not.toContain('"requestId"');
    expect(serialized).not.toContain('"objectKey"');
    expect(serialized).not.toContain('"correctIndex"');
    expect(serialized).not.toContain("evidence/");
  });

  it("incluye las partidas de Sudoku sin semilla, dadas ni solución (ADR-078 regla 17)", async () => {
    const personId = await seedMember("misdatos.sudoku@test.dev");
    session.actor = memberActor(personId);
    // Una resuelta con ayudas y otra abierta: ni la abierta lleva su tablero a la exportación.
    const solved = await startSudokuAs(
      { personId, ip: null },
      { requestId: randomUUID(), difficulty: "EASY", assisted: true },
    );
    if (!solved.ok) throw new Error(solved.reason);
    const [row] = await db().select().from(sudokuRun).where(eq(sudokuRun.id, solved.run.id));
    if (!row) throw new Error("Partida de prueba ausente");
    const closing = await finishSudokuAs(
      { personId, ip: null },
      { runId: row.id, grid: row.solution, requestId: randomUUID() },
    );
    expect(closing.ok).toBe(true);
    const open = await startSudokuAs(
      { personId, ip: null },
      { requestId: randomUUID(), difficulty: "HARD", assisted: true },
    );
    if (!open.ok) throw new Error(open.reason);

    const response = await GET();
    expect(response.status).toBe(200);
    const body = (await response.json()) as { sudokuRuns: Array<Record<string, unknown>> };
    expect(body.sudokuRuns).toHaveLength(2);
    expect(body.sudokuRuns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: "SOLVED",
          difficulty: "EASY",
          assisted: true,
          points: 1,
        }),
        expect.objectContaining({ status: "IN_PROGRESS", difficulty: "HARD", points: 0 }),
      ]),
    );
    expect(Object.keys(body.sudokuRuns[0] ?? {}).sort()).toEqual(
      ["assisted", "day", "difficulty", "id", "points", "status"].sort(),
    );
    const runs = await db().select().from(sudokuRun);
    const serialized = JSON.stringify(body);
    for (const run of runs) {
      expect(serialized).not.toContain(run.seed);
      expect(serialized).not.toContain(run.givens);
      expect(serialized).not.toContain(run.solution);
    }
  });
});
