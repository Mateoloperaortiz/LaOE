import { and, asc, count, desc, eq, exists, gt, inArray, isNull, max, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { nativePushValidity, pushSubscription } from "../schema";
import { isKnownPushEndpoint, MAX_DEVICES_PER_PERSON } from "./push-endpoint-pure";

// Suscripciones push (ADR-038 regla 5, ADR-113 regla 6): un dispositivo por endpoint, solo de un
// servicio de push conocido y hasta diez por persona. Registrar el propio lo actualiza; el de otra
// persona no se reasigna. Se borra al quitar, al cerrar sesión en ese navegador (ADR-118 regla 17), al
// responder 404/410 o al salir de la OE.

export const subscriptionInputSchema = z.object({
  endpoint: z.url().max(2000).refine(isKnownPushEndpoint),
  keys: z.object({
    p256dh: z.string().min(16).max(512),
    auth: z.string().min(8).max(256),
  }),
});

export type SubscriptionInput = z.infer<typeof subscriptionInputSchema>;

export interface SubscriptionView {
  id: string;
  endpoint: string;
  userAgent: string | null;
  createdAt: Date;
  lastSeenAt: Date;
}

export type SubscriptionRecord = typeof pushSubscription.$inferSelect;
type SubscriptionRef = Pick<SubscriptionRecord, "id" | "personId" | "endpoint" | "nativePlatform">;

export function canAddressDevice(device: SubscriptionRef): boolean {
  return device.nativePlatform !== null || isKnownPushEndpoint(device.endpoint);
}

/** El endpoint ya es de otra persona y no se reasigna (ADR-113 regla 6); la ruta responde 409. */
export class SubscriptionTakenError extends DomainError {
  constructor() {
    super(t("T-3208"), "endpoint");
    this.name = "SubscriptionTakenError";
  }
}

/**
 * Registra el dispositivo del actor. Vuelve a validar el endpoint (no confía en la ruta), y dentro de
 * la transacción comprueba de quién es y cuántos tiene la persona, bajo un candado por persona: dos
 * registros simultáneos hacen fila y el tope no se pasa.
 */
export async function saveSubscriptionAs(
  actor: Actor,
  input: SubscriptionInput,
  userAgent: string | null,
  now = new Date(),
): Promise<{ id: string; created: boolean }> {
  const personId = actor.personId;
  if (!personId) {
    throw new Error("Sin persona");
  }
  const parsed = subscriptionInputSchema.parse(input);
  return runCommand(actor, async (ctx) => {
    await ctx.tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`push-subscription:${personId}`}, 0))`,
    );
    const [existing] = await ctx.tx
      .select({ id: pushSubscription.id, personId: pushSubscription.personId })
      .from(pushSubscription)
      .where(eq(pushSubscription.endpoint, parsed.endpoint))
      .limit(1);
    if (existing) {
      if (existing.personId !== personId) {
        throw new SubscriptionTakenError();
      }
      await ctx.tx
        .update(pushSubscription)
        .set({
          p256dh: parsed.keys.p256dh,
          auth: parsed.keys.auth,
          userAgent,
          lastSeenAt: now,
        })
        .where(eq(pushSubscription.id, existing.id));
      return { id: existing.id, created: false };
    }
    const [devices] = await ctx.tx
      .select({ n: count() })
      .from(pushSubscription)
      .where(eq(pushSubscription.personId, personId));
    // Sin cuenta no se registra: el tope falla cerrado.
    if (!devices || devices.n >= MAX_DEVICES_PER_PERSON) {
      throw new DomainError(t("T-3209"), "endpoint");
    }
    const [row] = await ctx.tx
      .insert(pushSubscription)
      .values({
        personId,
        endpoint: parsed.endpoint,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        userAgent,
        lastSeenAt: now,
      })
      .onConflictDoNothing({ target: pushSubscription.endpoint })
      .returning({ id: pushSubscription.id });
    if (!row) {
      // Otra persona lo registró entre la lectura y el guardado: el índice único decide.
      throw new SubscriptionTakenError();
    }
    await ctx.audit({
      action: "push-subscription.created",
      entityType: "push_subscription",
      entityId: row.id,
      after: { userAgent },
    });
    return { id: row.id, created: true };
  });
}

/** La persona quita uno de sus dispositivos (por endpoint o por id). */
export async function removeSubscriptionAs(
  actor: Actor,
  selector: { endpoint?: string; id?: string },
): Promise<boolean> {
  const personId = actor.personId;
  if (!personId) {
    throw new Error("Sin persona");
  }
  return runCommand(actor, async (ctx) => {
    const condition = selector.id
      ? and(eq(pushSubscription.id, selector.id), eq(pushSubscription.personId, personId))
      : selector.endpoint
        ? and(
            eq(pushSubscription.endpoint, selector.endpoint),
            eq(pushSubscription.personId, personId),
          )
        : null;
    if (!condition) {
      return false;
    }
    const rows = await ctx.tx
      .delete(pushSubscription)
      .where(condition)
      .returning({ id: pushSubscription.id });
    for (const row of rows) {
      await ctx.audit({
        action: "push-subscription.removed",
        entityType: "push_subscription",
        entityId: row.id,
      });
    }
    return rows.length > 0;
  });
}

/**
 * Cerrar sesión retira el dispositivo de ese navegador (ADR-118 regla 17). Corre dentro del comando que
 * cierra la sesión, con la persona de la sesión cerrada: el endpoint de otra persona no se toca.
 */
export async function releaseSubscriptionOnSignOut(
  ctx: CommandContext,
  personId: string,
  endpoint: string,
): Promise<boolean> {
  const rows = await ctx.tx
    .delete(pushSubscription)
    .where(and(eq(pushSubscription.endpoint, endpoint), eq(pushSubscription.personId, personId)))
    .returning({ id: pushSubscription.id });
  for (const row of rows) {
    await ctx.audit({
      action: "push-subscription.removed",
      entityType: "push_subscription",
      entityId: row.id,
      after: { reason: "sign-out" },
    });
  }
  return rows.length > 0;
}

export async function listSubscriptionsFor(personId: string): Promise<SubscriptionView[]> {
  return getDb()
    .select({
      id: pushSubscription.id,
      endpoint: pushSubscription.endpoint,
      userAgent: pushSubscription.userAgent,
      createdAt: pushSubscription.createdAt,
      lastSeenAt: pushSubscription.lastSeenAt,
    })
    .from(pushSubscription)
    .where(eq(pushSubscription.personId, personId))
    .orderBy(desc(pushSubscription.lastSeenAt), asc(pushSubscription.createdAt));
}

export async function countSubscriptionsFor(personId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(pushSubscription)
    .where(eq(pushSubscription.personId, personId));
  return row?.n ?? 0;
}

/** Cantidad de dispositivos y último uso, para la Persona 360. */
export async function subscriptionSummaryFor(
  personId: string,
): Promise<{ devices: number; lastSeenAt: Date | null }> {
  const [row] = await getDb()
    .select({ n: count(), last: max(pushSubscription.lastSeenAt) })
    .from(pushSubscription)
    .where(eq(pushSubscription.personId, personId));
  return { devices: row?.n ?? 0, lastSeenAt: row?.last ?? null };
}

/** El vencimiento se cumple aunque aún no haya corrido la limpieza de sesiones. */
export function activeDeviceSession(exec: Executor, now: Date) {
  return or(
    isNull(pushSubscription.nativeSessionId),
    exists(
      exec
        .select({ id: nativePushValidity.subscriptionId })
        .from(nativePushValidity)
        .where(
          and(
            eq(nativePushValidity.subscriptionId, pushSubscription.id),
            gt(nativePushValidity.expiresAt, now),
          ),
        ),
    ),
  );
}
/** Suscripciones de varias personas, para el bus. */
export async function listSubscriptionsForPeople(
  personIds: string[],
  now: Date,
): Promise<Map<string, SubscriptionRef[]>> {
  const result = new Map<string, SubscriptionRef[]>();
  if (personIds.length === 0) {
    return result;
  }
  const rows = await getDb()
    .select({
      id: pushSubscription.id,
      personId: pushSubscription.personId,
      endpoint: pushSubscription.endpoint,
      nativePlatform: pushSubscription.nativePlatform,
    })
    .from(pushSubscription)
    .where(and(inArray(pushSubscription.personId, personIds), activeDeviceSession(getDb(), now)));
  for (const row of rows) {
    const list = result.get(row.personId) ?? [];
    list.push(row);
    result.set(row.personId, list);
  }
  return result;
}

/** Al salir de la OE o anonimizarse (ADR-030). */
export async function deleteSubscriptionsFor(exec: Executor, personId: string): Promise<number> {
  const rows = await exec
    .delete(pushSubscription)
    .where(eq(pushSubscription.personId, personId))
    .returning({ id: pushSubscription.id });
  return rows.length;
}
