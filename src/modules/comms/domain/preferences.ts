import { randomBytes } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type Executor, requirePersonId, runCommand } from "@/db/tx";
import { notificationPreference } from "../schema";
import { DEFAULT_PREFERENCES, type PreferenceFlags } from "./pure";

// Preferencias de notificación (ADR-038, ADR-131): la fila se crea perezosa con un token de baja
// propio; el aviso gamer permanece apagado hasta que la propia persona lo active desde Ajustes.

const preferencesInputSchema = z.object({
  emailCampaigns: z.boolean(),
  pushAnnouncements: z.boolean(),
  pushPoints: z.boolean(),
  pushReminders: z.boolean(),
  pushWordle: z.boolean(),
  pushGamerStreak: z.boolean(),
});

export interface PreferencesView extends PreferenceFlags {
  personId: string;
  unsubscribeToken: string | null;
  updatedAt: Date | null;
}

function toFlags(row: typeof notificationPreference.$inferSelect): PreferenceFlags {
  return {
    emailCampaigns: row.emailCampaigns,
    pushAnnouncements: row.pushAnnouncements,
    pushPoints: row.pushPoints,
    pushReminders: row.pushReminders,
    pushWordle: row.pushWordle,
    pushGamerStreak: row.pushGamerStreak,
  };
}

/** Preferencias de una persona; sin fila devuelve los valores por defecto sin crear nada. */
export async function getPreferences(personId: string): Promise<PreferencesView> {
  const [row] = await getDb()
    .select()
    .from(notificationPreference)
    .where(eq(notificationPreference.personId, personId))
    .limit(1);
  if (!row) {
    return { personId, ...DEFAULT_PREFERENCES, unsubscribeToken: null, updatedAt: null };
  }
  return {
    personId,
    ...toFlags(row),
    unsubscribeToken: row.unsubscribeToken,
    updatedAt: row.updatedAt,
  };
}

/** Preferencias de varias personas de una vez (el bus y las campañas); los que faltan van por defecto. */
export async function listPreferencesFor(
  personIds: string[],
): Promise<Map<string, PreferenceFlags>> {
  const result = new Map<string, PreferenceFlags>(
    personIds.map((personId) => [personId, { ...DEFAULT_PREFERENCES }]),
  );
  if (personIds.length === 0) {
    return result;
  }
  const rows = await getDb()
    .select()
    .from(notificationPreference)
    .where(inArray(notificationPreference.personId, personIds));
  for (const row of rows) {
    result.set(row.personId, toFlags(row));
  }
  return result;
}

/** El token de baja de la persona; si le falta la fila, la crea con los valores por defecto. */
export async function ensureUnsubscribeToken(
  personId: string,
  exec: Executor = getDb(),
): Promise<string | undefined> {
  const readToken = async () => {
    const [row] = await exec
      .select({ token: notificationPreference.unsubscribeToken })
      .from(notificationPreference)
      .where(eq(notificationPreference.personId, personId));
    return row?.token;
  };
  const existing = await readToken();
  if (existing !== undefined) {
    return existing;
  }
  await exec
    .insert(notificationPreference)
    .values({ personId, unsubscribeToken: randomBytes(24).toString("base64url") })
    .onConflictDoNothing({ target: notificationPreference.personId });
  return readToken();
}

/** La persona cambia sus propias preferencias (Ajustes). */
export async function updatePreferencesAs(actor: Actor, input: PreferenceFlags): Promise<void> {
  const personId = requirePersonId(actor);
  const parsed = preferencesInputSchema.parse(input);
  await runCommand(actor, async (ctx) => {
    await ensureUnsubscribeToken(personId, ctx.tx);
    const [before] = await ctx.tx
      .select()
      .from(notificationPreference)
      .where(eq(notificationPreference.personId, personId));
    await ctx.tx
      .update(notificationPreference)
      .set(parsed)
      .where(eq(notificationPreference.personId, personId));
    await ctx.audit({
      action: "notification-preference.updated",
      entityType: "notification_preference",
      entityId: personId,
      before: before ? toFlags(before) : null,
      after: parsed,
    });
  });
}

/** La forma del token de baja que va en el pie de cada correo de campaña. */
export const unsubscribeTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

async function findTokenOwner(token: string): Promise<string | null> {
  if (!unsubscribeTokenSchema.safeParse(token).success) {
    return null;
  }
  const [row] = await getDb()
    .select({ personId: notificationPreference.personId })
    .from(notificationPreference)
    .where(eq(notificationPreference.unsubscribeToken, token))
    .limit(1);
  return row?.personId ?? null;
}

/** Para que la página pública distinga un enlace roto antes de confirmar. */
export async function unsubscribeTokenExists(token: string): Promise<boolean> {
  return (await findTokenOwner(token)) !== null;
}

/**
 * Baja de campañas por el token del pie del correo; falso si no existe. `ip` dice desde dónde llegó la
 * baja, no quién la pulsó, que en el clic único puede ser el proveedor del correo (ADR-123).
 */
export async function unsubscribeByToken(token: string, ip: string | null): Promise<boolean> {
  const personId = await findTokenOwner(token);
  if (personId === null) {
    return false;
  }
  // Sin sesión: actúa el dueño del token.
  await runCommand({ personId, ip }, async (ctx) => {
    await ctx.tx
      .update(notificationPreference)
      .set({ emailCampaigns: false })
      .where(eq(notificationPreference.personId, personId));
    await ctx.audit({
      action: "notification-preference.unsubscribed",
      entityType: "notification_preference",
      entityId: personId,
      after: { emailCampaigns: false, source: "TOKEN" },
    });
  });
  return true;
}

/** Al salir de la OE o anonimizarse (ADR-030): las preferencias no son historia. */
export async function deletePreferencesFor(exec: Executor, personId: string): Promise<number> {
  const rows = await exec
    .delete(notificationPreference)
    .where(eq(notificationPreference.personId, personId))
    .returning({ id: notificationPreference.id });
  return rows.length;
}
