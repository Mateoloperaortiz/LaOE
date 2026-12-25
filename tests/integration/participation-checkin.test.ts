import { count, desc, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { interaction, onboardingProgress } from "@/modules/crm/schema";
import { findCheckIn } from "@/modules/participation/domain/check-ins";
import {
  cancelOccasionAs,
  checkInSelfAs,
  hostCheckInAs,
} from "@/modules/participation/domain/commands";
import { balanceFor, listEntriesFor } from "@/modules/participation/domain/ledger";
import { rawRate, round4, smoothedRate } from "@/modules/participation/domain/ledger-pure";
import { lockPersonRewards } from "@/modules/participation/domain/locks";
import { getOccasion } from "@/modules/participation/domain/occasion-reads";
import { rotatingCodeAt } from "@/modules/participation/domain/rotating-code-pure";
import { listOccasionScores } from "@/modules/participation/domain/scores";
import { checkIn, committeeParticipation, pointEntry } from "@/modules/participation/schema";
import { membership } from "@/modules/people/schema";
import { term } from "@/modules/terms/schema";
import { t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedMembership,
  seedMemberships,
  seedOccasion,
  seedPeople,
  seedPerson,
  seedTerm,
} from "../factories";
import { decideInOwnOccasion } from "../helpers/check-ins";
import { itemPattern } from "../helpers/copy";
import { enableGamification } from "../helpers/gamification";
import { holdTransaction, queuedWhile } from "../helpers/locks";
import { drainOutbox } from "../helpers/outbox";
import { warmPool } from "../helpers/pool";
import { outboxRows, pendingEvents } from "../helpers/records";
import { db, truncateAll } from "./db";

/** Personas activas en lote, repartidas entre comités; devuelve sus ids. */
async function seedMembersBulk(
  termId: string,
  n: number,
  committeeIds: string[],
): Promise<string[]> {
  const ids = await seedPeople(
    Array.from({ length: n }, (_, index) => ({
      email: `bulk.${index}@eafit.edu.co`,
      lastName: `Lote ${index}`,
    })),
  );
  await seedMemberships(ids, termId);
  await Promise.all(
    ids.map((personId, index) =>
      seedCommitteeMembership(personId, committeeIds[index % committeeIds.length] ?? "", termId),
    ),
  );
  return ids;
}

describe("check-in propio", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it(
    "500 check-ins concurrentes sobre la misma ocasión: sin duplicados ni recomputes repetidos",
    { timeout: 120_000 },
    async () => {
      const termId = await seedTerm();
      const committees = await Promise.all([
        seedCommittee("c1"),
        seedCommittee("c2"),
        seedCommittee("c3"),
        seedCommittee("c4"),
      ]);
      const people = await seedMembersBulk(termId, 500, committees);
      const { id, publicId } = await seedOccasion(termId, {
        points: 10,
        title: "Integración masiva",
      });

      await warmPool(10);
      const first = await Promise.all(
        people.map((personId) => checkInSelfAs({ personId, ip: null }, { publicId })),
      );
      expect(first.every((result) => result.ok && result.outcome === "APPROVED_WITH_POINTS")).toBe(
        true,
      );

      const [checkIns] = await db()
        .select({ n: count() })
        .from(checkIn)
        .where(eq(checkIn.occasionId, id));
      const [entries] = await db()
        .select({ n: count(), total: sql<number>`coalesce(sum(${pointEntry.points}), 0)::int` })
        .from(pointEntry)
        .where(eq(pointEntry.kind, "CHECKIN"));
      expect(checkIns?.n).toBe(500);
      expect(entries?.n).toBe(500);
      expect(entries?.total).toBe(5000);
      expect(await pendingEvents("score.recompute")).toHaveLength(1);
      const [pending] = await outboxRows("score.recompute");
      expect(pending?.dedupeKey).toBe(`score:${id}`);

      // La misma ráfaga otra vez: los 500 ya estaban registrados y nada cambia.
      const again = await Promise.all(
        people.map((personId) => checkInSelfAs({ personId, ip: null }, { publicId })),
      );
      expect(again.every((result) => !result.ok && result.reason === "ALREADY")).toBe(true);
      const [checkInsAgain] = await db().select({ n: count() }).from(checkIn);
      const [entriesAgain] = await db().select({ n: count() }).from(pointEntry);
      expect(checkInsAgain?.n).toBe(500);
      expect(entriesAgain?.n).toBe(500);
      expect(await pendingEvents("score.recompute")).toHaveLength(1);

      // El recompute deja una fila por comité con elegibles, igual a la función pura.
      await drainOutbox();
      expect(await pendingEvents("score.recompute")).toHaveLength(0);
      const scores = await listOccasionScores(id);
      expect(scores).toHaveLength(4);
      for (const row of scores) {
        expect(row.eligible).toBe(125);
        expect(row.present).toBe(125);
        expect(row.rate).toBe(1);
        expect(row.smoothedRate).toBe(round4(smoothedRate(125, 125, 1, 5)));
        expect(row.frozenAt).toBeNull();
      }
    },
  );

  it("valida en orden: borrador, término cerrado, ventana, solo nuevos, código rotativo", async () => {
    const termId = await seedTerm();
    const previousTermId = await seedTerm("2019-1");
    const member = { personId: await seedMember("socia@eafit.edu.co"), ip: null };
    const veteran = { personId: await seedMember("veterana@eafit.edu.co"), ip: null };
    await db()
      .update(membership)
      .set({ firstTermId: previousTermId })
      .where(eq(membership.personId, veteran.personId));

    // Cada ocasión incumple su condición y todas las que se miran después: responde la primera. La
    // veterana no es nueva ni manda código.
    const secret = "secreto";
    const forNewWithCode = {
      newMembersOnly: true,
      requireRotatingCode: true,
      rotatingSecret: secret,
    };
    const pastWindow = {
      checkInOpensAt: new Date(Date.now() - 7_200_000),
      checkInClosesAt: new Date(Date.now() - 3_600_000),
    };
    const draft = await seedOccasion(termId, {
      ...forNewWithCode,
      ...pastWindow,
      status: "DRAFT",
    });
    expect(await checkInSelfAs(veteran, { publicId: draft.publicId })).toEqual({
      ok: false,
      reason: "DRAFT",
    });

    const opensAt = new Date(Date.now() + 3_600_000);
    const future = await seedOccasion(termId, {
      ...forNewWithCode,
      checkInOpensAt: opensAt,
      checkInClosesAt: new Date(Date.now() + 7_200_000),
    });
    expect(await checkInSelfAs(veteran, { publicId: future.publicId })).toEqual({
      ok: false,
      reason: "NOT_OPEN_YET",
      opensAt,
    });

    const past = await seedOccasion(termId, { ...forNewWithCode, ...pastWindow });
    expect(await checkInSelfAs(veteran, { publicId: past.publicId })).toEqual({
      ok: false,
      reason: "WINDOW_CLOSED",
    });

    const open = await seedOccasion(termId, forNewWithCode);
    expect(await checkInSelfAs(veteran, { publicId: open.publicId })).toEqual({
      ok: false,
      reason: "NEW_MEMBERS_ONLY",
    });
    expect(await checkInSelfAs(member, { publicId: open.publicId })).toEqual({
      ok: false,
      reason: "CODE_REQUIRED",
    });
    expect(await checkInSelfAs(member, { publicId: open.publicId, code: "000000" })).toEqual({
      ok: false,
      reason: "BAD_CODE",
    });
    const good = await checkInSelfAs(member, {
      publicId: open.publicId,
      code: rotatingCodeAt(secret, open.id, new Date()),
    });
    expect(good.ok).toBe(true);

    await db().update(term).set({ pointsClosedAt: new Date() }).where(eq(term.id, termId));
    expect(await checkInSelfAs(veteran, { publicId: draft.publicId })).toEqual({
      ok: false,
      reason: "DRAFT",
    });
    expect(await checkInSelfAs(veteran, { publicId: past.publicId })).toEqual({
      ok: false,
      reason: "TERM_CLOSED",
    });
    expect(await checkInSelfAs(member, { publicId: "zzzzzzzzzz" })).toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });
  });

  it("aprobación manual: queda pendiente sin puntos, aprobar acredita una sola vez y anular revierte", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("manual@eafit.edu.co");
    const actor = { personId, ip: null };
    const { id, publicId } = await seedOccasion(termId, { approval: "MANUAL", points: 30 });
    const result = await checkInSelfAs(actor, { publicId });
    expect(result.ok && result.outcome).toBe("PENDING");
    expect(await balanceFor(personId, termId)).toBe(0);
    const pending = await findCheckIn(id, personId);
    if (!pending) throw new Error("sin check-in");

    await expect(
      decideInOwnOccasion(actor, { checkInId: pending.id, decision: "CANCEL", reason: "x" }),
    ).rejects.toBeInstanceOf(DomainError);
    await decideInOwnOccasion(actor, { checkInId: pending.id, decision: "REJECT" });
    expect((await findCheckIn(id, personId))?.status).toBe("REJECTED");
    await decideInOwnOccasion(actor, { checkInId: pending.id, decision: "APPROVE" });
    expect(await balanceFor(personId, termId)).toBe(30);
    await expect(
      decideInOwnOccasion(actor, { checkInId: pending.id, decision: "APPROVE" }),
    ).rejects.toThrow(t("T-676", { estado: "aprobado" }));

    await expect(
      decideInOwnOccasion(actor, { checkInId: pending.id, decision: "CANCEL", reason: " " }),
    ).rejects.toThrow(t("T-609"));
    await decideInOwnOccasion(actor, {
      checkInId: pending.id,
      decision: "CANCEL",
      reason: "no estuvo",
    });
    const entries = await listEntriesFor(personId, termId);
    expect(entries.map((entry) => [entry.kind, entry.points])).toEqual([
      ["REVERSAL", -30],
      ["CHECKIN", 30],
    ]);
    expect(entries[0]?.reversalOfId).toBe(entries[1]?.id);
    expect(await balanceFor(personId, termId)).toBe(0);
    await expect(
      decideInOwnOccasion(actor, { checkInId: pending.id, decision: "APPROVE" }),
    ).rejects.toBeInstanceOf(DomainError);
    expect((await findCheckIn(id, personId))?.status).toBe("CANCELLED");
  });

  it("el anfitrión registra aprobado aunque la ocasión sea manual, no duplica y rechaza a quien no está activo", async () => {
    const termId = await seedTerm();
    const host = { personId: await seedMember("lider@eafit.edu.co"), ip: null };
    const guest = await seedMember("invitada@eafit.edu.co");
    const retired = await seedPerson("retirado@eafit.edu.co", { stage: "ALUMNI" });
    await seedMembership(retired, termId, "INACTIVE");
    const { id, publicId } = await seedOccasion(termId, { approval: "MANUAL", points: 10 });
    const result = await hostCheckInAs(host, {
      occasionId: id,
      personId: guest,
      personName: "Invitada",
      source: "HOST",
    });
    expect(result.points).toBe(10);
    expect((await findCheckIn(id, guest))?.status).toBe("APPROVED");
    expect(await balanceFor(guest, termId)).toBe(10);
    await expect(
      hostCheckInAs(host, {
        occasionId: id,
        personId: guest,
        personName: "Invitada",
        source: "HOST",
      }),
    ).rejects.toThrow(t("T-601", { nombre: "Invitada" }));
    await expect(
      hostCheckInAs(host, {
        occasionId: id,
        personId: retired,
        personName: "Retirado",
        source: "HOST",
      }),
    ).rejects.toThrow(t("T-673", { nombre: "Retirado" }));
    // Quien se registró y quedó pendiente puede ser aprobado por el anfitrión.
    const other = await seedMember("otra@eafit.edu.co");
    await checkInSelfAs({ personId: other, ip: null }, { publicId });
    expect((await findCheckIn(id, other))?.status).toBe("PENDING");
    await hostCheckInAs(host, {
      occasionId: id,
      personId: other,
      personName: "Otra",
      source: "HOST",
    });
    expect((await findCheckIn(id, other))?.status).toBe("APPROVED");
  });

  it("cancelar la ocasión anula los check-ins vivos y revierte sus créditos en una transacción", async () => {
    const termId = await seedTerm();
    const first = await seedMember("a@eafit.edu.co");
    const second = await seedMember("b@eafit.edu.co");
    const { id, publicId } = await seedOccasion(termId, { points: 15 });
    await checkInSelfAs({ personId: first, ip: null }, { publicId });
    await checkInSelfAs({ personId: second, ip: null }, { publicId });
    expect(await balanceFor(first, termId)).toBe(15);
    // La cancelación se detiene en la última asistencia, con la ocasión y la otra ya escritas: hasta que
    // confirme, nadie ve nada de eso.
    const [last] = await db()
      .select({ personId: checkIn.personId })
      .from(checkIn)
      .where(eq(checkIn.occasionId, id))
      .orderBy(desc(checkIn.id))
      .limit(1);
    const held = await holdTransaction((tx) => lockPersonRewards(tx, last?.personId ?? ""));
    const cancelled = await queuedWhile(
      held,
      () => cancelOccasionAs(SYSTEM_ACTOR, id, "se canceló el evento"),
      async () => {
        expect((await getOccasion(id))?.status).toBe("OPEN");
        for (const personId of [first, second]) {
          expect((await findCheckIn(id, personId))?.status).toBe("APPROVED");
          expect(await balanceFor(personId, termId)).toBe(15);
        }
      },
    );
    expect(cancelled).toMatchObject({ status: "fulfilled", value: { cancelledCheckIns: 2 } });
    expect((await getOccasion(id))?.status).toBe("CANCELLED");
    expect((await findCheckIn(id, first))?.status).toBe("CANCELLED");
    expect(await balanceFor(first, termId)).toBe(0);
    expect(await balanceFor(second, termId)).toBe(0);
    const [reversals] = await db()
      .select({ n: count() })
      .from(pointEntry)
      .where(eq(pointEntry.kind, "REVERSAL"));
    expect(reversals?.n).toBe(2);
    // Nadie puede registrarse en una cancelada.
    const latecomer = await seedMember("c@eafit.edu.co");
    expect(await checkInSelfAs({ personId: latecomer, ip: null }, { publicId })).toEqual({
      ok: false,
      reason: "CANCELLED",
    });
  });

  it("el outbox escribe la línea de tiempo una sola vez y marca la primera integración solo a quien es nuevo", async () => {
    await enableGamification();
    const termId = await seedTerm();
    const previousTermId = await seedTerm("2019-1");
    const newbie = await seedMember("nueva@eafit.edu.co");
    const veteran = await seedMember("veterano@eafit.edu.co");
    await db()
      .update(membership)
      .set({ firstTermId: previousTermId })
      .where(eq(membership.personId, veteran));
    const committeeId = await seedCommittee("c1");
    await seedCommitteeMembership(newbie, committeeId, termId);
    await seedCommitteeMembership(veteran, committeeId, termId);
    const { id, publicId } = await seedOccasion(termId, {
      points: 20,
      category: "INTEGRATION",
      title: "Integración de nuevos",
    });
    await checkInSelfAs({ personId: newbie, ip: null }, { publicId });
    await checkInSelfAs({ personId: veteran, ip: null }, { publicId });
    await drainOutbox();
    const interactions = await db()
      .select()
      .from(interaction)
      .where(eq(interaction.kind, "PARTICIPATION"));
    // Cada check-in escribe sus puntos y la insignia En parche 1, que la actividad voluntaria
    // desbloquea en el mismo drenado.
    const pointsText = tList("T-667")[1];
    const pointInteractions = interactions.filter((entry) =>
      itemPattern(pointsText).test(entry.summary),
    );
    expect(pointInteractions).toHaveLength(2);
    const summary = pointsText.replace("{n}", "20").replace("{ocasion}", "Integración de nuevos");
    expect(pointInteractions.every((entry) => entry.summary === summary)).toBe(true);
    const badgeInteractions = interactions.filter((entry) =>
      itemPattern(tList("T-667")[9]).test(entry.summary),
    );
    expect(badgeInteractions).toHaveLength(2);
    expect(badgeInteractions.every((entry) => entry.summary.includes("En parche"))).toBe(true);
    const steps = await db().select().from(onboardingProgress);
    expect(steps.map((step) => step.personId)).toEqual([newbie]);
    expect(steps[0]?.source).toBe("AUTO");
    const scores = await listOccasionScores(id);
    expect(scores).toHaveLength(1);
    expect(scores[0]).toMatchObject({ committeeId, eligible: 2, present: 2, rate: rawRate(2, 2) });
    const [rows] = await db().select({ n: count() }).from(committeeParticipation);
    expect(rows?.n).toBe(1);
  });
});
