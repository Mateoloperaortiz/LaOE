import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { runCommand } from "@/db/tx";
import { reviewParticipation } from "@/modules/participation/domain/challenge-review";
import { getTermStanding } from "@/modules/participation/domain/closing";
import {
  adjustPointsAs,
  cancelOccasionAs,
  createOccasionSeriesAs,
  hostCheckInAs,
  openOccasionAs,
} from "@/modules/participation/domain/commands";
import { adjustPoints, balanceFor } from "@/modules/participation/domain/ledger";
import { openOccasion } from "@/modules/participation/domain/occasions";
import {
  challengeParticipation,
  checkIn,
  occasion,
  pointEntry,
  termStanding,
} from "@/modules/participation/schema";
import { committeesResource } from "@/modules/people/admin";
import { closeTermPoints, getTerm, lockOpenTermPoints } from "@/modules/terms";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import {
  seedChallenge,
  seedCheckIn,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedOccasion,
  seedParticipation,
  seedReward,
  seedTerm,
} from "../factories";
import { decideInOwnOccasion } from "../helpers/check-ins";
import { heldThenSettled, holdCommand, outcome, queuedWhile } from "../helpers/locks";
import { closeTermPointsAs } from "../helpers/points-closing";
import { auditRows, outboxRows } from "../helpers/records";
import { truncateAll } from "./db";

describe("cierre transaccional de participación", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("espera un crédito en curso y lo incluye en el ranking y el total congelados", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("cierre-credito@eafit.edu.co");
    const committeeId = await seedCommittee("credito-en-curso");
    await seedCommitteeMembership(personId, committeeId, termId);
    const held = await holdCommand({ personId, ip: null }, (ctx) =>
      adjustPoints(ctx, { personId, termId, points: 6, reason: "Crédito sintético en curso" }),
    );
    const { during, after } = await heldThenSettled(held, () =>
      closeTermPointsAs({ personId, ip: null }, termId),
    );
    expect([during, outcome(after)]).toEqual(["hizo cola", "ok"]);
    const standing = await getTermStanding(termId);
    expect(standing?.stats.pointsAwarded).toBe(6);
    expect(standing?.topNew).toEqual([expect.objectContaining({ personId, total: 6, rank: 1 })]);
    expect(standing?.topCommittees).toEqual([
      expect.objectContaining({
        committeeId,
        rankingMetric: "COMBINED",
        ghTotal: 6,
        ghAverage: 6,
        activeMembers: 1,
        score: 0.5,
      }),
    ]);
    expect(await balanceFor(personId, termId)).toBe(6);
  });

  it("un crédito que llega después de obtener exclusividad se rechaza sin efectos", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("cierre-tarde@eafit.edu.co");
    const held = await holdCommand({ personId, ip: null }, (ctx) => closeTermPoints(ctx, termId));
    const { during, after } = await heldThenSettled(held, () =>
      adjustPointsAs(
        { personId, ip: null },
        { personId, termId, points: 5, reason: "Crédito sintético tardío" },
      ),
    );
    expect(during).toBe("hizo cola");
    expect(outcome(after)).toBe(t("T-629"));
    expect((await getTerm(termId))?.pointsClosedAt).toBeInstanceOf(Date);
    expect(await getDb().select().from(pointEntry)).toHaveLength(0);
    expect(await auditRows("points.adjusted")).toHaveLength(0);
    expect(await outboxRows("points.adjusted")).toHaveLength(0);
  });

  it("excluye del cierre el comité desactivado mientras esperaba la barrera del término", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("cierre-comite-carrera@example.test");
    const committeeId = await seedCommittee("cierre-comite-carrera");
    await seedCommitteeMembership(personId, committeeId, termId);
    await adjustPointsAs(
      { personId, ip: null },
      { personId, termId, points: 10, reason: "GH sintético" },
    );
    const held = await holdCommand({ personId, ip: null }, (ctx) =>
      lockOpenTermPoints(ctx.tx, termId),
    );
    const closing = await queuedWhile(
      held,
      () => closeTermPointsAs({ personId, ip: null }, termId),
      () => {
        if (!committeesResource.update) throw new Error("No existe el comando público del comité");
        return committeesResource.update({ personId, ip: null }, committeeId, {
          slug: "cierre-comite-carrera",
          name: "Comité desactivado sintético",
          status: "INACTIVE",
          deactivatedOn: todayKey(),
          lifecycleReason: "Decisión sintética de la junta",
        });
      },
    );
    expect(outcome(closing)).toBe("ok");
    expect((await getTermStanding(termId))?.topCommittees).toEqual([]);
  });

  it("permite dos escritores del mismo término a la vez", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("cierre-compartido@eafit.edu.co");
    const held = await holdCommand({ personId, ip: null }, (ctx) =>
      adjustPoints(ctx, { personId, termId, points: 6, reason: "Primer crédito sintético" }),
    );
    try {
      await runCommand({ personId, ip: null }, async (ctx) => {
        await ctx.tx.execute(sql`set local lock_timeout = '2s'`);
        await adjustPoints(ctx, {
          personId,
          termId,
          points: 5,
          reason: "Segundo crédito sintético",
        });
      });
      expect(await balanceFor(personId, termId)).toBe(5);
    } finally {
      held.release();
      await held.done;
    }
    expect(await balanceFor(personId, termId)).toBe(11);
  });

  it("ve la apertura concurrente de una ocasión sin puntos y revierte íntegramente el cierre", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("cierre-apertura@eafit.edu.co");
    const draft = await seedOccasion(termId, { status: "DRAFT", points: 0 });
    const held = await holdCommand({ personId, ip: null }, (ctx) =>
      openOccasion(ctx, draft.id, { isAdmin: true }),
    );
    const { during, after } = await heldThenSettled(held, () =>
      closeTermPointsAs({ personId, ip: null }, termId),
    );
    expect(during).toBe("hizo cola");
    expect(outcome(after)).toBe(t("T-646", { n: 1 }));
    expect((await getTerm(termId))?.pointsClosedAt).toBeNull();
    expect(await getDb().select().from(termStanding)).toHaveLength(0);
    expect(await auditRows("term.points-closed")).toHaveLength(0);
    expect(await outboxRows("term.points-closed")).toHaveLength(0);
  });

  it("congela también las asistencias y ocasiones sin puntos", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("cierre-cero@eafit.edu.co");
    const actor = { personId, ip: null };
    const otherId = await seedMember("cierre-otra@eafit.edu.co");
    const committeeId = await seedCommittee("cierre-cero");
    const closed = await seedOccasion(termId, { status: "CLOSED", points: 0 });
    const draft = await seedOccasion(termId, { status: "DRAFT", points: 0 });
    const pendingId = await seedCheckIn(closed.id, personId, "PENDING");
    await closeTermPointsAs(actor, termId);
    await expect(openOccasionAs(actor, draft.id, { isAdmin: true })).rejects.toThrow(t("T-579"));
    for (const operation of [
      () => decideInOwnOccasion(actor, { checkInId: pendingId, decision: "APPROVE" }),
      () =>
        hostCheckInAs(actor, {
          occasionId: closed.id,
          personId: otherId,
          personName: "Persona sintética",
          source: "ADMIN",
        }),
      () => cancelOccasionAs(actor, closed.id, "Cancelación sintética"),
    ]) {
      await expect(operation()).rejects.toThrow(t("T-629"));
    }
    await expect(
      createOccasionSeriesAs(actor, {
        committeeId,
        title: "Serie sintética",
        firstStartsAt: new Date(),
        durationMinutes: 30,
        location: "",
      }),
    ).rejects.toThrow(t("T-579"));
    expect((await getTermStanding(termId))?.stats).toMatchObject({
      occasions: 2,
      checkIns: 0,
      pointsAwarded: 0,
    });
    expect(await getDb().select().from(checkIn)).toEqual([
      expect.objectContaining({ id: pendingId, status: "PENDING" }),
    ]);
    expect(await getDb().select().from(occasion)).toHaveLength(2);
  });

  it("espera la aprobación de una entrega en curso y congela su premio y el reto", async () => {
    // La aprobación retiene el SHARE del término (grantReward → lockOpenTermPoints) y el cierre
    // espera detrás (FOR UPDATE, ADR-067). Al soltarla, la entrega queda COMPLETED con el premio
    // GRANTED: el cierre congela sus puntos en vez de rechazar por una pendiente (T-2562).
    const termId = await seedTerm();
    const reviewer = await seedMember("cierre-revisor@eafit.edu.co");
    const member = await seedMember("cierre-entrega@eafit.edu.co");
    const challengeId = await seedChallenge(termId, {
      kind: "EVIDENCE",
      passPercent: null,
      basePoints: 10,
    });
    const participationId = await seedParticipation(challengeId, member, { status: "PENDING" });
    const rewardId = await seedReward(member, termId, participationId, {
      dayKey: "2026-08-10",
      weekKey: "2026-08-10",
    });
    await getDb()
      .update(challengeParticipation)
      .set({ rewardId })
      .where(eq(challengeParticipation.id, participationId));

    const held = await holdCommand({ personId: reviewer, ip: null }, (ctx) =>
      reviewParticipation(ctx, { participationId, decision: "APPROVE" }),
    );
    const { during, after } = await heldThenSettled(held, () =>
      closeTermPointsAs({ personId: reviewer, ip: null }, termId),
    );
    expect([during, outcome(after)]).toEqual(["hizo cola", "ok"]);
    const standing = await getTermStanding(termId);
    expect(standing?.stats.pointsAwarded).toBe(10);
    expect(standing?.stats.challengesCompleted).toBe(1);
    expect(await balanceFor(member, termId)).toBe(10);
    const [participation] = await getDb()
      .select()
      .from(challengeParticipation)
      .where(eq(challengeParticipation.id, participationId));
    expect(participation?.status).toBe("COMPLETED");
  });
});
