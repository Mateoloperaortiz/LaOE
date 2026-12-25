import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { shortAdvisoryLock } from "@/db/locks";
import { runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { personAnonymized } from "@/domain-events/people";
import {
  adjustPointsAs,
  claimThresholdRewardAs,
  giveApplauseAs,
  listActiveGoals,
  listApplauseReceived,
  listCommitteeApplause,
  listThresholdRewardsFor,
  myLeague,
} from "@/modules/participation";
import { createGoal } from "@/modules/participation/domain/goals";
import { closeLeagueWeek } from "@/modules/participation/domain/leagues";
import {
  createThresholdReward,
  listThresholdRewardClaims,
  markThresholdRewardDelivered,
} from "@/modules/participation/domain/threshold-rewards";
import { applause } from "@/modules/participation/schema";
import { setSocialVisibleAs } from "@/modules/people";
import { t } from "@/shared/copy";
import { dayKeyFor, mondayOf } from "@/shared/lib/dates-pure";
import { DomainError } from "@/shared/lib/errors";
import {
  seedCheckIn,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedOccasion,
  seedTerm,
} from "../factories";
import { actor } from "../factories/actor";
import { allAtOnce, seedCrowd } from "../helpers/crowd";
import { firstThenSecond, holdTransaction, outcome } from "../helpers/locks";
import { deliver } from "../helpers/outbox";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(() => closeDb());

async function committeePair() {
  const termId = await seedTerm();
  const committeeId = await seedCommittee("social-comite", "Comité Social");
  const ana = await seedMember("ana.social@eafit.edu.co");
  const beto = await seedMember("beto.social@eafit.edu.co");
  await seedCommitteeMembership(ana, committeeId, termId);
  await seedCommitteeMembership(beto, committeeId, termId);
  return { termId, committeeId, ana, beto };
}

describe("aplausos y muro (ADR-176)", () => {
  it("quien recibe siempre lo ve; el muro solo si los dos tienen la actividad prendida", async () => {
    const { termId, committeeId, ana, beto } = await committeePair();

    await giveApplauseAs(actor(ana), {
      toPersonId: beto,
      committeeId,
      message: "Gracias por ayer",
    });

    expect((await listApplauseReceived(beto)).map((item) => item.message)).toEqual([
      "Gracias por ayer",
    ]);
    expect(await listCommitteeApplause(committeeId, termId)).toEqual([]);

    await setSocialVisibleAs(actor(ana), true);
    await setSocialVisibleAs(actor(beto), true);
    expect(await listCommitteeApplause(committeeId, termId)).toHaveLength(1);

    // Apagarla lo esconde desde ya, también lo que ya había salido.
    await setSocialVisibleAs(actor(ana), false);
    expect(await listCommitteeApplause(committeeId, termId)).toEqual([]);
  });

  it("no se aplaude a sí misma ni a alguien de otro comité, y hay tope de cinco al día", async () => {
    const { committeeId, ana, beto } = await committeePair();
    const outsider = await seedMember("otra.social@eafit.edu.co");

    await expect(
      giveApplauseAs(actor(ana), { toPersonId: ana, committeeId, message: "Yo misma" }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      giveApplauseAs(actor(ana), { toPersonId: outsider, committeeId, message: "Hola" }),
    ).rejects.toBeInstanceOf(DomainError);
    for (let index = 0; index < 5; index += 1) {
      await giveApplauseAs(actor(ana), {
        toPersonId: beto,
        committeeId,
        message: `Gracias ${index}`,
      });
    }
    await expect(
      giveApplauseAs(actor(ana), { toPersonId: beto, committeeId, message: "Una más" }),
    ).rejects.toThrow(t("T-4970", { n: 5 }));
  });

  it("aplauden todos a la vez, más gente que conexiones: llegan todos los aplausos", async () => {
    const termId = await seedTerm();
    const committeeId = await seedCommittee("aplauso-comite", "Comité del aplauso");
    const people = await seedCrowd("aplauso.comite");
    for (const { id } of people) await seedCommitteeMembership(id, committeeId, termId);

    await allAtOnce(people, ({ id }, index) =>
      giveApplauseAs(actor(id), {
        toPersonId: people[(index + 1) % people.length]?.id ?? "",
        committeeId,
        message: "Qué buen trabajo",
      }),
    );

    expect(await getDb().$count(applause, eq(applause.committeeId, committeeId))).toBe(
      people.length,
    );
  });

  it("al anonimizar se borran los aplausos que dio y recibió, y los ajenos quedan", async () => {
    const { termId, committeeId, ana, beto } = await committeePair();
    const caro = await seedMember("caro.social@eafit.edu.co");
    await seedCommitteeMembership(caro, committeeId, termId);
    await giveApplauseAs(actor(ana), { toPersonId: beto, committeeId, message: "Bien" });
    await giveApplauseAs(actor(beto), { toPersonId: ana, committeeId, message: "Igual" });
    await giveApplauseAs(actor(beto), { toPersonId: caro, committeeId, message: "Ajeno" });

    await deliver(eventOf(personAnonymized, { actorId: null, personId: ana }));

    expect(await listApplauseReceived(ana)).toEqual([]);
    expect(await listApplauseReceived(beto)).toEqual([]);
    expect((await listApplauseReceived(caro)).map((item) => item.message)).toEqual(["Ajeno"]);
  });
});

describe("metas colectivas y recompensas (ADR-177)", () => {
  it("una meta de asistencias suma las aprobadas del rango y se cumple", async () => {
    const termId = await seedTerm();
    const ana = await seedMember("ana.meta@eafit.edu.co");
    const beto = await seedMember("beto.meta@eafit.edu.co");
    const caro = await seedMember("caro.meta@eafit.edu.co");
    const { id } = await seedOccasion(termId, { title: "Asamblea de la meta" });
    await seedCheckIn(id, ana, "APPROVED");
    await seedCheckIn(id, beto, "APPROVED");
    await seedCheckIn(id, caro, "PENDING");
    // El último instante antes del rango y el primero después, en la hora de Colombia.
    for (const startsAt of ["2020-01-01T04:59:59Z", "2100-01-01T05:00:00Z"]) {
      const outside = await seedOccasion(termId, { startsAt: new Date(startsAt) });
      await seedCheckIn(outside.id, ana, "APPROVED");
    }
    const today = new Date().toISOString().slice(0, 10);
    await runCommand(actor(ana), (ctx) =>
      createGoal(ctx, {
        title: "Dos asistencias",
        metric: "CHECKINS",
        target: 2,
        startsOn: "2020-01-01",
        endsOn: "2099-12-31",
      }),
    );

    const [goal] = await listActiveGoals([], today);

    expect(goal).toMatchObject({ title: "Dos asistencias", progress: 2, done: true });
  });

  it("una meta de un comité solo cuenta asistencias", async () => {
    const committeeId = await seedCommittee("meta-comite", "Comité de la meta");
    const ana = await seedMember("ana.comite@eafit.edu.co");

    await expect(
      runCommand(actor(ana), (ctx) =>
        createGoal(ctx, {
          title: "Retos del comité",
          metric: "CHALLENGES",
          target: 5,
          committeeId,
          startsOn: "2020-01-01",
          endsOn: "2099-12-31",
        }),
      ),
    ).rejects.toThrow(t("T-4991"));
  });

  it("reclamar exige el saldo, va una sola vez y no toca los puntos; ADMIN la marca entregada", async () => {
    const termId = await seedTerm();
    const ana = await seedMember("ana.recompensa@eafit.edu.co");
    const { id: rewardId } = await runCommand(actor(ana), (ctx) =>
      createThresholdReward(ctx, { termId, points: 10, title: "Camiseta de la OE" }),
    );

    await expect(claimThresholdRewardAs(actor(ana), rewardId)).rejects.toThrow(t("T-4980"));
    await adjustPointsAs(actor(ana), { personId: ana, termId, points: 10, reason: "Sintético" });
    await claimThresholdRewardAs(actor(ana), rewardId);
    await expect(claimThresholdRewardAs(actor(ana), rewardId)).rejects.toThrow(t("T-4981"));

    const [claim] = (await listThresholdRewardClaims({ pending: true, page: 1, pageSize: 10 }))
      .rows;
    if (!claim) throw new Error("no quedó la entrega");
    await runCommand(actor(ana), (ctx) => markThresholdRewardDelivered(ctx, claim.id));
    expect((await listThresholdRewardsFor(ana, termId))[0]?.deliveredAt).toBeInstanceOf(Date);
  });

  it("la reclaman todos a la vez, más gente que conexiones: queda una entrega por persona", async () => {
    const termId = await seedTerm();
    const people = await seedCrowd("reclamo.recompensa");
    const admin = actor(people[0]?.id ?? "");
    for (const { id: personId } of people) {
      await adjustPointsAs(admin, { personId, termId, points: 10, reason: "Sintético" });
    }
    const { id: rewardId } = await runCommand(admin, (ctx) =>
      createThresholdReward(ctx, { termId, points: 10, title: "Camiseta de la OE" }),
    );

    await allAtOnce(people, ({ id }) => claimThresholdRewardAs(actor(id), rewardId));

    const { rows } = await listThresholdRewardClaims({ pending: true, page: 1, pageSize: 100 });
    expect(rows.map((row) => row.personId).sort()).toEqual(people.map((row) => row.id).sort());
  });
});

/** Ana y Beto abrieron su liga esta semana; Ana, con puntos, asciende la que viene. */
async function openLeague() {
  const termId = await seedTerm();
  const ana = await seedMember("ana.liga.abierta@eafit.edu.co");
  const beto = await seedMember("beto.liga.abierta@eafit.edu.co");
  await setSocialVisibleAs(actor(ana), true);
  await setSocialVisibleAs(actor(beto), true);
  await adjustPointsAs(actor(ana), { personId: ana, termId, points: 15, reason: "Sintético" });
  const now = new Date();
  await myLeague(beto, now);
  await myLeague(ana, now);
  return { ana, beto, nextWeek: new Date(now.getTime() + 7 * 86_400_000) };
}

describe("ligas semanales (ADR-178)", () => {
  it("con la actividad apagada no entra; prendida empieza en Bronce y sube al cerrar la semana", async () => {
    const termId = await seedTerm();
    const ana = await seedMember("ana.liga@eafit.edu.co");
    const beto = await seedMember("beto.liga@eafit.edu.co");

    expect(await myLeague(ana)).toBeNull();

    await setSocialVisibleAs(actor(ana), true);
    await setSocialVisibleAs(actor(beto), true);
    await adjustPointsAs(actor(ana), { personId: ana, termId, points: 15, reason: "Sintético" });
    const now = new Date();
    // Entra a la liga quien la abre: Beto primero, para que salga en la tabla de Ana.
    await myLeague(beto, now);
    const league = await myLeague(ana, now);
    expect(league).toMatchObject({ tier: "BRONCE", myPoints: 15 });
    expect(league?.table.map((row) => row.points)).toEqual([15, 0]);

    const nextWeek = new Date(now.getTime() + 7 * 86_400_000);
    expect(await closeLeagueWeek(nextWeek)).toEqual({ moved: 2 });
    expect(await closeLeagueWeek(nextWeek)).toEqual({ moved: 0 });
    expect(await myLeague(ana, nextWeek)).toMatchObject({ tier: "PLATA", promoted: true });
    expect(await myLeague(beto, nextWeek)).toMatchObject({ tier: "BRONCE", promoted: false });
  });

  it("quien abre su liga antes del cierre del lunes no pierde su ascenso", async () => {
    const { ana, beto, nextWeek } = await openLeague();

    // El lunes siguiente Ana abre su liga antes de que corra el cierre programado.
    expect(await myLeague(ana, nextWeek)).toMatchObject({ tier: "PLATA", promoted: true });
    expect(await closeLeagueWeek(nextWeek)).toEqual({ moved: 0 });
    expect(await myLeague(ana, nextWeek)).toMatchObject({ tier: "PLATA", promoted: true });
    expect(await myLeague(beto, nextWeek)).toMatchObject({ tier: "BRONCE", promoted: false });
  });

  for (const first of ["el cierre", "la persona"] as const) {
    it(`si ${first} llega primero y el otro a la vez, el resultado se aplica una sola vez`, async () => {
      const { ana, beto, nextWeek } = await openLeague();

      const weekStart = mondayOf(dayKeyFor(nextWeek));
      const closing = () => closeLeagueWeek(nextWeek);
      const opening = () => myLeague(ana, nextWeek);
      // Se retiene el cierre de esa semana: los dos hacen cola y entran de a uno.
      const held = await holdTransaction((tx) =>
        shortAdvisoryLock(tx, `league-close:${weekStart}`),
      );
      const results =
        first === "el cierre"
          ? await firstThenSecond(held, closing, opening)
          : await firstThenSecond(held, opening, closing);
      expect(results.map(outcome)).toEqual(["ok", "ok"]);

      expect(await myLeague(ana, nextWeek)).toMatchObject({ tier: "PLATA", promoted: true });
      expect(await myLeague(beto, nextWeek)).toMatchObject({ tier: "BRONCE", promoted: false });
      expect(await closeLeagueWeek(nextWeek)).toEqual({ moved: 0 });
    });
  }
});
