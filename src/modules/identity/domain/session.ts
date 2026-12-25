import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, lte, ne } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Executor, runCommand } from "@/db/tx";
import { getEnv } from "@/env";
import { releaseSubscriptionOnSignOut } from "@/modules/comms";
import { canParticipate, getMemberSummary } from "@/modules/people";
import { permission, session } from "../schema";
import type { Actor, ActorPermission } from "./actor";
import {
  generateSessionToken,
  hashToken,
  SESSION_REMEMBERED_MS,
  SESSION_SHORT_MS,
  SESSION_TOUCH_INTERVAL_MS,
} from "./pure";

export interface SessionRecord {
  id: string;
  personId: string;
  remembered: boolean;
  expiresAt: Date;
  otpVerifiedAt: Date;
  lastSeenAt: Date;
  createdAt: Date;
  userAgent: string | null;
  ip: string | null;
}

export interface CreateSessionInput {
  personId: string;
  remember: boolean;
  userAgent: string | null;
  ip: string | null;
  now?: Date;
}

/** Token opaco de 32 bytes; en la base solo queda su hash (ADR-010). */
export async function createSession(
  exec: Executor,
  input: CreateSessionInput,
): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const now = input.now ?? new Date();
  const token = generateSessionToken();
  const expiresAt = new Date(
    now.getTime() + (input.remember ? SESSION_REMEMBERED_MS : SESSION_SHORT_MS),
  );
  const [row] = await exec
    .insert(session)
    .values({
      personId: input.personId,
      tokenHash: hashToken(token),
      expiresAt,
      remembered: input.remember,
      otpVerifiedAt: now,
      userAgent: input.userAgent,
      ip: input.ip,
      lastSeenAt: now,
    })
    .returning({ id: session.id });
  if (!row) {
    throw new Error("No se pudo crear la sesión");
  }
  return { token, sessionId: row.id, expiresAt };
}

export async function findSessionByToken(
  token: string,
  now = new Date(),
): Promise<SessionRecord | null> {
  const [row] = await getDb()
    .select()
    .from(session)
    .where(and(eq(session.tokenHash, hashToken(token)), gt(session.expiresAt, now)))
    .limit(1);
  return row ?? null;
}

/** Renueva la sesión al usarse, como mucho una vez cada diez minutos. */
export async function touchSession(record: SessionRecord, now = new Date()): Promise<void> {
  if (now.getTime() - record.lastSeenAt.getTime() < SESSION_TOUCH_INTERVAL_MS) {
    return;
  }
  await getDb()
    .update(session)
    .set({
      lastSeenAt: now,
      ...(record.remembered ? { expiresAt: new Date(now.getTime() + SESSION_REMEMBERED_MS) } : {}),
    })
    .where(eq(session.id, record.id));
}

export async function markStepUp(sessionId: string, at = new Date()): Promise<void> {
  await getDb().update(session).set({ otpVerifiedAt: at }).where(eq(session.id, sessionId));
}

/**
 * Cierra la sesión de este navegador y, en la misma transacción, retira el dispositivo push que el
 * navegador dijo tener (ADR-118 regla 17). La persona sale de la sesión que se cierra, no del pedido:
 * un token que no abre ninguna sesión no retira nada, y el endpoint de otra persona tampoco.
 */
export async function signOut(
  token: string,
  device: { pushEndpoint: string | null; ip: string | null },
): Promise<void> {
  const tokenHash = hashToken(token);
  const [open] = await getDb()
    .select({ personId: session.personId })
    .from(session)
    .where(eq(session.tokenHash, tokenHash))
    .limit(1);
  if (!open) {
    return;
  }
  await runCommand({ personId: open.personId, ip: device.ip }, async (ctx) => {
    const [closed] = await ctx.tx
      .delete(session)
      .where(eq(session.tokenHash, tokenHash))
      .returning({ personId: session.personId });
    if (closed && device.pushEndpoint) {
      await releaseSubscriptionOnSignOut(ctx, closed.personId, device.pushEndpoint);
    }
  });
}

/**
 * Destruye todas las sesiones de una persona (cambio de estado o de correo), salvo la indicada. Con
 * `upTo`, solo las abiertas hasta ese instante: la baja de un egresado no le cierra la sesión que abrió
 * después con el enlace de la junta (ADR-184 regla 3).
 */
export async function destroySessionsFor(
  exec: Executor,
  personId: string,
  keepSessionId?: string,
  upTo?: Date,
): Promise<number> {
  const condition = and(
    eq(session.personId, personId),
    keepSessionId === undefined ? undefined : ne(session.id, keepSessionId),
    upTo === undefined ? undefined : lte(session.createdAt, upTo),
  );
  const deleted = await exec.delete(session).where(condition).returning({ id: session.id });
  return deleted.length;
}

export async function listSessionsFor(
  personId: string,
  now = new Date(),
): Promise<SessionRecord[]> {
  return getDb()
    .select()
    .from(session)
    .where(and(eq(session.personId, personId), gt(session.expiresAt, now)))
    .orderBy(desc(session.lastSeenAt));
}

export function closeOtherSessions(actor: Actor): Promise<number> {
  return destroySessionsFor(getDb(), actor.personId, actor.sessionId);
}

export async function listPermissionsFor(
  personId: string,
  exec: Executor = getDb(),
): Promise<ActorPermission[]> {
  return exec
    .select({ code: permission.code, committeeId: permission.committeeId })
    .from(permission)
    .where(eq(permission.personId, personId));
}

/** Sesión vigente + persona con membresía que puede entrar + permisos; null si algo falla. */
export async function resolveActor(token: string, now = new Date()): Promise<Actor | null> {
  const record = await findSessionByToken(token, now);
  if (!record) {
    return null;
  }
  const member = await currentSessionMember(record);
  if (!member?.access) return null;
  // Las concesiones se conservan; solo producen capacidades operativas mientras participa.
  const permissions = canParticipate(member.membershipStatus)
    ? await listPermissionsFor(record.personId)
    : [];
  return {
    personId: member.personId,
    sessionId: record.id,
    email: member.email,
    name: member.preferredName ?? member.firstName,
    firstName: member.firstName,
    membershipStatus: member.membershipStatus,
    access: member.access,
    permissions,
    otpVerifiedAt: record.otpVerifiedAt,
    sessionLastSeenAt: record.lastSeenAt,
    sessionRemembered: record.remembered,
    isAdmin: permissions.some((item) => item.code === "ADMIN"),
  };
}

async function currentSessionMember(record: Pick<SessionRecord, "personId" | "createdAt">) {
  const member = await getMemberSummary(record.personId);
  if (!member?.access) {
    return null;
  }
  // Cambiar estado o correo estampa la marca en la misma transacción; las sesiones anteriores no valen (ADR-034).
  if (
    member.sessionsRevokedAt &&
    record.createdAt.getTime() <= member.sessionsRevokedAt.getTime()
  ) {
    return null;
  }
  return member;
}

/** Una credencial con alcance de calendario deportivo. El id no es la cookie de sesión. */
export function sportWidgetToken(sessionId: string): string {
  const mac = createHmac("sha256", getEnv().SESSION_SECRET)
    .update(`mi-oe:sport-widget:fixtures:v1:${sessionId}`)
    .digest("base64url");
  return `${sessionId}.${mac}`;
}

export async function resolveSportWidgetMember(
  token: string,
  now = new Date(),
): Promise<string | null> {
  const parts = /^([a-z0-9]{24})\.([A-Za-z0-9_-]{43})$/.exec(token);
  const sessionId = parts?.[1];
  if (!sessionId || token.length !== 68) return null;
  if (!timingSafeEqual(Buffer.from(token), Buffer.from(sportWidgetToken(sessionId)))) return null;
  const [record] = await getDb()
    .select({ personId: session.personId, createdAt: session.createdAt })
    .from(session)
    .where(and(eq(session.id, sessionId), gt(session.expiresAt, now)));
  const member = record && (await currentSessionMember(record));
  return member?.access === "MEMBER" ? member.personId : null;
}
