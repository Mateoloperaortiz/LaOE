import { requireFound } from "@/db/rows";
import { type Actor, asCommand, type Executor, type PersonActor, runCommand } from "@/db/tx";
import { getMembershipRef, listActiveMemberRefs, listAllCommittees } from "@/modules/people";
import { getConfig, requireConfig } from "@/modules/system";
import { closeTermPoints, findTermContaining, getTerm, lockOpenTermPoints } from "@/modules/terms";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { type AdjustRequirementInput, adjustRequirement } from "./assemblies";
import { AlreadyCheckedIn, BoosterDenied } from "./check-in-transition";
import {
  type BatchDecision,
  cancelOccasionCheckIns,
  checkInSelf,
  type DecideInput,
  decideCheckIn,
  decideMany,
  findCheckIn,
  type HostCheckInInput,
  hostCheckIn,
  type SelfCheckInResult,
} from "./check-ins";
import { buildStanding, writeTermStanding } from "./closing";
import { adjustPoints, reverseEntry } from "./ledger";
import { lockParticipationBatch } from "./locks";
import { loadGamificationSettings, resolveMemberContext } from "./member-context";
import { countOpenOccasions, getOccasionByPublicId } from "./occasion-reads";
import { createOccasionSeries, type SeriesInput } from "./occasion-series";
import {
  cancelOccasion,
  closeOccasion,
  createOccasion,
  type OccasionContext,
  type OccasionInput,
  openOccasion,
  rotateSecret,
  setRotatingCode,
  updateOccasion,
} from "./occasions";
import { captureTermPresenceRecognitions, reconcileTermPresenceBonuses } from "./presence-streak";
import { countPendingGamification } from "./rewards";

// Los comandos abren su transacción aquí (ADR-012). Membresía, nombres y config se resuelven antes;
// el guard público de terms usa ctx.tx para coordinar el cierre sin tomar otra conexión del pool.

async function resolveOccasionContext(startsAt: Date): Promise<OccasionContext> {
  const term = requireFound(await findTermContaining(todayKey(startsAt)), t("T-675"), "startsAt");
  const window = await requireConfig("checkin.defaultWindow");
  return { termId: term.id, window };
}

export async function createOccasionAs(
  actor: Actor,
  input: OccasionInput,
): Promise<{ id: string; publicId: string }> {
  const context = await resolveOccasionContext(input.startsAt);
  // Sin encuesta explícita, una actividad toma la encuesta por defecto de GH (ADR-038).
  const surveyFormId =
    input.surveyFormId ??
    (input.kind === "ACTIVITY" ? await getConfig("survey.defaultFormId") : null);
  return runCommand(actor, (ctx) =>
    createOccasion(ctx, { ...input, surveyFormId: surveyFormId ?? undefined }, context),
  );
}

export async function updateOccasionAs(
  actor: Actor,
  id: string,
  input: OccasionInput,
): Promise<void> {
  const context = await resolveOccasionContext(input.startsAt);
  return runCommand(actor, (ctx) => updateOccasion(ctx, id, input, context));
}

/** `opener` dice si quien abre es ADMIN: un líder abre solo la ocasión sin puntos (ADR-122). */
export const openOccasionAs = asCommand(openOccasion);
export const closeOccasionAs = asCommand(closeOccasion);

export async function cancelOccasionAs(
  actor: Actor,
  id: string,
  reason: string,
): Promise<{ cancelledCheckIns: number }> {
  const settings = await loadGamificationSettings();
  return runCommand(actor, async (ctx) => {
    const before = await cancelOccasion(ctx, id, reason);
    const cancelledCheckIns = await cancelOccasionCheckIns(ctx, before, reason.trim(), {
      settings,
    });
    await reconcileTermPresenceBonuses(ctx, before.termId);
    return { cancelledCheckIns };
  });
}

export async function checkInSelfAs(
  actor: PersonActor,
  input: { publicId: string; code?: string | null; boosterId?: string | null },
): Promise<SelfCheckInResult> {
  const row = await getOccasionByPublicId(input.publicId);
  if (!row) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const [membership, member, settings] = await Promise.all([
    getMembershipRef(actor.personId),
    resolveMemberContext(actor.personId, row.termId),
    loadGamificationSettings(),
  ]);
  try {
    return await runCommand(actor, (ctx) =>
      checkInSelf(
        ctx,
        {
          occasionId: row.id,
          personId: actor.personId,
          code: input.code,
          boosterId: input.boosterId,
        },
        { membership, member, settings },
      ),
    );
  } catch (error) {
    if (error instanceof AlreadyCheckedIn) {
      const existing = await findCheckIn(error.occasionId, error.personId);
      if (existing) {
        return { ok: false, reason: "ALREADY", existing };
      }
    }
    if (error instanceof BoosterDenied) {
      return { ok: false, reason: "BOOSTER", message: error.message };
    }
    throw error;
  }
}

/**
 * Para el anfitrión o ADMIN; la autorización la decide quien llama (la acción o la API móvil), no
 * este comando.
 */
export async function hostCheckInAs(
  actor: PersonActor,
  input: HostCheckInInput,
): Promise<{ checkInId: string; points: number }> {
  const membership = await getMembershipRef(input.personId);
  const settings = await loadGamificationSettings();
  try {
    return await runCommand(actor, (ctx) => hostCheckIn(ctx, input, { membership, settings }));
  } catch (error) {
    if (error instanceof AlreadyCheckedIn) {
      // Dos lectores pueden observar al mismo miembro antes del primer insert. Una vez
      // resuelto el conflicto único, la nueva transacción encuentra el registro confirmado.
      if (input.scan) {
        return runCommand(actor, (ctx) => hostCheckIn(ctx, input, { membership, settings }));
      }
      throw new DomainError(t("T-601", { nombre: input.personName }));
    }
    throw error;
  }
}

export async function decideCheckInAs(actor: PersonActor, input: DecideInput): Promise<void> {
  const settings = await loadGamificationSettings();
  return runCommand(actor, (ctx) => decideCheckIn(ctx, input, { settings }));
}

/** `occasionId` es la ocasión desde cuya consola se decide el lote. */
export async function decideManyAs(
  actor: PersonActor,
  occasionId: string,
  checkInIds: string[],
  decision: BatchDecision,
  reason?: string | null,
): Promise<number> {
  const settings = await loadGamificationSettings();
  return runCommand(actor, (ctx) =>
    decideMany(ctx, occasionId, checkInIds, decision, reason, { settings }),
  );
}

export const setRotatingCodeAs = asCommand(setRotatingCode);
export const rotateSecretAs = asCommand(rotateSecret);

export function adjustPointsAs(
  actor: PersonActor,
  input: { personId: string; termId: string; points: number; reason: string },
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => adjustPoints(ctx, input));
}

export function reverseEntryAs(
  actor: PersonActor,
  entryId: string,
  reason: string,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => reverseEntry(ctx, entryId, reason));
}

export function adjustRequirementAs(
  actor: PersonActor,
  input: AdjustRequirementInput,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => adjustRequirement(ctx, input));
}

/**
 * Precarga las referencias de los tableros personales. El cierre lee los comités vigentes después
 * de esperar la barrera y conserva juntos el sello, los componentes, el standing y su evento.
 *
 * `assertNothingInPlay` lanza si quedan pronósticos en juego. La trae quien llama, de `predictions`:
 * ese módulo importa a este y no al revés.
 */
export async function closeTermPointsAs(
  actor: PersonActor,
  termId: string,
  assertNothingInPlay: (termId: string, exec: Executor) => Promise<void>,
): Promise<{ id: string }> {
  const [members, gamerMembers] = await Promise.all([
    listActiveMemberRefs(),
    listActiveMemberRefs({ includeHonorary: true }),
  ]);
  return runCommand(actor, async (ctx) => {
    await lockParticipationBatch(ctx.tx);
    await lockOpenTermPoints(ctx.tx, termId, "exclusive");
    const committees = await listAllCommittees(ctx.tx);
    const openOccasions = await countOpenOccasions(termId, ctx.tx);
    if (openOccasions > 0) {
      throw new DomainError(t("T-646", { n: openOccasions }));
    }
    const pending = await countPendingGamification(termId, ctx.tx);
    if (pending.pendingParticipations > 0 || pending.reservedRewards > 0) {
      throw new DomainError(
        t("T-2562", { n: pending.pendingParticipations, m: pending.reservedRewards }),
      );
    }
    await assertNothingInPlay(termId, ctx.tx);
    const closedAt = new Date();
    await reconcileTermPresenceBonuses(ctx, termId, closedAt);
    const presenceRecognitions = await captureTermPresenceRecognitions(ctx, termId, closedAt);
    await closeTermPoints(ctx, termId, closedAt);
    const standing = await buildStanding(termId, {
      exec: ctx.tx,
      members,
      gamerMembers,
      presenceRecognitions,
      evaluatedAt: closedAt,
      committees,
    });
    return writeTermStanding(ctx, termId, standing);
  });
}

/** Serie semanal de reuniones: el término sale de la primera fecha; cada reunión nace abierta y sin puntos. */
export async function createOccasionSeriesAs(
  actor: PersonActor,
  input: SeriesInput,
): Promise<{ created: number; skipped: number; lastStartsAt: Date | null }> {
  const context = await resolveOccasionContext(input.firstStartsAt);
  const term = requireFound(await getTerm(context.termId), t("T-675"), "firstStartsAt");
  if (term.pointsClosedAt) {
    throw new DomainError(t("T-579"));
  }
  return runCommand(actor, (ctx) =>
    createOccasionSeries(ctx, input, { ...context, termEndsOn: term.endsOn }),
  );
}
