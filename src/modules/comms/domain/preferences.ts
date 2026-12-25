import { randomBytes } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type Executor, runCommand } from "@/db/tx";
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

type PreferencesInput = z.infer<typeof preferencesInputSchema>;

export interface PreferencesView extends PreferenceFlags {
  personId: string;
  unsubscribeToken: string | null;
  updatedAt: Date | null;
}

function newToken(): string {
  return randomBytes(24).toString("base64url");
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
  const result = new Map<string, PreferenceFlags>();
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
  for (const personId of personIds) {
    if (!result.has(personId)) {
      result.set(personId, { ...DEFAULT_PREFERENCES });
    }
  }
  return result;
}

/** Tokens de baja de varias personas de una vez; crea con los valores por defecto las filas que faltan. */
export async function ensurePreferencesFor(
  personIds: string[],
  exec: Executor = getDb(),
): Promise<Map<string, string>> {
  const ids = [...new Set(personIds)];
  if (ids.length === 0) {
    return new Map();
  }
  const readTokens = async (wanted: string[]) => {
    const rows = await exec
      .select({
        personId: notificationPreference.personId,
        token: notificationPreference.unsubscribeToken,
      })
      .from(notificationPreference)
      .where(inArray(notificationPreference.personId, wanted));
    return rows.map((row) => [row.personId, row.token] as const);
  };
  const tokens = new Map(await readTokens(ids));
  const missing = ids.filter((id) => !tokens.has(id));
  if (missing.length === 0) {
    return tokens;
  }
  await exec
    .insert(notificationPreference)
    .values(missing.map((personId) => ({ personId, unsubscribeToken: newToken() })))
    .onConflictDoNothing({ target: notificationPreference.personId });
  return new Map([...tokens, ...(await readTokens(missing))]);
}

/** La persona cambia sus propias preferencias (Ajustes). */
export async function updatePreferencesAs(actor: Actor, input: PreferencesInput): Promise<void> {
  const personId = actor.personId;
  if (!personId) {
    throw new Error("Sin persona");
  }
  const parsed = preferencesInputSchema.parse(input);
  await runCommand(actor, async (ctx) => {
    await ensurePreferencesFor([personId], ctx.tx);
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

async function findTokenOwner(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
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
