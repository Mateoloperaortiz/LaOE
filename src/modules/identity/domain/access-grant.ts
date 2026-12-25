import { and, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { advisoryLock } from "@/db/locks";
import { writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand, type Tx } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { accessGrantIssued } from "@/domain-events/identity";
import {
  canParticipate,
  getMemberSummary,
  lockMembershipCycles,
  signInAccess,
  type WalletMemberState,
} from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { logger } from "@/shared/log";
import { accessGrant, accessGrantKind, permission } from "../schema";
import { savePasswordHash } from "./password";
import {
  ACCESS_GRANT_TTL_MS,
  checkPassword,
  generateAccessToken,
  hashPassword,
  hashToken,
  type PasswordProblem,
} from "./pure";
import { createSession, destroySessionsFor } from "./session";

// Enlace de un solo uso que emite la junta fuera del correo (ADR-051). El token en claro existe
// únicamente en la URL y en la pantalla de quien lo emite: en base va solo su SHA-256, y nunca
// pasa por `message`, por los logs ni por un exporte.

export const ACCESS_GRANT_KINDS = accessGrantKind.enumValues;
export type AccessGrantKind = (typeof ACCESS_GRANT_KINDS)[number];

interface IssueAccessGrantInput {
  personId: string;
  kind: AccessGrantKind;
}

interface IssuedAccessGrant {
  token: string;
  expiresAt: Date;
}

const alive = (now: Date) => [isNull(accessGrant.consumedAt), gt(accessGrant.expiresAt, now)];

/**
 * Emite el enlace y consume los que la persona tuviera vivos: hay uno solo a la vez.
 * Todo lo que decide se lee con su candado tomado, en este orden (ADR-122 regla 5):
 * `access-grant:<destinatario>`; los `wallet-member` del destinatario y, si la regla de privilegio
 * aplica, de quien emite, de menor a mayor `id`; y recién ahí el estado de los dos y los permisos.
 */
export async function issueAccessGrant(
  ctx: CommandContext,
  input: IssueAccessGrantInput,
  now = new Date(),
): Promise<IssuedAccessGrant> {
  if (ctx.actor.personId === input.personId) {
    throw new DomainError(t("T-2126"));
  }
  // La concesión de un permiso toma el mismo candado: la comparación de abajo no lee los permisos
  // de antes de una concesión que ya está escribiendo (ADR-119).
  await lockAccessGrantsOf(ctx.tx, input.personId);
  // Sin emisor es el arranque del sistema: el camino de vuelta de un ADMIN. Y con ese candado nadie
  // le concede nada al destinatario: si no tiene permisos, la regla de privilegio no aplica y a
  // quien emite no se lo espera, como antes.
  const issuerId = ctx.actor.personId;
  const privilegeRuleApplies = issuerId !== null && (await hasPermissions(ctx.tx, input.personId));
  // De menor a mayor `id` (`lockMembershipCycles`): dos emisiones cruzadas, cada uno para el otro, y la
  // importación del roster los piden en el mismo orden y no se interbloquean.
  const states = await lockMembershipCycles(
    ctx.tx,
    privilegeRuleApplies ? [input.personId, issuerId] : [input.personId],
  );
  // El destinatario se lee con el candado de su ciclo de membresía: una baja que va en vuelo termina
  // primero y esto responde T-2127; una que llega después espera, y lo que depura borra este enlace.
  const recipient = states.get(input.personId);
  // Un egresado también recibe su enlace (ADR-184): es como vuelve a entrar después de la baja.
  if (!recipient || !signInAccess(recipient)) {
    throw new DomainError(t("T-2127"));
  }
  if (privilegeRuleApplies) {
    await assertNoPrivilegeGain(ctx, issuerId, states.get(issuerId) ?? null, input.personId);
  }
  await ctx.tx
    .update(accessGrant)
    .set({ consumedAt: now })
    .where(and(eq(accessGrant.personId, input.personId), ...alive(now)));
  const token = generateAccessToken();
  const expiresAt = new Date(now.getTime() + ACCESS_GRANT_TTL_MS);
  const row = await writtenRow(
    ctx.tx
      .insert(accessGrant)
      .values({
        personId: input.personId,
        kind: input.kind,
        tokenHash: hashToken(token),
        issuedById: issuerId,
        expiresAt,
      })
      .returning({ id: accessGrant.id }),
  );
  await ctx.audit({
    action: "access-grant.issued",
    entityType: "access_grant",
    entityId: row.id,
    after: { personId: input.personId, kind: input.kind, expiresAt: expiresAt.toISOString() },
  });
  await ctx.emit(
    eventOf(accessGrantIssued, {
      personId: input.personId,
      kind: input.kind,
      issuedById: issuerId,
    }),
  );
  return { token, expiresAt };
}

export function issueAccessGrantAs(
  actor: Actor,
  input: IssueAccessGrantInput,
): Promise<IssuedAccessGrant> {
  return runCommand(actor, (ctx) => issueAccessGrant(ctx, input));
}

/**
 * Quien emite ve el enlace y puede entrar como su destinatario: si este tiene algún permiso que
 * quien emite no, solo ADMIN emite (ADR-113). De quien emite cuentan los que hoy operan; del
 * destinatario, todos los guardados, porque vuelven a operar con él.
 * Los permisos se leen acá y no de la sesión, después del `wallet-member` de quien emite, que es el
 * que toma una revocación: la que va en vuelo termina primero. Ese candado va después de
 * `lockAccessGrantsOf`, y ningún camino toma los dos en el otro orden.
 */
async function assertNoPrivilegeGain(
  ctx: CommandContext,
  issuerId: string,
  issuer: WalletMemberState | null,
  recipientId: string,
): Promise<void> {
  const rows = await ctx.tx
    .select({
      personId: permission.personId,
      code: permission.code,
      committeeId: permission.committeeId,
    })
    .from(permission)
    .where(inArray(permission.personId, [issuerId, recipientId]));
  const wanted = rows.filter((row) => row.personId === recipientId);
  if (wanted.length === 0) {
    return;
  }
  const held = canParticipate(issuer?.status)
    ? rows.filter((row) => row.personId === issuerId)
    : [];
  if (held.some((row) => row.code === "ADMIN")) {
    return;
  }
  const covered = wanted.every((want) =>
    held.some((have) => have.code === want.code && have.committeeId === want.committeeId),
  );
  if (!covered) {
    throw new DomainError(t("T-3206"));
  }
}

async function hasPermissions(tx: Tx, personId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: permission.id })
    .from(permission)
    .where(eq(permission.personId, personId))
    .limit(1);
  return row !== undefined;
}

/**
 * Candado de los enlaces de una persona: emitirle uno y concederle un permiso van de a uno, así que
 * ningún enlace nace con los permisos de antes de una concesión simultánea.
 */
export async function lockAccessGrantsOf(tx: Tx, personId: string): Promise<void> {
  await advisoryLock(tx, `access-grant:${personId}`);
}

/**
 * Borra los enlaces de una persona: los llaman el retiro, la anonimización y la concesión de un
 * permiso. Con `upTo`, solo los emitidos hasta ese instante (la baja de un egresado; ADR-184).
 */
export async function deleteAccessGrantsFor(
  exec: Executor,
  personId: string,
  upTo?: Date,
): Promise<number> {
  const rows = await exec
    .delete(accessGrant)
    .where(
      and(
        eq(accessGrant.personId, personId),
        upTo === undefined ? undefined : lte(accessGrant.createdAt, upTo),
      ),
    )
    .returning({ id: accessGrant.id });
  return rows.length;
}

interface AccessGrantReading {
  personId: string;
  kind: AccessGrantKind;
  /** Para que quien recibe el enlace confirme que es suyo antes de escribir nada. */
  name: string;
  email: string;
}

/** Lee un enlace vivo sin consumirlo, para pintar la pantalla. */
export async function resolveAccessGrant(
  token: string,
  now = new Date(),
): Promise<AccessGrantReading | null> {
  const [row] = await getDb()
    .select({ personId: accessGrant.personId, kind: accessGrant.kind })
    .from(accessGrant)
    .where(and(eq(accessGrant.tokenHash, hashToken(token)), ...alive(now)));
  if (!row) {
    return null;
  }
  const member = await getMemberSummary(row.personId);
  if (!member?.access) {
    return null;
  }
  return {
    personId: row.personId,
    kind: row.kind,
    name: member.preferredName ?? member.firstName,
    email: member.email,
  };
}

type ConsumeAccessGrantResult =
  | { ok: true; token: string; sessionId: string; expiresAt: Date; personId: string }
  | { ok: false; reason: "INVALID" }
  | { ok: false; reason: "PASSWORD"; problem: PasswordProblem };

interface ConsumeAccessGrantInput {
  token: string;
  password: string;
  ip: string | null;
  userAgent: string | null;
  now?: Date;
}

/**
 * Fija la contraseña, consume el enlace, cierra las sesiones anteriores y abre la nueva, todo en
 * una transacción. Las sesiones se borran en vez de usar `person.sessionsRevokedAt`: esa marca
 * caería en el mismo instante que la sesión nueva, y `resolveActor` la rechazaría.
 */
export async function consumeAccessGrant(
  input: ConsumeAccessGrantInput,
): Promise<ConsumeAccessGrantResult> {
  const now = input.now ?? new Date();
  const reading = await resolveAccessGrant(input.token, now);
  if (!reading) {
    return { ok: false, reason: "INVALID" };
  }
  const problem = checkPassword(input.password, {
    email: reading.email,
    names: [reading.name],
  });
  if (problem) {
    return { ok: false, reason: "PASSWORD", problem };
  }
  const passwordHash = await hashPassword(input.password);
  const tokenHash = hashToken(input.token);

  return getDb().transaction(async (tx) => {
    // El enlace se consume dentro de la transacción y solo si seguía vivo: dos pestañas con el
    // mismo enlace no fijan dos contraseñas.
    const consumed = await tx
      .update(accessGrant)
      .set({ consumedAt: now, consumedIp: input.ip })
      .where(and(eq(accessGrant.tokenHash, tokenHash), ...alive(now)))
      .returning({ id: accessGrant.id });
    if (consumed.length === 0) {
      return { ok: false, reason: "INVALID" };
    }
    await savePasswordHash(tx, reading.personId, passwordHash, now);
    const closed = await destroySessionsFor(tx, reading.personId);
    const created = await createSession(tx, {
      personId: reading.personId,
      remember: true,
      userAgent: input.userAgent,
      ip: input.ip,
      now,
    });
    logger.info(
      { personId: reading.personId, kind: reading.kind, closed },
      "enlace de acceso usado",
    );
    return { ok: true, ...created, personId: reading.personId };
  });
}
