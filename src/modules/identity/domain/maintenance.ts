import { and, isNotNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { DAY_MS } from "@/shared/lib/dates-pure";
import { accessGrant, loginAttempt, otpChallenge, session } from "../schema";
import { pruneCalendarTokens } from "./calendar-token";
import { OTP_FAILED_WINDOW_MS } from "./pure";

// Depuración diaria (ADR-012): sesiones vencidas, retos de OTP viejos, intentos de ingreso y
// enlaces que ya no pueden servir, y los tokens del calendario de quien salió. Lo que se conserva
// de un enlace vive en la auditoría, no en esta tabla.

interface PruneIdentityResult {
  sessions: number;
  challenges: number;
  attempts: number;
  grants: number;
  calendarTokens: number;
}

export async function pruneIdentity(now = new Date()): Promise<PruneIdentityResult> {
  const db = getDb();
  const sessions = await db
    .delete(session)
    .where(lt(session.expiresAt, now))
    .returning({ id: session.id });
  const dayAgo = new Date(now.getTime() - DAY_MS);
  // Los retos se conservan toda la ventana del tope acumulado (ADR-113): sus intentos son la cuenta
  // de códigos equivocados del correo, y borrarlos antes levantaría el tope.
  const windowAgo = new Date(now.getTime() - OTP_FAILED_WINDOW_MS);
  const challenges = await db
    .delete(otpChallenge)
    .where(or(lt(otpChallenge.expiresAt, windowAgo), lt(otpChallenge.createdAt, windowAgo)))
    .returning({ id: otpChallenge.id });
  // La ventana de los límites es de 15 minutos: un día es margen de sobra para diagnosticar.
  const attempts = await db
    .delete(loginAttempt)
    .where(lt(loginAttempt.createdAt, dayAgo))
    .returning({ id: loginAttempt.id });
  const grants = await db
    .delete(accessGrant)
    .where(
      or(
        lt(accessGrant.expiresAt, dayAgo),
        and(isNotNull(accessGrant.consumedAt), lt(accessGrant.consumedAt, dayAgo)),
      ),
    )
    .returning({ id: accessGrant.id });
  const calendarTokens = await pruneCalendarTokens();
  return {
    sessions: sessions.length,
    challenges: challenges.length,
    attempts: attempts.length,
    grants: grants.length,
    calendarTokens,
  };
}
