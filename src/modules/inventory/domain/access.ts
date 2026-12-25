import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Actor, CommandContext, Executor, Tx } from "@/db/tx";
import {
  canParticipate,
  currentInventoryManagerRole,
  getMembershipRef,
  inventoryManagerRoleInTerm,
  listLogisticsSources,
  lockMembershipCycles,
  lockPersonAnonymization,
  notifyApproval,
  resolveLogisticsSource,
  seatDeciders,
} from "@/modules/people";
import { hasCmlMembershipInTerm } from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { inventoryGrant } from "../schema";
import type { InventoryContext, InventorySourceKind } from "./types";

export async function getInventoryContext(
  personId: string,
  exec: Executor = getDb(),
): Promise<InventoryContext> {
  const member = await getMembershipRef(personId, exec);
  const current = await getCurrentTerm(new Date(), exec);
  const operational = canParticipate(member?.status);
  const managerRole =
    operational && current !== null
      ? await inventoryManagerRoleInTerm(personId, current.id, exec)
      : null;
  const canManage = managerRole !== null;
  const isCml =
    operational && current !== null && (await hasCmlMembershipInTerm(personId, current.id, exec));
  const sources = operational
    ? await listLogisticsSources(canManage ? undefined : personId, exec)
    : [];
  const grants = await exec.select().from(inventoryGrant).where(isNull(inventoryGrant.revokedAt));
  const result = sources.map((source) => ({
    ...source,
    granted: grants.some(
      (grant) =>
        grant.sourceKind === source.kind &&
        grant.sourceId === source.id &&
        grant.personId === source.personId,
    ),
  }));
  return {
    canManage,
    managerRole,
    canOperate: canManage || isCml,
    isCml,
    canReserve: result.some((source) => source.personId === personId && source.granted),
    termId: current?.id ?? null,
    sources: result,
  };
}

export async function lockActors(tx: Tx, actor: Actor, ids: string[] = []): Promise<string> {
  if (!actor.personId) throw new DomainError(t("T-4200"));
  await lockMembershipCycles(tx, [actor.personId, ...ids]);
  const member = await getMembershipRef(actor.personId, tx);
  if (!canParticipate(member?.status)) throw new DomainError(t("T-4200"));
  return actor.personId;
}

export async function assertManager(personId: string, exec: Executor): Promise<void> {
  if (!(await currentInventoryManagerRole(personId, exec))) throw new DomainError(t("T-4200"));
}

/** Bloquea a quien actúa y exige que administre el inventario. */
export async function lockManager(ctx: CommandContext): Promise<string> {
  const actorId = await lockActors(ctx.tx, ctx.actor);
  await assertManager(actorId, ctx.tx);
  return actorId;
}

/** Como `lockManager`, para el CML que entrega y recibe; `ids` son las otras personas del movimiento. */
export async function lockOperator(ctx: CommandContext, ids: string[] = []): Promise<string> {
  const actorId = await lockActors(ctx.tx, ctx.actor, ids);
  const access = await getInventoryContext(actorId, ctx.tx);
  if (!access.canOperate) throw new DomainError(t("T-4200"));
  return actorId;
}

/** El cargo de Logística con el que `personId` pide o reserva: vigente, suyo y con permiso. */
export async function grantedSource(
  tx: Tx,
  personId: string,
  ref: { sourceKind: InventorySourceKind; sourceId: string },
  now = new Date(),
) {
  const source = await resolveLogisticsSource({ kind: ref.sourceKind, id: ref.sourceId }, tx, now);
  if (
    !source?.live ||
    source.personId !== personId ||
    !(await hasReservationGrant(personId, source.kind, source.id, tx))
  )
    throw new DomainError(t("T-4206"));
  return source;
}

/** Una novedad no se escribe sobre una persona ya anonimizada. */
export async function assertNotAnonymized(tx: Tx, personId: string): Promise<void> {
  const subject = await lockPersonAnonymization(tx, personId);
  if (!subject || subject.anonymized) throw new DomainError(t("T-032"));
}

/** Si `actor` repite la misma decisión: no cambia nada ni es un error. */
export function repeatsDecision(
  row: { status: string; decidedById: string | null; decisionNote: string | null },
  actor: Actor,
  input: { decision: string; note: string },
): boolean {
  return (
    row.status === input.decision &&
    row.decidedById === actor.personId &&
    row.decisionNote === input.note
  );
}

/** Avisa a quien ejerce la VP Administrativa en el semestre vigente, el mismo que decide. */
export async function notifyManagers(
  ctx: CommandContext,
  now: Date,
  notice: Parameters<typeof notifyApproval>[2],
): Promise<void> {
  const term = await getCurrentTerm(now, ctx.tx);
  if (term) await notifyApproval(ctx, await seatDeciders("VP_ADMIN", term.id, ctx.tx), notice);
}

async function hasReservationGrant(
  personId: string,
  sourceKind: string,
  sourceId: string,
  exec: Executor,
): Promise<boolean> {
  const [grant] = await exec
    .select({ id: inventoryGrant.id })
    .from(inventoryGrant)
    .where(
      and(
        eq(inventoryGrant.personId, personId),
        eq(inventoryGrant.sourceKind, sourceKind),
        eq(inventoryGrant.sourceId, sourceId),
        isNull(inventoryGrant.revokedAt),
      ),
    );
  return grant !== undefined;
}
