import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { approvedEventForCommittee } from "@/modules/finance";
import {
  type BoardDecision,
  getPeopleByIds,
  type LogisticsSourceView,
  notifyApproval,
  notifySeat,
  readBoardDecision,
  requireApprovalAuthority,
} from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { APP_TIME_ZONE, addDays, atHourIn, dateKeyIn } from "@/shared/lib/dates-pure";
import { DomainError } from "@/shared/lib/errors";
import { sha256Hex } from "@/shared/lib/sha256";
import {
  inventoryItem,
  inventoryLoanApproval,
  inventoryReservation,
  inventoryReservationLine,
} from "../schema";
import { grantedSource, idInput, lockActors, repeatsDecision } from "./access";
import {
  INVENTORY_SOURCE_KINDS,
  type InventorySourceKind,
  LOAN_PURPOSES,
  type LoanPurpose,
} from "./types";

const lineSchema = z.object({
  itemId: idInput,
  quantity: z.number().int().positive().max(10000),
});
const requestSchema = z.object({
  id: z.cuid2(),
  sourceKind: z.enum(INVENTORY_SOURCE_KINDS),
  sourceId: idInput,
  purpose: z.enum(LOAN_PURPOSES),
  eventApprovalId: z.string().max(160).default(""),
  title: z.string().trim().min(2).max(180),
  eventStartsOn: z.iso.date(),
  eventEndsOn: z.iso.date(),
  startsAt: z.iso.datetime({ offset: true }),
  returnAt: z.iso.datetime({ offset: true }).optional(),
  minutes: z.string().trim().min(3).max(6000),
  supportingRecord: z.string().trim().max(2000).default(""),
  lateReason: z.string().trim().max(2000).default(""),
  lines: z.array(lineSchema).min(1).max(100),
});
type LoanRequest = z.input<typeof requestSchema>;
type LoanInput = z.output<typeof requestSchema>;
type RequestLine = z.infer<typeof lineSchema>;
function orderedLines(lines: RequestLine[]) {
  return [...lines].sort((a, b) => a.itemId.localeCompare(b.itemId));
}

/** Cada propósito pide su respaldo: un evento de comité, su aval; los demás, el acta que los sustenta. */
function fitsPurpose(
  input: LoanInput,
  source: LogisticsSourceView,
  hasApprovedEvent: boolean,
): boolean {
  if (input.purpose === "COMMITTEE_EVENT") return hasApprovedEvent && !source.editionId;
  if (input.eventApprovalId || input.supportingRecord.length < 3) return false;
  if (input.purpose === "MACROEVENT") return source.editionId !== null;
  if (input.purpose === "EXCEPTION") return source.committeeId !== null && !source.editionId;
  return true;
}

/** La franja del préstamo, semiabierta: un evento devuelve hasta el final de su quinto día. */
function loanWindow(input: LoanInput, eventStartsOn: string, now: Date) {
  const isEvent = input.purpose !== "OTHER";
  const startsAt = new Date(input.startsAt);
  const returnAt = input.returnAt ? new Date(input.returnAt) : null;
  const endsAt = isEvent ? atHourIn(APP_TIME_ZONE, addDays(input.eventEndsOn, 6), 0) : returnAt;
  if (
    !endsAt ||
    startsAt >= endsAt ||
    startsAt <= now ||
    input.eventStartsOn !== eventStartsOn ||
    eventStartsOn > input.eventEndsOn ||
    (isEvent && dateKeyIn(APP_TIME_ZONE, startsAt) > input.eventEndsOn)
  )
    throw new DomainError(t("T-5190"));
  const late = isEvent && dateKeyIn(APP_TIME_ZONE, now) > addDays(eventStartsOn, -15);
  if (late && input.lateReason.length < 3) throw new DomainError(t("T-5191"));
  return { startsAt, endsAt };
}

export function requestLoanApprovalAs(actor: Actor, raw: LoanRequest, now = new Date()) {
  const input = requestSchema.parse(raw);
  const fingerprint = sha256Hex(JSON.stringify({ ...input, lines: orderedLines(input.lines) }));
  return runCommand(actor, async (ctx) => {
    const personId = await lockActors(ctx.tx, actor);
    const [prior] = await ctx.tx
      .select()
      .from(inventoryLoanApproval)
      .where(eq(inventoryLoanApproval.id, input.id));
    if (prior) {
      if (prior.requesterId !== personId || prior.fingerprint !== fingerprint)
        throw new DomainError(t("T-5169"));
      return { id: prior.id, startsAt: prior.startsAt, endsAt: prior.endsAt };
    }
    const source = await grantedSource(ctx.tx, personId, input, now);
    const event =
      input.purpose === "COMMITTEE_EVENT" && source.committeeId
        ? await approvedEventForCommittee(input.eventApprovalId, source.committeeId, ctx.tx)
        : null;
    if (!fitsPurpose(input, source, event !== null)) throw new DomainError(t("T-5190"));
    const eventStartsOn = event?.eventOn ?? input.eventStartsOn;
    const { startsAt, endsAt } = loanWindow(input, eventStartsOn, now);
    const items = await ctx.tx
      .select({ id: inventoryItem.id, name: inventoryItem.name })
      .from(inventoryItem)
      .where(
        and(
          inArray(
            inventoryItem.id,
            input.lines.map((line) => line.itemId),
          ),
          eq(inventoryItem.active, 1),
        ),
      );
    if (items.length !== input.lines.length) throw new DomainError(t("T-4202"));
    const lines = input.lines.map((line) => ({
      ...line,
      name: items.find((item) => item.id === line.itemId)?.name ?? "",
    }));
    await ctx.tx.insert(inventoryLoanApproval).values({
      id: input.id,
      requesterId: personId,
      sourceId: source.id,
      sourceKind: source.kind,
      scopeLabel: source.label,
      committeeId: source.committeeId,
      editionId: source.editionId,
      purpose: input.purpose,
      eventApprovalId: event?.id ?? null,
      title: event?.title ?? input.title,
      eventStartsOn,
      eventEndsOn: input.eventEndsOn,
      startsAt,
      endsAt,
      minutes: input.minutes,
      supportingRecord: input.supportingRecord,
      lateReason: input.lateReason,
      lines,
      fingerprint,
      requestedAt: now,
    });
    await ctx.audit({
      action: "inventory.approval-requested",
      entityType: "inventory_loan_approval",
      entityId: input.id,
      after: { sourceId: source.id, eventApprovalId: event?.id, lines },
    });
    await notifySeat(ctx, "VP_ADMIN", now, {
      title: tList("T-5193")[0],
      body: event?.title ?? input.title,
      url: `/admin/inventario/prestamos#${input.id}`,
      dedupeKey: `materiales-pedidos:${input.id}`,
    });
    return { id: input.id, startsAt, endsAt };
  });
}

export function decideLoanApprovalAs(
  actor: Actor,
  id: string,
  raw: BoardDecision,
  now = new Date(),
) {
  const input = readBoardDecision(raw);
  return runCommand(actor, async (ctx) => {
    const as = await requireApprovalAuthority(ctx, "VP_ADMIN", now);
    const row = await requireRow(
      ctx.tx
        .select()
        .from(inventoryLoanApproval)
        .where(eq(inventoryLoanApproval.id, id))
        .for("update"),
    );
    if (row.status !== "PENDING") {
      if (repeatsDecision(row, actor, input)) return;
      throw new DomainError(t("T-2296"));
    }
    const decision = {
      status: input.decision,
      decisionNote: input.note,
      decidedAt: now,
      decidedById: actor.personId,
      decidedAs: as,
    };
    await ctx.tx
      .update(inventoryLoanApproval)
      .set(decision)
      .where(eq(inventoryLoanApproval.id, id));
    await ctx.audit({
      action: "inventory.approval-decided",
      entityType: "inventory_loan_approval",
      entityId: id,
      after: decision,
    });
    await notifyApproval(ctx, [row.requesterId], {
      title: tList("T-5193")[1],
      body: row.title,
      url: `/app/inventario#${id}`,
      dedupeKey: `materiales-decididos:${id}`,
    });
  });
}

export async function listLoanApprovals(
  filter: { requesterId: string } | { pendingOnly: boolean },
) {
  const rows = await getDb()
    .select()
    .from(inventoryLoanApproval)
    .where(
      "requesterId" in filter
        ? eq(inventoryLoanApproval.requesterId, filter.requesterId)
        : filter.pendingOnly
          ? eq(inventoryLoanApproval.status, "PENDING")
          : undefined,
    )
    .orderBy(desc(inventoryLoanApproval.requestedAt));
  const people = await getPeopleByIds(rows.flatMap((row) => [row.requesterId, row.decidedById]));
  return rows.map((row) => ({
    ...row,
    requesterName: people.get(row.requesterId)?.fullName,
    decidedByName: people.get(row.decidedById ?? "")?.fullName,
  }));
}

export type LoanApprovalView = Awaited<ReturnType<typeof listLoanApprovals>>[number];

/** El fin que se muestra: un préstamo de evento termina a medianoche y se dice su último día. */
export function loanEnd({ purpose, endsAt }: { purpose: LoanPurpose; endsAt: Date }): Date {
  return new Date(endsAt.getTime() - (purpose === "OTHER" ? 0 : 1));
}

async function consumedQuantities(approvalId: string, exec: Executor) {
  const used = await exec
    .select({
      itemId: inventoryReservationLine.itemId,
      quantity: sql<number>`sum(${inventoryReservationLine.quantity})`.mapWith(Number),
    })
    .from(inventoryReservationLine)
    .innerJoin(
      inventoryReservation,
      eq(inventoryReservation.id, inventoryReservationLine.reservationId),
    )
    .where(
      and(
        eq(inventoryReservation.approvalId, approvalId),
        ne(inventoryReservation.status, "CANCELLED"),
      ),
    )
    .groupBy(inventoryReservationLine.itemId);
  return new Map(used.map((line) => [line.itemId, line.quantity]));
}

type AllowanceInput = {
  approvalId: string;
  requestKey: string;
  sourceKind: InventorySourceKind;
  sourceId: string;
  startsAt: string;
  endsAt: string;
  lines: RequestLine[];
  collectorId?: string | undefined;
};

/** El reenvío de una reserva ya confirmada: su id, o `null` si es la primera vez. */
async function confirmedBefore(ctx: CommandContext, input: AllowanceInput): Promise<string | null> {
  const [prior] = await ctx.tx
    .select()
    .from(inventoryReservation)
    .where(
      and(
        eq(inventoryReservation.approvalId, input.approvalId),
        eq(inventoryReservation.requestKey, input.requestKey),
      ),
    );
  if (!prior) return null;
  // El reenvío dice el estado real: una reserva cancelada no aparta nada y no se da por confirmada.
  if (prior.status === "CANCELLED") throw new DomainError(t("T-5203"));
  const lines = await ctx.tx
    .select({
      itemId: inventoryReservationLine.itemId,
      quantity: inventoryReservationLine.quantity,
    })
    .from(inventoryReservationLine)
    .where(eq(inventoryReservationLine.reservationId, prior.id));
  if (
    prior.collectorId !== (input.collectorId ?? ctx.actor.personId) ||
    JSON.stringify(orderedLines(input.lines)) !== JSON.stringify(orderedLines(lines))
  )
    throw new DomainError(t("T-5169"));
  return prior.id;
}

/**
 * Comprueba que el aval cubra la reserva; si es un reenvío, devuelve el id de la ya confirmada. El
 * bloqueo del aval serializa el consumo, aunque los carritos tengan artículos diferentes.
 */
export async function checkLoanAllowance(ctx: CommandContext, input: AllowanceInput) {
  const [approval] = await ctx.tx
    .select()
    .from(inventoryLoanApproval)
    .where(eq(inventoryLoanApproval.id, input.approvalId))
    .for("update");
  if (
    !approval ||
    approval.requesterId !== ctx.actor.personId ||
    approval.status !== "APPROVED" ||
    approval.sourceKind !== input.sourceKind ||
    approval.sourceId !== input.sourceId ||
    approval.startsAt.getTime() !== Date.parse(input.startsAt) ||
    approval.endsAt.getTime() !== Date.parse(input.endsAt)
  )
    throw new DomainError(t("T-5192"));
  const priorId = await confirmedBefore(ctx, input);
  if (priorId) return priorId;
  const used = await consumedQuantities(approval.id, ctx.tx);
  for (const requested of input.lines) {
    const limit = approval.lines.find((line) => line.itemId === requested.itemId)?.quantity ?? 0;
    if (requested.quantity > limit - (used.get(requested.itemId) ?? 0))
      throw new DomainError(t("T-5192"));
  }
  return null;
}

export async function remainingLoanLines(approval: typeof inventoryLoanApproval.$inferSelect) {
  const used = await consumedQuantities(approval.id, getDb());
  return approval.lines.map((line) => ({
    ...line,
    remaining: line.quantity - (used.get(line.itemId) ?? 0),
  }));
}
