import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { shortAdvisoryLock } from "@/db/locks";
import { type Actor, runCommand } from "@/db/tx";
import { adjustPointsAs, balanceFor, cancelOccasionAs, myLeague } from "@/modules/participation";
import { checkIn, occasion, pointEntry } from "@/modules/participation/schema";
import { setSocialVisibleAs } from "@/modules/people";
import {
  cancelMarketAs,
  createMarketAs,
  getMatchCap,
  myPredictions,
  openMarketAs,
  placePredictionAs,
  setMatchCapAs,
} from "@/modules/predictions";
import { cancelMarket, resolveMarket } from "@/modules/predictions/domain/predictions";
import { predictionMarket, predictionOption, predictionTicket } from "@/modules/predictions/schema";
import { t, tList } from "@/shared/copy";
import { seedCheckIn, seedMember, seedOccasion, seedTerm, seedWorkGroup } from "../factories";
import { seedAppointee } from "../factories/appointee";
import { allAtOnce, seedCrowd } from "../helpers/crowd";
import { firstThenSecond, holdTerm, holdTransaction, outcome } from "../helpers/locks";
import { drainOutbox } from "../helpers/outbox";
import { truncateAll } from "./db";

// Los pronósticos del Athletic (ADR-197 y su precisión): los maneja quien lidera el Athletic; el
// tope lo fija Gestión Humana; pronostica quien registró su asistencia, hasta que el partido
// empieza, con sus GH Points; se paga por bolsa, y el parley tiene su propia bolsa.

const rejections = tList("T-5149");
const HOUR = 3_600_000;

async function setup() {
  const termId = await seedTerm();
  const leaderId = await seedMember("lider.athletic@eafit.edu.co");
  await seedWorkGroup(termId, "Athletic", {
    kind: "WORK_COMMITTEE",
    code: "ATHLETIC",
    leaderPersonId: leaderId,
  });
  const ghId = await seedAppointee("vp.gh.pronosticos@eafit.edu.co", termId, "VP_GH");
  const match = await seedOccasion(termId, {
    title: "Final de fútbol",
    category: "ATHLETIC_MATCH",
    startsAt: new Date(Date.now() + 2 * HOUR),
  });
  const attendee = async (name: string) =>
    attends(await seedMember(`${name}.pronostico@eafit.edu.co`), termId, match.id);
  return {
    termId,
    match: match.id,
    leader: { personId: leaderId, ip: null },
    gh: { personId: ghId, ip: null },
    people: await Promise.all([
      attendee("ana"),
      attendee("beto"),
      attendee("caro"),
      attendee("dani"),
    ]),
  };
}

/** Con asistencia al partido y 50 GH Points. */
async function attends(id: string, termId: string, matchId: string) {
  await giveGh(id, termId, 50);
  await seedCheckIn(matchId, id, "PENDING");
  return { id, actor: { personId: id, ip: null } };
}

type Fixture = Awaited<ReturnType<typeof setup>>;
type Market = Awaited<ReturnType<typeof marketWithOptions>>;

async function marketWithOptions(f: Fixture, title: string) {
  const { id } = await createMarketAs(f.leader, {
    occasionId: f.match,
    title,
    options: ["Gana la OE", "Empate", "Pierde la OE"],
  });
  const options = await getDb()
    .select()
    .from(predictionOption)
    .where(eq(predictionOption.marketId, id))
    .orderBy(predictionOption.sortOrder);
  return { id, options: options.map((option) => option.id) };
}

async function openResultAndGoals(f: Fixture) {
  const result = await marketWithOptions(f, "Resultado");
  const goals = await marketWithOptions(f, "Quién mete el primer gol");
  await openMarketAs(f.leader, result.id);
  await openMarketAs(f.leader, goals.id);
  return { result, goals };
}

/** Una apuesta al partido: cada elección es un pronóstico y la posición de su opción. */
function bet(f: Fixture, actor: Actor, stake: number, ...picks: [Market, number][]) {
  return placePredictionAs(actor, {
    occasionId: f.match,
    stake,
    picks: picks.map(([market, option]) => ({
      marketId: market.id,
      optionId: market.options[option] ?? "",
    })),
  });
}

async function giveGh(personId: string, termId: string, points: number) {
  const gh = await seedMember(`ajuste.${personId}@eafit.edu.co`);
  await adjustPointsAs(
    { personId: gh, ip: null },
    { personId, termId, points, reason: "Saldo sintético" },
  );
}

/** Gana la primera opción, con el partido ya empezado: el resultado se registra después del inicio. */
function resolveAfterKickoff(f: Fixture, market: Market) {
  return runCommand(f.leader, (ctx) =>
    resolveMarket(ctx, market.id, market.options[0] ?? "", new Date(Date.now() + 3 * HOUR)),
  );
}

describe("quién maneja los pronósticos", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("el tope lo fija Gestión Humana, y sin tope no se abre ningún pronóstico", async () => {
    const f = await setup();
    const market = await marketWithOptions(f, "Resultado");

    await expect(openMarketAs(f.leader, market.id)).rejects.toThrow(rejections[6]);
    await expect(setMatchCapAs(f.leader, 20)).rejects.toThrow(rejections[2]);
    await setMatchCapAs(f.gh, 20);
    expect(await getMatchCap()).toBe(20);
    await openMarketAs(f.leader, market.id);
  });

  it("solo quien lidera el Athletic crea pronósticos, y solo de partidos del Athletic", async () => {
    const f = await setup();
    await expect(
      createMarketAs(f.gh, { occasionId: f.match, title: "Resultado", options: ["Sí", "No"] }),
    ).rejects.toThrow(rejections[0]);
    const other = await seedOccasion(f.termId, { startsAt: new Date(Date.now() + HOUR) });
    await expect(
      createMarketAs(f.leader, { occasionId: other.id, title: "Resultado", options: ["Sí", "No"] }),
    ).rejects.toThrow(rejections[1]);
    await expect(
      createMarketAs(f.leader, { occasionId: f.match, title: "Resultado", options: ["Sí", "Sí"] }),
    ).rejects.toThrow(rejections[4]);
  });
});

describe("pronosticar", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("descuenta lo apostado de los GH Points, dentro del tope y del saldo, y solo con asistencia", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 20);
    const market = await marketWithOptions(f, "Resultado");
    await openMarketAs(f.leader, market.id);
    const [ana] = f.people;

    await bet(f, ana.actor, 15, [market, 0]);
    expect(await balanceFor(ana.id, f.termId)).toBe(35);
    await expect(bet(f, ana.actor, 6, [market, 0])).rejects.toThrow(t("T-5153", { n: 5 }));

    const withoutAttendance = await seedMember("sin.asistencia@eafit.edu.co");
    await giveGh(withoutAttendance, f.termId, 50);
    await expect(bet(f, { personId: withoutAttendance, ip: null }, 5, [market, 0])).rejects.toThrow(
      rejections[9],
    );

    const broke = await seedMember("sin.saldo@eafit.edu.co");
    await giveGh(broke, f.termId, 3);
    await seedCheckIn(f.match, broke, "APPROVED");
    await expect(bet(f, { personId: broke, ip: null }, 5, [market, 0])).rejects.toThrow(
      rejections[12],
    );
  });

  it("reparte la bolsa al registrar el resultado, y devuelve a quien ya no figura como asistente", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 30);
    const market = await marketWithOptions(f, "Resultado");
    await openMarketAs(f.leader, market.id);
    const [ana, beto, caro, dani] = f.people;
    await bet(f, ana.actor, 10, [market, 0]);
    await bet(f, beto.actor, 30, [market, 0]);
    await bet(f, caro.actor, 20, [market, 1]);
    await bet(f, dani.actor, 10, [market, 1]);
    // A Dani le anularon la asistencia: no entra a la bolsa y se le devuelve.
    await getDb()
      .update(checkIn)
      .set({ status: "REJECTED" })
      .where(and(eq(checkIn.occasionId, f.match), eq(checkIn.personId, dani.id)));

    await resolveAfterKickoff(f, market);

    expect(await balanceFor(ana.id, f.termId)).toBe(50 - 10 + 15);
    expect(await balanceFor(beto.id, f.termId)).toBe(50 - 30 + 45);
    expect(await balanceFor(caro.id, f.termId)).toBe(30);
    expect(await balanceFor(dani.id, f.termId)).toBe(50);
    const kinds = (
      await getDb()
        .select({ kind: pointEntry.kind })
        .from(pointEntry)
        .where(eq(pointEntry.personId, dani.id))
    ).map((row) => row.kind);
    expect(kinds.sort()).toEqual(["ADJUSTMENT", "PREDICTION_REFUND", "PREDICTION_STAKE"]);
    const mine = await myPredictions(beto.id);
    expect(mine.tickets[0]).toMatchObject({ status: "WON", stake: 30, payout: 45 });
  });

  it("no se pronostica cuando el partido ya empezó ni en un pronóstico sin abrir, resuelto o cancelado", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 30);
    const draft = await marketWithOptions(f, "Tarjetas amarillas");
    const { result, goals } = await openResultAndGoals(f);
    const open = await marketWithOptions(f, "Diferencia de goles");
    await openMarketAs(f.leader, open.id);
    await resolveAfterKickoff(f, result);
    await cancelMarketAs(f.leader, goals.id);
    const [ana] = f.people;
    for (const market of [draft, result, goals]) {
      await expect(bet(f, ana.actor, 5, [market, 0])).rejects.toThrow(rejections[11]);
    }
    await bet(f, ana.actor, 5, [open, 0]);
    await getDb()
      .update(occasion)
      .set({ startsAt: new Date(Date.now() - 1000) })
      .where(eq(occasion.id, f.match));
    await expect(bet(f, ana.actor, 5, [open, 0])).rejects.toThrow(rejections[3]);
    expect(await balanceFor(ana.id, f.termId)).toBe(45);
  });
});

describe("el parley", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("tiene su propia bolsa, que se reparte cuando se resuelven todos sus pronósticos", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 30);
    const { result, goals } = await openResultAndGoals(f);
    const [ana, beto] = f.people;
    await bet(f, ana.actor, 10, [result, 0], [goals, 0]);
    await bet(f, beto.actor, 20, [result, 0], [goals, 1]);
    await expect(bet(f, ana.actor, 1, [result, 0], [result, 1])).rejects.toThrow(rejections[10]);

    await resolveAfterKickoff(f, result);
    // Falta un pronóstico del parley: todavía nadie cobra.
    expect(await balanceFor(ana.id, f.termId)).toBe(40);
    await resolveAfterKickoff(f, goals);
    expect(await balanceFor(ana.id, f.termId)).toBe(40 + 30);
    expect(await balanceFor(beto.id, f.termId)).toBe(30);
  });

  it("un parley con un pronóstico cancelado se devuelve", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 30);
    const { result, goals } = await openResultAndGoals(f);
    const [ana] = f.people;
    await bet(f, ana.actor, 10, [result, 0], [goals, 0]);

    await cancelMarketAs(f.leader, goals.id);
    await resolveAfterKickoff(f, result);
    expect(await balanceFor(ana.id, f.termId)).toBe(50);
    const [ticket] = await ticketsOf(ana.id);
    expect(ticket).toMatchObject({ status: "REFUNDED", payout: 10 });
  });
});

/** Lo que tiene cada quien en el libro: los puntos no se crean ni se destruyen. */
async function ledgerTotal(termId: string): Promise<number> {
  const [row] = await getDb()
    .select({ total: sql<number>`coalesce(sum(${pointEntry.points}), 0)::int` })
    .from(pointEntry)
    .where(eq(pointEntry.termId, termId));
  return row?.total ?? 0;
}

async function ticketsOf(personId: string) {
  return getDb().select().from(predictionTicket).where(eq(predictionTicket.personId, personId));
}

describe("cancelar el partido", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("anula sus pronósticos abiertos y devuelve lo apostado, una sola vez", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 30);
    const { result, goals } = await openResultAndGoals(f);
    const draft = await marketWithOptions(f, "Tarjetas amarillas");
    const [ana, beto, caro] = f.people;
    await bet(f, ana.actor, 10, [result, 0]);
    await bet(f, beto.actor, 20, [result, 1], [goals, 0]);
    await bet(f, caro.actor, 5, [goals, 2]);
    const before = await ledgerTotal(f.termId);

    await cancelOccasionAs(f.gh, f.match, "Se suspendió por lluvia");
    await drainOutbox();

    expect(await balanceFor(ana.id, f.termId)).toBe(50);
    expect(await balanceFor(beto.id, f.termId)).toBe(50);
    expect(await balanceFor(caro.id, f.termId)).toBe(50);
    expect(await ledgerTotal(f.termId)).toBe(before + 35);
    for (const who of [ana, beto, caro]) {
      const [ticket] = await ticketsOf(who.id);
      expect(ticket).toMatchObject({ status: "REFUNDED" });
      expect(ticket?.payout).toBe(ticket?.stake);
    }
    const markets = await getDb()
      .select({ id: predictionMarket.id, status: predictionMarket.status })
      .from(predictionMarket)
      .where(eq(predictionMarket.occasionId, f.match));
    expect(new Set(markets.map((market) => market.status))).toEqual(new Set(["CANCELLED"]));
    expect(markets.map((market) => market.id).sort()).toEqual(
      [result.id, goals.id, draft.id].sort(),
    );

    // Otra vuelta del aviso, o cancelar a mano lo ya anulado, no devuelve dos veces.
    await expect(cancelOccasionAs(f.gh, f.match, "Otra vez")).rejects.toThrow();
    await expect(cancelMarketAs(f.leader, result.id)).rejects.toThrow(rejections[5]);
    await drainOutbox();
    expect(await balanceFor(beto.id, f.termId)).toBe(50);
    const refunds = await getDb()
      .select({ id: pointEntry.id })
      .from(pointEntry)
      .where(and(eq(pointEntry.termId, f.termId), eq(pointEntry.kind, "PREDICTION_REFUND")));
    expect(refunds).toHaveLength(3);
  });
});

describe("el tope por partido", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("lo devuelto no cuenta contra el tope", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 20);
    const { result, goals } = await openResultAndGoals(f);
    const [ana] = f.people;
    await bet(f, ana.actor, 20, [result, 0]);
    await cancelMarketAs(f.leader, result.id);
    expect(await balanceFor(ana.id, f.termId)).toBe(50);
    expect((await myPredictions(ana.id)).matches[0]?.remaining).toBe(20);

    await bet(f, ana.actor, 20, [goals, 0]);
    expect(await balanceFor(ana.id, f.termId)).toBe(30);
    expect((await myPredictions(ana.id)).matches[0]?.remaining).toBe(0);
    await expect(bet(f, ana.actor, 1, [goals, 1])).rejects.toThrow(t("T-5153", { n: 0 }));
  });
});

// Las carreras se fijan con candados de la base y no con esperas (`tests/helpers/locks.ts`): la prueba
// retiene algo que el primer comando necesita, lanza el segundo, y solo suelta cuando PostgreSQL ve a
// los dos en cola. Si el segundo termina sin esperar al primero, nada los serializa.

const retainPerson = (personId: string) =>
  holdTransaction((tx) => shortAdvisoryLock(tx, `prediction:${personId}`));

describe("los pronósticos de un partido no se cruzan", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  for (const closing of ["resolver", "cancelar"] as const) {
    it(`una apuesta que entra mientras se va a ${closing} queda cerrada o no entra`, async () => {
      const f = await setup();
      await setMatchCapAs(f.gh, 30);
      const result = await marketWithOptions(f, "Resultado");
      await openMarketAs(f.leader, result.id);
      const [ana, beto] = f.people;
      const before = await ledgerTotal(f.termId);
      await bet(f, beto.actor, 10, [result, 1]);

      // La apuesta de Ana lee los pronósticos y espera su candado por persona; el cierre llega detrás.
      const [placed, closed] = await firstThenSecond(
        await retainPerson(ana.id),
        () => bet(f, ana.actor, 10, [result, 0]),
        () =>
          closing === "resolver"
            ? resolveAfterKickoff(f, result)
            : runCommand(f.leader, (ctx) =>
                cancelMarket(ctx, result.id, new Date(Date.now() + 3 * HOUR)),
              ),
      );
      expect(outcome(placed)).toBe("ok");
      expect(outcome(closed)).toBe("ok");

      const open = await getDb()
        .select({ id: predictionTicket.id })
        .from(predictionTicket)
        .where(and(eq(predictionTicket.occasionId, f.match), eq(predictionTicket.status, "OPEN")));
      expect(open).toEqual([]);
      // Cada apuesta volvió a la bolsa y la bolsa se repartió entera: el libro suma lo de antes.
      expect(await ledgerTotal(f.termId)).toBe(before);
    });
  }

  it("pronostican todos a la vez, más gente que conexiones: entran todos, y el cierre liquida con apuestas en cola", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 30);
    const { result, goals } = await openResultAndGoals(f);
    const crowd = [];
    for (const { id } of await seedCrowd("tribuna.pronostico")) {
      crowd.push(await attends(id, f.termId, f.match));
    }
    const before = await ledgerTotal(f.termId);

    await allAtOnce(crowd, (person, index) => bet(f, person.actor, 10, [result, index % 2]));

    expect(await ledgerTotal(f.termId)).toBe(before - 10 * crowd.length);

    // El cierre va de primero para tomar el partido con las demás conexiones en manos de las apuestas del
    // otro pronóstico, que esperan detrás: liquidar tampoco puede pedir otra.
    await allAtOnce(
      [
        () => resolveAfterKickoff(f, result),
        ...crowd.map((person) => () => bet(f, person.actor, 10, [goals, 0])),
      ],
      async (run) => void (await run()),
    );
    await cancelMarketAs(f.leader, goals.id);

    expect(await ledgerTotal(f.termId)).toBe(before);
  });

  it("dos resultados del mismo partido van de a uno, y el parley que incluye los dos se liquida", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 30);
    const { result, goals } = await openResultAndGoals(f);
    const [ana, beto, caro, dani] = f.people;
    const before = await ledgerTotal(f.termId);
    await bet(f, ana.actor, 10, [result, 0]);
    await bet(f, beto.actor, 10, [goals, 0]);
    await bet(f, caro.actor, 10, [result, 0], [goals, 0]);
    await bet(f, dani.actor, 10, [result, 0], [goals, 1]);

    // El primer resultado espera la fila del semestre para pagar sus sencillos; el segundo, detrás.
    const results = await firstThenSecond(
      await holdTerm(f.termId),
      () => resolveAfterKickoff(f, result),
      () => resolveAfterKickoff(f, goals),
    );
    expect(results.map(outcome)).toEqual(["ok", "ok"]);

    const open = await getDb()
      .select({ id: predictionTicket.id })
      .from(predictionTicket)
      .where(and(eq(predictionTicket.occasionId, f.match), eq(predictionTicket.status, "OPEN")));
    expect(open).toEqual([]);
    expect(await balanceFor(caro.id, f.termId)).toBe(50 + 10);
    expect(await ledgerTotal(f.termId)).toBe(before);
  });
});

describe("la liga semanal", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("una devolución no suma, y de un premio suma solo lo ganado de más", async () => {
    const f = await setup();
    await setMatchCapAs(f.gh, 30);
    const { result, goals } = await openResultAndGoals(f);
    const [ana, beto, caro] = f.people;
    for (const who of [ana, beto, caro]) await setSocialVisibleAs(who.actor, true);
    await bet(f, ana.actor, 10, [result, 0]);
    await bet(f, beto.actor, 30, [result, 1]);
    await bet(f, caro.actor, 20, [goals, 0]);
    await resolveAfterKickoff(f, result);
    await cancelMarketAs(f.leader, goals.id);
    // Ana cobró 40 por 10 apostados; a Caro le devolvieron sus 20.
    expect(await balanceFor(ana.id, f.termId)).toBe(80);
    expect(await balanceFor(caro.id, f.termId)).toBe(50);

    // Los 50 del saldo inicial son un ajuste de esta semana y cuentan; lo apostado nunca resta.
    expect((await myLeague(ana.id))?.myPoints).toBe(50 + 30);
    expect((await myLeague(beto.id))?.myPoints).toBe(50);
    expect((await myLeague(caro.id))?.myPoints).toBe(50);
  });
});
