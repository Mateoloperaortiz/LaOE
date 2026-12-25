import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { advisoryLock } from "@/db/locks";
import { SYSTEM_ACTOR } from "@/db/tx";
import {
  balanceFor,
  getGamificationLaunch,
  getPresenceStreak,
  hostCheckInAs,
  setGamificationEnabledAs,
} from "@/modules/participation";
import { appConfig } from "@/modules/system/schema";
import { pointSeparationPolicy } from "@/modules/terms/schema";
import { seedCheckIn, seedOccasion, seedTerm, seedVeteran } from "../factories";
import { firstThenSecond, holdTransaction, outcome } from "../helpers/locks";
import { auditRows } from "../helpers/records";
import { db, truncateAll } from "./db";

const at = (day: string) => new Date(`${day}T17:00:00Z`);
const launchMigration = readFileSync(
  "drizzle/0056_lanzamiento_efectivo_de_gamificacion.sql",
  "utf8",
);

/** Una ocasión de 0 puntos de ese día, ya cerrada. */
const closedOccasion = (termId: string, day: string) =>
  seedOccasion(termId, { status: "CLOSED", startsAt: at(day), points: 0 });

/** El registro de la persona en una ocasión de ese día, por el comando, que recalcula su racha. */
async function checkInOn(day: string, personId: string, termId: string) {
  const occasion = await closedOccasion(termId, day);
  await hostCheckInAs(
    { personId, ip: null },
    { occasionId: occasion.id, personId, personName: "Persona Sintética", source: "ADMIN" },
  );
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at("2026-09-30"));
  await truncateAll();
});
afterEach(() => vi.useRealTimers());
afterAll(closeDb);

describe("primer lanzamiento efectivo de gamificación", () => {
  it("preparar la contabilidad con la bandera apagada no activa rachas ni entrega bonos", async () => {
    const personId = await seedVeteran("lanzamiento.pendiente@example.test");
    const termId = await seedTerm();
    for (const day of ["2026-09-08", "2026-09-15"]) {
      await checkInOn(day, personId, termId);
    }
    expect(await getGamificationLaunch()).toEqual({ launchedAt: null });
    expect(await getPresenceStreak(personId, termId)).toMatchObject({ launched: false, bonus: 0 });
    expect(await balanceFor(personId, termId)).toBe(0);
    await setGamificationEnabledAs(SYSTEM_ACTOR, false);
    expect(await getGamificationLaunch()).toEqual({ launchedAt: null });
  });

  it("la primera activación concurrente fija un solo instante y nunca paga semanas anteriores", async () => {
    const personId = await seedVeteran("lanzamiento.historia@example.test");
    const termId = await seedTerm();
    for (const day of ["2026-09-08", "2026-09-15", "2026-09-22"]) {
      await seedCheckIn((await closedOccasion(termId, day)).id, personId);
    }
    vi.setSystemTime(at("2026-09-25"));
    const held = await holdTransaction((tx) => advisoryLock(tx, "gamification-launch"));
    const activated = await firstThenSecond(
      held,
      () => setGamificationEnabledAs(SYSTEM_ACTOR, true),
      () => setGamificationEnabledAs(SYSTEM_ACTOR, true),
    );
    expect(activated.map(outcome)).toEqual(["ok", "ok"]);
    await Promise.all(
      Array.from({ length: 4 }, () => setGamificationEnabledAs(SYSTEM_ACTOR, true)),
    );
    expect(await getGamificationLaunch()).toEqual({ launchedAt: at("2026-09-25").toISOString() });
    // El reloj está quieto: solo la auditoría dice si otra activación volvió a escribir el instante.
    expect(await auditRows("config.updated", "gamification.launch")).toHaveLength(1);
    expect(await balanceFor(personId, termId)).toBe(0);
    vi.setSystemTime(at("2026-09-30"));
    await checkInOn("2026-09-29", personId, termId);
    expect(await balanceFor(personId, termId)).toBe(5);
    expect(await getPresenceStreak(personId, termId)).toMatchObject({
      launched: true,
      currentStreak: 4,
      bonus: 5,
    });
  });

  it("apagar retos conserva la constancia core ya lanzada y reactivar no mueve el lanzamiento ni el corte", async () => {
    const personId = await seedVeteran("lanzamiento.reactivar@example.test");
    const termId = await seedTerm();
    const policy = await db().select().from(pointSeparationPolicy);
    await seedCheckIn((await closedOccasion(termId, "2026-09-08")).id, personId);
    vi.setSystemTime(at("2026-09-10"));
    await setGamificationEnabledAs(SYSTEM_ACTOR, true);
    const firstLaunch = await getGamificationLaunch();
    await setGamificationEnabledAs(SYSTEM_ACTOR, false);
    vi.setSystemTime(at("2026-09-16"));
    await checkInOn("2026-09-15", personId, termId);
    expect(await balanceFor(personId, termId)).toBe(2);
    expect((await getPresenceStreak(personId, termId)).launched).toBe(true);
    vi.setSystemTime(at("2027-01-15"));
    await setGamificationEnabledAs(SYSTEM_ACTOR, true);
    expect(await getGamificationLaunch()).toEqual(firstLaunch);
    expect(await db().select().from(pointSeparationPolicy)).toEqual(policy);
    expect(await balanceFor(personId, termId)).toBe(2);
  });

  it.each([
    false,
    true,
  ])("la migración respeta enabled=%s y solo inicia automáticamente si ya estaba activo", async (enabled) => {
    const prepared = "2026-10-15T12:00:00.000Z";
    await db().transaction(async (tx) => {
      await tx.delete(appConfig).where(eq(appConfig.key, "gamification.launch"));
      await tx
        .update(appConfig)
        .set({ value: enabled })
        .where(eq(appConfig.key, "gamification.enabled"));
      await tx
        .update(appConfig)
        .set({ value: prepared })
        .where(eq(appConfig.key, "presenceStreak.launchedAt"));
      await tx.execute(sql.raw(launchMigration));
      const [launch] = await tx
        .select()
        .from(appConfig)
        .where(eq(appConfig.key, "gamification.launch"));
      const [flag] = await tx
        .select()
        .from(appConfig)
        .where(eq(appConfig.key, "gamification.enabled"));
      expect(launch?.value).toEqual({ at: enabled ? prepared : null });
      expect(flag?.value).toBe(enabled);
      // La promoción repetida tampoco cambia una activación ya reconocida.
      await tx
        .update(appConfig)
        .set({ value: "2027-03-15T12:00:00.000Z" })
        .where(eq(appConfig.key, "presenceStreak.launchedAt"));
      await tx.execute(sql.raw(launchMigration));
      expect(
        (await tx.select().from(appConfig).where(eq(appConfig.key, "gamification.launch")))[0]
          ?.value,
      ).toEqual(launch?.value);
    });
  });
});
