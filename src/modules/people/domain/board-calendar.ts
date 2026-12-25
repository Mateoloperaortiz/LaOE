import { and, asc, eq, gt, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { shortAdvisoryLock } from "@/db/locks";
import { writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { boardCalendarChanged, boardCalendarPush } from "@/domain-events/people";
import { getCurrentTerm } from "@/modules/terms";
import type { GoogleCalendarEvent } from "@/shared/adapters/google-calendar";
import {
  deleteCalendarEvent,
  GoogleCalendarError,
  insertCalendarEvent,
  isGoogleCalendarConfigured,
  listCalendarEvents,
  patchCalendarEvent,
} from "@/shared/adapters/google-calendar";
import { t, tList } from "@/shared/copy";
import { bogotaInputToUtc } from "@/shared/lib/dates";
import { DAY_MS, LOCAL_INPUT } from "@/shared/lib/dates-pure";
import { DomainError } from "@/shared/lib/errors";
import { boardCalendarEvent, boardCalendarSync } from "../schema";
import type { BoardSeat } from "./appointment-kinds";
import {
  BOARD_CALENDAR_AREAS,
  type BoardCalendarArea,
  CASA_ID_PROPERTY,
  contentFromGoogle,
  googleBodyFor,
  sameContent,
} from "./board-calendar-pure";
import { currentSeatAuthority, seatsDecidedBy } from "./board-seats";

// El calendario de la junta (ADR-197), sincronizado en los dos sentidos con su Google Calendar: lo de
// la casa se escribe allá por el outbox y lo de allá se lee cada pocos minutos. Cada evento se edita
// donde nació, y en la siguiente lectura gana ese lado.

export type BoardEventRow = typeof boardCalendarEvent.$inferSelect;

const SYNC_ID = "JUNTA";
/** Lo que la casa lee de Google: un mes atrás y un año adelante. */
const PULL_BACK_DAYS = 30;
const PULL_AHEAD_DAYS = 400;
/** Un margen por si los relojes de Google y de la casa no coinciden del todo. */
const PULL_OVERLAP_MS = 2 * 60 * 1000;

/** Por qué no se agenda o no se edita una fecha. */
const [seatRequired, areaNotOwn, editedInGoogle, notEditor, endsBeforeStart] = tList("T-5120");

const boardEventInputSchema = z.object({
  title: z.string().trim().min(2).max(200),
  area: z.enum(BOARD_CALENDAR_AREAS),
  startsAt: z.string().regex(LOCAL_INPUT),
  endsAt: z.string().regex(LOCAL_INPUT),
  location: z.string().trim().max(300).default(""),
  description: z.string().trim().max(4000).default(""),
});

type BoardEventInput = z.input<typeof boardEventInputSchema>;

/** El cargo que decide por un área: la junta en pleno la convoca la Presidencia. */
export function calendarAreaSeat(area: BoardCalendarArea): BoardSeat {
  return area === "BOARD" ? "PRESIDENT" : area;
}

function parseBoardEvent(raw: BoardEventInput) {
  const input = boardEventInputSchema.parse(raw);
  const startsAt = bogotaInputToUtc(input.startsAt);
  const endsAt = bogotaInputToUtc(input.endsAt);
  if (endsAt <= startsAt) {
    throw new DomainError(endsBeforeStart, "endsAt");
  }
  return { ...input, startsAt, endsAt };
}

async function queuePush(ctx: CommandContext, id: string) {
  await ctx.emit(eventOf(boardCalendarPush, { eventId: id }));
}

/** Avisa que la reunión cambió de hora o se quitó: sus cruces se vuelven a mirar (ADR-206). */
async function announceChange(ctx: CommandContext, id: string) {
  await ctx.emit(eventOf(boardCalendarChanged, { eventId: id }));
}

/** Los cargos de la junta por los que decide quien actúa, en el término actual. */
async function actorSeats(ctx: CommandContext) {
  const term = await getCurrentTerm();
  return ctx.actor.personId && term ? seatsDecidedBy(ctx.actor.personId, term.id, ctx.tx) : [];
}

/** Agenda quien tiene un cargo de la junta este semestre, por su área o por la junta en pleno. */
async function createBoardEvent(
  ctx: CommandContext,
  raw: BoardEventInput,
): Promise<{ id: string }> {
  const input = parseBoardEvent(raw);
  const seats = await actorSeats(ctx);
  if (seats.length === 0) {
    throw new DomainError(seatRequired);
  }
  if (input.area !== "BOARD" && !seats.some((item) => item.seat === input.area)) {
    throw new DomainError(areaNotOwn, "area");
  }
  const values = {
    ...input,
    allDay: false,
    origin: "CASA" as const,
    createdById: ctx.actor.personId,
  };
  const row = await writtenRow(
    ctx.tx.insert(boardCalendarEvent).values(values).returning({ id: boardCalendarEvent.id }),
  );
  await ctx.audit({
    action: "board-calendar.created",
    entityType: "board_calendar_event",
    entityId: row.id,
    after: values,
  });
  await queuePush(ctx, row.id);
  return row;
}

/** Lo que nació en la casa lo edita quien lo agregó o quien decide por su área. */
async function requireEditableEvent(ctx: CommandContext, id: string): Promise<BoardEventRow> {
  const [row] = await ctx.tx
    .select()
    .from(boardCalendarEvent)
    .where(eq(boardCalendarEvent.id, id))
    .for("update");
  if (!row || row.cancelledAt) {
    throw new DomainError(t("T-032"));
  }
  if (row.origin !== "CASA") {
    throw new DomainError(editedInGoogle);
  }
  const personId = ctx.actor.personId;
  const mayEdit =
    personId !== null &&
    (row.createdById === personId ||
      (await currentSeatAuthority(personId, calendarAreaSeat(row.area), ctx.tx)) !== null);
  if (!mayEdit) {
    throw new DomainError(notEditor);
  }
  return row;
}

async function updateBoardEvent(
  ctx: CommandContext,
  id: string,
  raw: BoardEventInput,
): Promise<void> {
  const input = parseBoardEvent(raw);
  const row = await requireEditableEvent(ctx, id);
  if (input.area !== row.area && input.area !== "BOARD") {
    const seats = await actorSeats(ctx);
    if (!seats.some((item) => item.seat === input.area)) {
      throw new DomainError(areaNotOwn, "area");
    }
  }
  const values = { ...input, updatedById: ctx.actor.personId };
  await ctx.tx.update(boardCalendarEvent).set(values).where(eq(boardCalendarEvent.id, id));
  await ctx.audit({
    action: "board-calendar.updated",
    entityType: "board_calendar_event",
    entityId: id,
    before: {
      title: row.title,
      area: row.area,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      location: row.location,
      description: row.description,
    },
    after: values,
  });
  await queuePush(ctx, id);
  if (+row.startsAt !== +input.startsAt || +row.endsAt !== +input.endsAt)
    await announceChange(ctx, id);
}

async function cancelBoardEvent(ctx: CommandContext, id: string): Promise<void> {
  const row = await requireEditableEvent(ctx, id);
  await ctx.tx
    .update(boardCalendarEvent)
    .set({ cancelledAt: new Date(), updatedById: ctx.actor.personId })
    .where(eq(boardCalendarEvent.id, id));
  await ctx.audit({
    action: "board-calendar.cancelled",
    entityType: "board_calendar_event",
    entityId: id,
    before: { title: row.title, startsAt: row.startsAt },
  });
  await queuePush(ctx, id);
  await announceChange(ctx, id);
}

/** Las fechas de la junta que tocan un rango, sin las quitadas, en orden. */
export async function listBoardEventsBetween(
  from: Date,
  to: Date,
  exec: Executor = getDb(),
): Promise<BoardEventRow[]> {
  return exec
    .select()
    .from(boardCalendarEvent)
    .where(
      and(
        isNull(boardCalendarEvent.cancelledAt),
        lt(boardCalendarEvent.startsAt, to),
        gt(boardCalendarEvent.endsAt, from),
      ),
    )
    .orderBy(asc(boardCalendarEvent.startsAt));
}

export async function getBoardEvent(
  id: string,
  exec: Executor = getDb(),
): Promise<BoardEventRow | null> {
  const [row] = await exec.select().from(boardCalendarEvent).where(eq(boardCalendarEvent.id, id));
  return row ?? null;
}

interface BoardCalendarStatus {
  configured: boolean;
  lastPulledAt: Date | null;
  lastError: string;
}

export async function boardCalendarStatus(): Promise<BoardCalendarStatus> {
  const state = await readSyncState();
  return {
    configured: isGoogleCalendarConfigured(),
    lastPulledAt: state?.lastPulledAt ?? null,
    lastError: state?.lastError ?? "",
  };
}

function syncErrorOf(error: unknown): string {
  return error instanceof GoogleCalendarError
    ? `${error.code}${error.status ? ` ${error.status}` : ""}`
    : "UNKNOWN";
}

/**
 * Escribe en Google lo que nació en la casa (el trabajo del outbox). Sin Google configurado no hace
 * nada. Si Google falla, deja el error en la fila y relanza, para que el outbox reintente.
 */
export async function pushBoardEvent(id: string): Promise<void> {
  if (!isGoogleCalendarConfigured()) return;
  try {
    await pushInTransaction(id);
  } catch (error) {
    // La transacción ya se deshizo: el error queda en la fila para verlo en la pantalla.
    if (error instanceof GoogleCalendarError) {
      await getDb()
        .update(boardCalendarEvent)
        .set({ syncError: syncErrorOf(error) })
        .where(eq(boardCalendarEvent.id, id));
    }
    throw error;
  }
}

async function pushInTransaction(id: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    await shortAdvisoryLock(tx, `board-calendar:${id}`);
    const [row] = await tx
      .select()
      .from(boardCalendarEvent)
      .where(eq(boardCalendarEvent.id, id))
      .for("update");
    if (!row || row.origin !== "CASA") return;
    if (row.cancelledAt) {
      if (row.googleEventId) await deleteCalendarEvent(row.googleEventId);
      await tx
        .update(boardCalendarEvent)
        .set({ syncedAt: new Date(), syncError: "" })
        .where(eq(boardCalendarEvent.id, id));
      return;
    }
    const body = googleBodyFor(row.id, row);
    const saved = row.googleEventId
      ? await patchCalendarEvent(row.googleEventId, body)
      : await insertCalendarEvent(body);
    await tx
      .update(boardCalendarEvent)
      .set({
        googleEventId: saved.id,
        googleHtmlLink: saved.htmlLink ?? row.googleHtmlLink,
        syncedAt: new Date(),
        syncError: "",
      })
      .where(eq(boardCalendarEvent.id, id));
  });
}

/**
 * Lo que cambió en Google desde la última lectura, o todo si no hay marcador. El marcador vence allá
 * (410) tras una pausa larga: se limpia y se rehace la lectura completa, o quedaría fallando siempre.
 */
async function readFromGoogle(
  window: { timeMin: Date; timeMax: Date },
  lastPulledAt?: Date | null,
) {
  if (lastPulledAt) {
    try {
      const updatedMin = new Date(lastPulledAt.getTime() - PULL_OVERLAP_MS);
      return { ...(await listCalendarEvents({ ...window, updatedMin })), full: false };
    } catch (error) {
      const expired =
        error instanceof GoogleCalendarError && error.code === "REJECTED" && error.status === 410;
      await saveSyncState({
        ...(expired ? { lastPulledAt: null } : {}),
        lastError: syncErrorOf(error),
      });
      if (!expired) throw error;
    }
  }
  try {
    return { ...(await listCalendarEvents(window)), full: true };
  } catch (error) {
    await saveSyncState({ lastError: syncErrorOf(error) });
    throw error;
  }
}

/** Si Google no tiene como está aquí una reunión que nació en la casa, la vuelve a encolar. */
async function reassertOwnEvent(
  ctx: CommandContext,
  own: BoardEventRow,
  event: GoogleCalendarEvent,
): Promise<boolean> {
  const deletedThere = event.status === "cancelled";
  const content = contentFromGoogle(event);
  const differs = own.cancelledAt
    ? !deletedThere
    : deletedThere || !content || !sameContent(own, content);
  if (!differs) return false;
  if (deletedThere && !own.cancelledAt) {
    await ctx.tx
      .update(boardCalendarEvent)
      .set({ googleEventId: null })
      .where(eq(boardCalendarEvent.id, own.id));
  }
  await queuePush(ctx, own.id);
  return true;
}

async function cancelGoogleEvent(ctx: CommandContext, id: string, now: Date): Promise<void> {
  await ctx.tx
    .update(boardCalendarEvent)
    .set({ cancelledAt: now })
    .where(eq(boardCalendarEvent.id, id));
  await announceChange(ctx, id);
}

/** Lo que nació en Google entra, cambia o se quita aquí. */
async function applyGoogleEvent(
  ctx: CommandContext,
  known: BoardEventRow | undefined,
  event: GoogleCalendarEvent,
  now: Date,
): Promise<void> {
  if (event.status === "cancelled") {
    if (known && !known.cancelledAt) await cancelGoogleEvent(ctx, known.id, now);
    return;
  }
  const content = contentFromGoogle(event);
  if (!content?.title) return;
  const values = {
    ...content,
    googleHtmlLink: event.htmlLink ?? null,
    cancelledAt: null,
    syncedAt: now,
    syncError: "",
  };
  if (!known) {
    await ctx.tx
      .insert(boardCalendarEvent)
      .values({ ...values, area: "BOARD", origin: "GOOGLE", googleEventId: event.id });
    return;
  }
  await ctx.tx.update(boardCalendarEvent).set(values).where(eq(boardCalendarEvent.id, known.id));
  if (
    known.cancelledAt ||
    +known.startsAt !== +values.startsAt ||
    +known.endsAt !== +values.endsAt ||
    known.allDay !== values.allDay
  )
    await announceChange(ctx, known.id);
}

/** Tras una lectura completa: lo de Google que ya no aparece en la ventana fue purgado allá. */
async function cancelMissingEvents(
  ctx: CommandContext,
  window: { timeMin: Date; timeMax: Date },
  seen: ReadonlySet<string>,
  now: Date,
): Promise<void> {
  const rows = await ctx.tx
    .select()
    .from(boardCalendarEvent)
    .where(
      and(
        eq(boardCalendarEvent.origin, "GOOGLE"),
        isNull(boardCalendarEvent.cancelledAt),
        lt(boardCalendarEvent.startsAt, window.timeMax),
        gt(boardCalendarEvent.endsAt, window.timeMin),
      ),
    )
    .for("update");
  for (const row of rows) {
    if (row.googleEventId && seen.has(row.googleEventId)) continue;
    await cancelGoogleEvent(ctx, row.id, now);
  }
}

/** Lee de Google lo que cambió desde la última lectura (el programado de cada pocos minutos). */
export async function pullBoardCalendar(
  now = new Date(),
): Promise<{ read: number; queued: number }> {
  if (!isGoogleCalendarConfigured()) return { read: 0, queued: 0 };
  const state = await readSyncState();
  const window = {
    timeMin: new Date(now.getTime() - PULL_BACK_DAYS * DAY_MS),
    timeMax: new Date(now.getTime() + PULL_AHEAD_DAYS * DAY_MS),
  };
  const { events, complete, full } = await readFromGoogle(window, state?.lastPulledAt);
  let queued = 0;
  await runCommand(SYSTEM_ACTOR, async (ctx) => {
    for (const event of events) {
      const casaId = event.extendedProperties?.private?.[CASA_ID_PROPERTY];
      const [known] = await ctx.tx
        .select()
        .from(boardCalendarEvent)
        .where(
          casaId
            ? eq(boardCalendarEvent.id, casaId)
            : eq(boardCalendarEvent.googleEventId, event.id),
        )
        .for("update");
      if (known?.origin !== "CASA") {
        await applyGoogleEvent(ctx, known, event, now);
      } else if (await reassertOwnEvent(ctx, known, event)) {
        queued += 1;
      }
    }
    if (full && complete) {
      await cancelMissingEvents(ctx, window, new Set(events.map((event) => event.id)), now);
    }
  });
  await saveSyncState({ lastPulledAt: now, lastError: "" });
  return { read: events.length, queued };
}

async function readSyncState() {
  const [state] = await getDb()
    .select()
    .from(boardCalendarSync)
    .where(eq(boardCalendarSync.id, SYNC_ID));
  return state;
}

async function saveSyncState(values: { lastPulledAt?: Date | null; lastError: string }) {
  await getDb()
    .insert(boardCalendarSync)
    .values({ id: SYNC_ID, ...values })
    .onConflictDoUpdate({ target: boardCalendarSync.id, set: values });
}

export function createBoardEventAs(actor: Actor, input: BoardEventInput): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => createBoardEvent(ctx, input));
}

export function updateBoardEventAs(
  actor: Actor,
  id: string,
  input: BoardEventInput,
): Promise<void> {
  return runCommand(actor, (ctx) => updateBoardEvent(ctx, id, input));
}

export function cancelBoardEventAs(actor: Actor, id: string): Promise<void> {
  return runCommand(actor, (ctx) => cancelBoardEvent(ctx, id));
}
