import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { listEditionRefs, listEditionsBetween, previousEditionOf } from "@/modules/events";
import { isMacroeventDirector, listMacroeventBoard, listMyMacroeventSeats } from "@/modules/people";
import { tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { editionFollowUp, followUpEntry } from "../schema";
import {
  answersTo,
  assertPresidency,
  currentTermId,
  type FollowUpEntryRow,
  insertEntry,
  reviseEntry,
  savePlan,
  templateQuestions,
} from "./follow-up";

// El seguimiento de un macroevento (ADR-197): el plan del mes y las reuniones que guarda la
// Presidencia, y el empalme de cada cargo de la mesa. No se cierra sin todos los empalmes, y la mesa
// de la edición siguiente los encuentra (Regl. art. 66).

const guard = (index: number) => tList("T-5136")[index] ?? "";

async function assertOpen(ctx: CommandContext, editionId: string) {
  const [closed] = await ctx.tx
    .select()
    .from(editionFollowUp)
    .where(eq(editionFollowUp.editionId, editionId));
  if (closed) throw new DomainError(guard(0));
}

const editionEntryInputSchema = z.object({
  editionId: z.string().trim().min(1),
  kind: z.enum(["EDITION_PLAN", "EDITION_MEETING"]),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  occurredOn: z.iso.date().optional(),
  answers: z.array(z.string().max(4000)).max(30),
});

type EditionEntryInput = z.input<typeof editionEntryInputSchema>;

/** El plan del mes (uno por mes) o una reunión con Desarrollo Estudiantil; los escribe la Presidencia. */
async function saveEditionEntry(
  ctx: CommandContext,
  raw: EditionEntryInput,
  now = new Date(),
): Promise<{ id: string }> {
  const { kind, editionId, ...input } = editionEntryInputSchema.parse(raw);
  await assertPresidency(ctx);
  await assertOpen(ctx, editionId);
  const answers = answersTo(await templateQuestions(kind, null, ctx.tx), input.answers);
  const today = todayKey(now);
  const values = { kind, termId: await currentTermId(), editionId, answers };
  return kind === "EDITION_PLAN"
    ? savePlan(ctx, values, input.month ?? today.slice(0, 7))
    : insertEntry(ctx, { ...values, occurredOn: input.occurredOn ?? today });
}

const handoverInputSchema = z.object({
  editionId: z.string().trim().min(1),
  roleCode: z.string().trim().min(1).max(60),
  answers: z.array(z.string().max(4000)).max(40),
});

type HandoverInput = z.input<typeof handoverInputSchema>;

/** El empalme de un cargo de la mesa: lo entrega quien tiene ese cargo; entregarlo otra vez lo cambia. */
async function saveEditionHandover(
  ctx: CommandContext,
  raw: HandoverInput,
): Promise<{ id: string }> {
  const input = handoverInputSchema.parse(raw);
  const mine =
    ctx.actor.personId !== null &&
    (await isMacroeventDirector(ctx.actor.personId, input.editionId, input.roleCode, ctx.tx));
  if (!mine) throw new DomainError(guard(1));
  await assertOpen(ctx, input.editionId);
  const { editionId, roleCode } = input;
  const answers = answersTo(
    await templateQuestions("EDITION_HANDOVER", roleCode, ctx.tx),
    input.answers,
  );
  const before = await handoverOf(editionId, roleCode, ctx.tx);
  if (before) {
    const changes = { answers, occurredOn: todayKey() };
    return reviseEntry(ctx, before, changes, "follow-up.handover-updated");
  }
  return insertEntry(ctx, {
    kind: "EDITION_HANDOVER",
    termId: await currentTermId(),
    editionId,
    roleCode,
    occurredOn: todayKey(),
    answers,
  });
}

interface HandoverStatus {
  roleCode: string;
  roleLabel: string;
  holders: string[];
  entry: FollowUpEntryRow | null;
}

/** Los cargos de la mesa de una edición, cada uno con su empalme o sin él. */
export async function editionHandovers(editionId: string): Promise<HandoverStatus[]> {
  const [board, entries] = await Promise.all([
    listMacroeventBoard(editionId),
    getDb()
      .select()
      .from(followUpEntry)
      .where(
        and(eq(followUpEntry.kind, "EDITION_HANDOVER"), eq(followUpEntry.editionId, editionId)),
      ),
  ]);
  const byRole = new Map<string, HandoverStatus>();
  for (const seat of board) {
    const status = byRole.get(seat.roleCode) ?? {
      roleCode: seat.roleCode,
      roleLabel: seat.roleLabel,
      holders: [],
      entry: entries.find((entry) => entry.roleCode === seat.roleCode) ?? null,
    };
    status.holders.push(seat.personId);
    byRole.set(seat.roleCode, status);
  }
  return [...byRole.values()];
}

/** Cierra el seguimiento de la edición; sin todos los empalmes no se cierra. */
async function closeEditionFollowUp(ctx: CommandContext, editionId: string): Promise<void> {
  await assertPresidency(ctx);
  await assertOpen(ctx, editionId);
  const missing = (await editionHandovers(editionId)).filter((item) => !item.entry);
  if (missing.length > 0) {
    throw new DomainError(
      guard(2).replace("{cargos}", missing.map((item) => item.roleLabel).join(", ")),
    );
  }
  await ctx.tx
    .insert(editionFollowUp)
    .values({ editionId, closedAt: new Date(), closedById: ctx.actor.personId });
  await ctx.audit({
    action: "follow-up.edition-closed",
    entityType: "event_edition",
    entityId: editionId,
  });
}

export async function editionLog(editionId: string): Promise<FollowUpEntryRow[]> {
  return getDb()
    .select()
    .from(followUpEntry)
    .where(
      and(
        eq(followUpEntry.editionId, editionId),
        inArray(followUpEntry.kind, ["EDITION_PLAN", "EDITION_MEETING"]),
      ),
    )
    .orderBy(desc(followUpEntry.occurredOn), desc(followUpEntry.createdAt));
}

export async function editionClosure(editionId: string) {
  const [row] = await getDb()
    .select()
    .from(editionFollowUp)
    .where(eq(editionFollowUp.editionId, editionId));
  return row ?? null;
}

interface EditionFollowUpRow {
  id: string;
  label: string;
  startsAt: Date;
  endsAt: Date | null;
  delivered: number;
  total: number;
  closedAt: Date | null;
}

const DAY_MS = 86_400_000;

/** Las ediciones del último año y del próximo, con cuántos empalmes van y si se cerró. */
export async function listEditionFollowUps(now = new Date()): Promise<EditionFollowUpRow[]> {
  const editions = await listEditionsBetween(
    new Date(now.getTime() - 365 * DAY_MS),
    new Date(now.getTime() + 365 * DAY_MS),
  );
  const ids = editions.map((row) => row.id);
  const closures =
    ids.length > 0
      ? await getDb().select().from(editionFollowUp).where(inArray(editionFollowUp.editionId, ids))
      : [];
  const closedAt = new Map(closures.map((row) => [row.editionId, row.closedAt]));
  const rows = await Promise.all(
    editions.map(async (row) => {
      const handovers = await editionHandovers(row.id);
      return {
        id: row.id,
        label: `${row.eventName} · ${row.name}`,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        delivered: handovers.filter((item) => item.entry).length,
        total: handovers.length,
        closedAt: closedAt.get(row.id) ?? null,
      };
    }),
  );
  return rows.sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
}

/** Las ediciones que ya terminaron, con mesa y sin cerrar: van a la Mesa de la Presidencia. */
export async function editionsPendingClosure(now = new Date()): Promise<EditionFollowUpRow[]> {
  return (await listEditionFollowUps(now)).filter(
    (row) => !row.closedAt && row.total > 0 && (row.endsAt ?? row.startsAt) < now,
  );
}

interface MyEditionHandover {
  editionId: string;
  editionLabel: string;
  roleCode: string;
  roleLabel: string;
  questions: string[];
  entry: FollowUpEntryRow | null;
  closed: boolean;
  received: FollowUpEntryRow | null;
  receivedLabel: string | null;
}

/**
 * Los empalmes de la persona en Mi OE: el que entrega por cada cargo de mesa y el que recibe de la
 * edición anterior del mismo macroevento (Regl. art. 66).
 */
export async function myEditionHandovers(personId: string): Promise<MyEditionHandover[]> {
  const seats = await listMyMacroeventSeats(personId);
  const labels = await listEditionRefs([...new Set(seats.map((seat) => seat.editionId))]);
  return Promise.all(
    seats.map(async (seat) => {
      const [questions, own, closure, previous] = await Promise.all([
        templateQuestions("EDITION_HANDOVER", seat.roleCode),
        handoverOf(seat.editionId, seat.roleCode),
        editionClosure(seat.editionId),
        previousEditionOf(seat.editionId),
      ]);
      const ref = labels.get(seat.editionId);
      return {
        ...seat,
        editionLabel: ref ? `${ref.eventName} · ${ref.name}` : "",
        questions,
        entry: own,
        closed: closure !== null,
        received: previous ? await handoverOf(previous.id, seat.roleCode) : null,
        receivedLabel: previous ? `${previous.eventName} · ${previous.name}` : null,
      };
    }),
  );
}

async function handoverOf(
  editionId: string,
  roleCode: string,
  exec: Executor = getDb(),
): Promise<FollowUpEntryRow | null> {
  const [row] = await exec
    .select()
    .from(followUpEntry)
    .where(
      and(
        eq(followUpEntry.kind, "EDITION_HANDOVER"),
        eq(followUpEntry.editionId, editionId),
        eq(followUpEntry.roleCode, roleCode),
      ),
    );
  return row ?? null;
}

export function saveEditionEntryAs(
  actor: Actor,
  input: EditionEntryInput,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => saveEditionEntry(ctx, input));
}

export function saveEditionHandoverAs(actor: Actor, input: HandoverInput): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => saveEditionHandover(ctx, input));
}

export function closeEditionFollowUpAs(actor: Actor, editionId: string): Promise<void> {
  return runCommand(actor, (ctx) => closeEditionFollowUp(ctx, editionId));
}
