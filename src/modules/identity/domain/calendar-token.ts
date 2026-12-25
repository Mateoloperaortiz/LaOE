import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, type Executor, runCommand, SYSTEM_ACTOR } from "@/db/tx";
import {
  belongsToday,
  canParticipate,
  getMembershipRef,
  lockMembershipCycle,
} from "@/modules/people";
import { calendarToken } from "../schema";
import { ForbiddenError } from "./errors";
import { lockParticipant } from "./participant";

// Token del calendario personal (ADR-038): una capacidad de solo lectura sobre la agenda propia, en
// claro para que Ajustes muestre siempre la URL; regenerarlo invalida el anterior.

const CALENDAR_TOKEN = /^[A-Za-z0-9_-]{24,64}$/;

function newToken(): string {
  return randomBytes(24).toString("base64url");
}

/** El token vigente de la persona; se crea al primer uso. */
export async function getOrCreateCalendarToken(personId: string): Promise<string> {
  if (!canParticipate((await getMembershipRef(personId))?.status)) {
    throw new ForbiddenError();
  }
  const [existing] = await getDb()
    .select({ token: calendarToken.token })
    .from(calendarToken)
    .where(eq(calendarToken.personId, personId))
    .limit(1);
  if (existing) {
    return existing.token;
  }
  // Leer no toma el candado; crear sí, y vuelve a mirar la membresía con él tomado.
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    await lockParticipant(ctx.tx, personId);
    const token = newToken();
    await ctx.tx
      .insert(calendarToken)
      .values({ personId, token })
      .onConflictDoNothing({ target: calendarToken.personId });
    const [row] = await ctx.tx
      .select({ token: calendarToken.token })
      .from(calendarToken)
      .where(eq(calendarToken.personId, personId))
      .limit(1);
    return row?.token ?? token;
  });
}

/** Regenera el token del actor: el enlace anterior deja de funcionar. */
export async function rotateCalendarTokenAs(actor: Actor & { personId: string }): Promise<string> {
  const { personId } = actor;
  const token = newToken();
  await runCommand(actor, async (ctx) => {
    await lockParticipant(ctx.tx, personId);
    await ctx.tx
      .insert(calendarToken)
      .values({ personId, token })
      .onConflictDoUpdate({
        target: calendarToken.personId,
        set: { token, createdAt: new Date(), lastUsedAt: null },
      });
    await ctx.audit({
      action: "calendar-token.rotated",
      entityType: "calendar_token",
      entityId: personId,
    });
  });
  return token;
}

/** Persona dueña del token, estampando el último uso; null si no existe. */
export async function resolveCalendarToken(
  token: string,
  now = new Date(),
): Promise<string | null> {
  if (!CALENDAR_TOKEN.test(token)) {
    return null;
  }
  const db = getDb();
  const [row] = await db
    .select({ personId: calendarToken.personId })
    .from(calendarToken)
    .where(eq(calendarToken.token, token))
    .limit(1);
  if (!row) {
    return null;
  }
  await db.update(calendarToken).set({ lastUsedAt: now }).where(eq(calendarToken.token, token));
  return row.personId;
}

/**
 * Retira el token de quien sale o se anonimiza: el enlace viejo no queda dormido ni revive si la
 * persona vuelve. Devuelve cuántos borró.
 */
export async function deleteCalendarTokenFor(exec: Executor, personId: string): Promise<number> {
  const rows = await exec
    .delete(calendarToken)
    .where(eq(calendarToken.personId, personId))
    .returning({ id: calendarToken.id });
  return rows.length;
}

/**
 * Retira los tokens de quien salió o fue anonimizado y no perdió el suyo en la baja. Decide cada
 * borrado con el candado del ciclo de membresía y el estado vigente, para no llevarse el de quien
 * acaba de volver. Devuelve cuántos borró.
 */
export async function pruneCalendarTokens(): Promise<number> {
  const holders = await getDb().select({ personId: calendarToken.personId }).from(calendarToken);
  let deleted = 0;
  for (const { personId } of holders) {
    deleted += await runCommand(SYSTEM_ACTOR, async (ctx) => {
      const state = await lockMembershipCycle(ctx.tx, personId);
      if (belongsToday(state)) {
        return 0;
      }
      return deleteCalendarTokenFor(ctx.tx, personId);
    });
  }
  return deleted;
}
