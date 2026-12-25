import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import {
  achievementsResource,
  challengeParticipationsResource,
} from "@/modules/participation/admin";
import { badgeDefinition } from "@/modules/participation/schema";
import {
  seedAchievement,
  seedChallenge,
  seedMember,
  seedParticipation,
  seedTerm,
} from "../factories";
import { db, truncateAll } from "./db";

// Exportes personales de la gamificación (ADR-067): "retos" lista entregas con premio e "insignias"
// los logros de la colección; ambos piden step-up (personalData) en la interfaz.

describe("exportes de gamificación", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("retos lista la entrega con su premio e insignias el logro con su persona", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("exportes@test.dev", {
      firstName: "Ada",
      lastName: "Sintética",
    });
    const challengeId = await seedChallenge(termId, {
      kind: "EVIDENCE",
      passPercent: null,
      title: "Misión de prueba",
    });
    await seedParticipation(challengeId, personId, { status: "COMPLETED" });

    const challenges = await challengeParticipationsResource.list({
      q: "",
      filters: {},
      page: 1,
      pageSize: 10,
    });
    expect(challenges.total).toBe(1);
    expect(challenges.rows[0]).toMatchObject({
      challengeTitle: "Misión de prueba",
      personName: "Ada Sintética",
      email: "exportes@test.dev",
      status: "COMPLETED",
    });
    const exported =
      challenges.rows[0] && challengeParticipationsResource.exportRow(challenges.rows[0]);
    expect(exported).toMatchObject({
      reto: "Misión de prueba",
      persona: "Ada Sintética",
      correo: "exportes@test.dev",
    });

    const [badge] = await db()
      .select()
      .from(badgeDefinition)
      .where(eq(badgeDefinition.code, "EN_PARCHE_1"));
    await seedAchievement(personId, badge?.id ?? "", termId, {
      sourceKind: "CHECKIN",
      sourceRef: "ref-test",
      historical: true,
      unlockedAt: new Date("2023-03-10T15:00:00Z"),
    });

    const badges = await achievementsResource.list({
      q: "",
      filters: {},
      page: 1,
      pageSize: 10,
    });
    expect(badges.total).toBe(1);
    expect(badges.rows[0]).toMatchObject({
      personName: "Ada Sintética",
      email: "exportes@test.dev",
      badgeCode: "EN_PARCHE_1",
      badgeName: "En parche",
      level: 1,
      historical: true,
      revokedAt: null,
    });
    const row = badges.rows[0] && achievementsResource.exportRow(badges.rows[0]);
    expect(row).toMatchObject({
      persona: "Ada Sintética",
      correo: "exportes@test.dev",
      insignia: "En parche",
      nivel: 1,
      historica: "si",
      revocada: null,
    });

    // Ambos exportes llevan datos personales: la interfaz los protege con step-up.
    expect(challengeParticipationsResource.personalData).toBe(true);
    expect(achievementsResource.personalData).toBe(true);
  });
});
