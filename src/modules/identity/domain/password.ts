import { and, count, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor, Tx } from "@/db/tx";
import { getEnv } from "@/env";
import { findEligibleMemberByEmail } from "@/modules/people";
import { logger } from "@/shared/log";
import { credential, loginAttempt } from "../schema";
import {
  burnPasswordTime,
  checkPassword,
  emailLogDigest,
  hashPassword,
  LOGIN_MAX_PER_EMAIL,
  LOGIN_MAX_PER_IP,
  normalizeEmail,
  OTP_WINDOW_MS,
  type PasswordProblem,
  PERSON_PASSWORD_MAX_FAILED,
  PERSON_PASSWORD_WINDOW_MS,
  personAttemptKey,
  verifyPassword,
} from "./pure";
import { createSession, destroySessionsFor, markStepUp } from "./session";

// Ingreso con la contraseña propia (ADR-051). La respuesta es siempre la misma: correo que no
// existe, persona sin contraseña y contraseña equivocada no se distinguen, ni por texto ni por
// tiempo. Los límites se cuentan en Postgres, igual que los del OTP.

/**
 * Fallos de la ventana en `login_attempt`, por la columna del correo (un correo, o la clave de una
 * persona con sesión) o por la IP. Recibe con qué consulta, sin valor por omisión: el ingreso cuenta
 * suelto y el contador de la persona cuenta dentro de su transacción, bajo su candado. Sin cuenta no
 * hay número que comparar, y falla cerrado para los dos.
 */
async function countFailures(
  executor: Executor,
  column: "email" | "ip",
  value: string,
  since: Date,
): Promise<number> {
  const target = column === "email" ? loginAttempt.email : loginAttempt.ip;
  const [row] = await executor
    .select({ n: count() })
    .from(loginAttempt)
    .where(
      and(eq(target, value), eq(loginAttempt.succeeded, false), gt(loginAttempt.createdAt, since)),
    );
  if (!row) {
    throw new Error("login_attempt: la cuenta de fallos no devolvió ninguna fila");
  }
  return row.n;
}

async function recordAttempt(email: string, ip: string | null, succeeded: boolean): Promise<void> {
  await getDb().insert(loginAttempt).values({ email, ip, succeeded });
}

/** Hash guardado de una persona, o null si todavía no eligió contraseña. */
export async function findPasswordHash(personId: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ passwordHash: credential.passwordHash })
    .from(credential)
    .where(eq(credential.personId, personId));
  return row?.passwordHash ?? null;
}

/** Si la persona ya eligió contraseña. Devuelve un booleano, no el hash: nada de secretos en la UI. */
export async function hasPassword(personId: string): Promise<boolean> {
  return (await findPasswordHash(personId)) !== null;
}

/** Quiénes de esta lista ya eligieron contraseña, para la jornada de activación. */
export async function listPeopleWithPassword(personIds: string[]): Promise<Set<string>> {
  if (personIds.length === 0) {
    return new Set();
  }
  const rows = await getDb()
    .select({ personId: credential.personId })
    .from(credential)
    .where(inArray(credential.personId, personIds));
  return new Set(rows.map((row) => row.personId));
}

/** Sin credencial se gasta el mismo tiempo que con una: si no, el reloj enumeraría el roster. */
async function matchesStored(stored: string | null, given: string): Promise<boolean> {
  if (stored) return verifyPassword(stored, given);
  await burnPasswordTime();
  return false;
}

/** Crea o cambia la contraseña guardada de una persona. */
export async function savePasswordHash(
  tx: Tx,
  personId: string,
  passwordHash: string,
  now: Date,
): Promise<void> {
  await tx
    .insert(credential)
    .values({ personId, passwordHash })
    .onConflictDoUpdate({ target: credential.personId, set: { passwordHash, updatedAt: now } });
}

export type SignInResult =
  | { ok: true; token: string; sessionId: string; expiresAt: Date; personId: string }
  | { ok: false; reason: "INVALID" | "LOCKED" };

export interface SignInInput {
  email: string;
  password: string;
  ip: string | null;
  userAgent: string | null;
  remember: boolean;
  now?: Date;
}

export async function signInWithPassword(input: SignInInput): Promise<SignInResult> {
  const now = input.now ?? new Date();
  const email = normalizeEmail(input.email);
  // A los registros va el resumen del correo, nunca el correo que alguien tecleó (ADR-114).
  const emailDigest = emailLogDigest(getEnv().SESSION_SECRET, email);
  const since = new Date(now.getTime() - OTP_WINDOW_MS);

  // Un intento bloqueado no se registra: si lo hiciera, insistir mantendría el bloqueo abierto
  // para siempre y cualquiera podría dejar afuera a una persona a voluntad.
  if ((await countFailures(getDb(), "email", email, since)) >= LOGIN_MAX_PER_EMAIL) {
    logger.warn({ emailDigest }, "ingreso: límite por correo");
    return { ok: false, reason: "LOCKED" };
  }
  if (input.ip && (await countFailures(getDb(), "ip", input.ip, since)) >= LOGIN_MAX_PER_IP) {
    logger.warn({ ip: input.ip }, "ingreso: límite por IP");
    return { ok: false, reason: "LOCKED" };
  }

  const member = await findEligibleMemberByEmail(email);
  const stored = member ? await findPasswordHash(member.personId) : null;
  const matches = await matchesStored(stored, input.password);

  if (!member || !stored || !matches) {
    await recordAttempt(email, input.ip, false);
    logger.info(
      { emailDigest, hadCredential: Boolean(stored) },
      "ingreso: credenciales incorrectas",
    );
    return { ok: false, reason: "INVALID" };
  }

  const created = await getDb().transaction((tx) =>
    createSession(tx, {
      personId: member.personId,
      remember: input.remember,
      userAgent: input.userAgent,
      ip: input.ip,
      now,
    }),
  );
  await recordAttempt(email, input.ip, true);
  logger.info({ personId: member.personId }, "sesión abierta con contraseña");
  return { ok: true, ...created, personId: member.personId };
}

/**
 * Borra la contraseña de una persona: la llaman el retiro y la anonimización (ADR-014, ADR-030).
 * Con `upTo`, solo la fijada hasta ese instante (la baja de un egresado; ADR-184).
 */
export async function deleteCredentialFor(
  exec: Executor,
  personId: string,
  upTo?: Date,
): Promise<number> {
  const rows = await exec
    .delete(credential)
    .where(
      and(
        eq(credential.personId, personId),
        upTo === undefined ? undefined : lte(credential.updatedAt, upTo),
      ),
    )
    .returning({ id: credential.id });
  return rows.length;
}

// Quien ya tiene sesión cuenta sus contraseñas equivocadas aparte. El paso de seguridad y el cambio
// de contraseña gastan un mismo contador, que es de la persona: el ingreso sin sesión no lo lee ni
// lo escribe, y ellos no miran los contadores del ingreso, ni el del correo ni el de la IP, que
// cualquiera mueve desde afuera.

/** Quién prueba su contraseña, desde dónde y a qué hora: lo que identifica un intento en el contador. */
interface OwnAttempt {
  personId: string;
  ip: string | null;
  now: Date;
}

/**
 * Anota el intento de una persona con sesión antes de comparar la contraseña y devuelve su fila, o
 * null si ya gastó los de la ventana. Contar y anotar van juntos bajo un candado por persona: los
 * intentos que llegan a la vez hacen fila y ninguno cae entre la cuenta y la escritura. El intento
 * nace como fallo y `settlePersonAttempt` lo corrige si la contraseña era la buena, así que uno que
 * queda a medias cuenta en contra. Uno bloqueado no se anota: insistir no alarga el bloqueo.
 */
async function openPersonAttempt({ personId, ip, now }: OwnAttempt): Promise<string | null> {
  const key = personAttemptKey(personId);
  const since = new Date(now.getTime() - PERSON_PASSWORD_WINDOW_MS);
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`password:${key}`}, 0))`);
    const failures = await countFailures(tx, "email", key, since);
    // Negado a propósito: con una cuenta que no es un número no hay intento.
    if (!(failures < PERSON_PASSWORD_MAX_FAILED)) {
      logger.warn({ personId }, "contraseña con sesión: límite por persona");
      return null;
    }
    const [attempt] = await tx
      .insert(loginAttempt)
      .values({ email: key, ip, succeeded: false, createdAt: now })
      .returning({ id: loginAttempt.id });
    return attempt?.id ?? null;
  });
}

async function settlePersonAttempt(attemptId: string): Promise<void> {
  await getDb().update(loginAttempt).set({ succeeded: true }).where(eq(loginAttempt.id, attemptId));
}

/**
 * Compara la contraseña de quien tiene sesión gastando el contador de la persona. Sin credencial
 * gasta el mismo tiempo y cuenta como fallo.
 */
async function checkOwnPassword(
  attempt: OwnAttempt,
  secret: { stored: string | null; given: string },
): Promise<"OK" | "INVALID" | "LOCKED"> {
  const attemptId = await openPersonAttempt(attempt);
  if (attemptId === null) {
    return "LOCKED";
  }
  if (!(await matchesStored(secret.stored, secret.given))) {
    return "INVALID";
  }
  await settlePersonAttempt(attemptId);
  return "OK";
}

export type StepUpResult = { ok: true } | { ok: false; reason: "INVALID" | "LOCKED" };

export interface StepUpPasswordInput {
  personId: string;
  password: string;
  sessionId: string;
  ip: string | null;
  now?: Date;
}

/**
 * Step-up con la contraseña propia. Estampa la misma marca de sesión que estampaba el código, así
 * que la ventana de 15 minutos y los guards no cambian. Los fallos se cuentan por persona.
 */
export async function verifyStepUpPassword(input: StepUpPasswordInput): Promise<StepUpResult> {
  const now = input.now ?? new Date();
  const stored = await findPasswordHash(input.personId);
  const check = await checkOwnPassword(
    { personId: input.personId, ip: input.ip, now },
    { stored, given: input.password },
  );
  if (check !== "OK") {
    return { ok: false, reason: check };
  }
  await markStepUp(input.sessionId, now);
  return { ok: true };
}

export type SetPasswordResult =
  | { ok: true; closed: number }
  | { ok: false; reason: "CURRENT" }
  | { ok: false; reason: "LOCKED" }
  | { ok: false; reason: "PASSWORD"; problem: PasswordProblem };

export interface SetOwnPasswordInput {
  personId: string;
  email: string;
  names: readonly string[];
  /** Solo cuando ya hay una contraseña: quien no tiene ninguna llega con step-up. */
  current: string;
  password: string;
  keepSessionId: string;
  /** Queda en la fila del intento cuando se compara la contraseña actual. */
  ip: string | null;
  now?: Date;
}

/**
 * Crear o cambiar la contraseña propia desde Ajustes. Cierra las demás sesiones: cambiarla es lo
 * que hace alguien que sospecha que su acceso quedó en otro lado. La contraseña actual se prueba
 * contra el contador de la persona: quien tenga la sesión no la adivina acá sin tope.
 */
export async function setOwnPassword(input: SetOwnPasswordInput): Promise<SetPasswordResult> {
  const now = input.now ?? new Date();
  const stored = await findPasswordHash(input.personId);
  if (stored) {
    const check = await checkOwnPassword(
      { personId: input.personId, ip: input.ip, now },
      { stored, given: input.current },
    );
    if (check !== "OK") {
      return { ok: false, reason: check === "LOCKED" ? "LOCKED" : "CURRENT" };
    }
  }
  const problem = checkPassword(input.password, { email: input.email, names: input.names });
  if (problem) {
    return { ok: false, reason: "PASSWORD", problem };
  }
  const passwordHash = await hashPassword(input.password);
  return getDb().transaction(async (tx) => {
    await savePasswordHash(tx, input.personId, passwordHash, now);
    const closed = await destroySessionsFor(tx, input.personId, input.keepSessionId);
    logger.info({ personId: input.personId, closed }, "contraseña propia guardada");
    return { ok: true, closed };
  });
}
