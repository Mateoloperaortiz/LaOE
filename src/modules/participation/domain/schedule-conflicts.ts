import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireFound, requireRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { getMacroeventEdition, isMacroeventSlug } from "@/modules/events";
import {
  getBoardEvent,
  getPeopleByIds,
  isOperative,
  listBoardEventsBetween,
  listMyCommitteeCapabilities,
  listMyMacroeventSeats,
  listScopeDirectorIds,
  lockMembershipCycles,
  notifyApproval,
  requireApprovalAuthority,
  seatDeciders,
  seatsDecidedBy,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { APP_TIME_ZONE, addDays, atHourIn, calendarOverlap } from "@/shared/lib/dates-pure";
import { DomainError } from "@/shared/lib/errors";
import { sha256Hex } from "@/shared/lib/sha256";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { occasion, scheduleConflict } from "../schema";

const coordinationPath = "/app/coordinacion";
type Seat = "VP_ADMIN" | "VP_GH";
/** Una actividad de un cruce: una ocasión (`o:`) o una reunión de la Junta (`j:`). */
type ConflictRef = `o:${string}` | `j:${string}`;
type Activity = {
  ref: ConflictRef;
  title: string;
  startsAt: Date;
  endsAt: Date;
  group: string | null;
  macroevent: string | null;
};
async function scopeFor(personId: string, exec: Executor, now: Date) {
  const [term, operative] = await Promise.all([
    getCurrentTerm(now, exec),
    isOperative(personId, exec),
  ]);
  if (!term || !operative)
    return { termId: null, board: false, seats: [] as Seat[], groups: new Set<string>() };
  const [committees, macroeventSeats, seats] = await Promise.all([
    listMyCommitteeCapabilities(personId, term.id, exec),
    listMyMacroeventSeats(personId, term.id, exec),
    seatsDecidedBy(personId, term.id, exec),
  ]);
  return {
    termId: term.id,
    board: seats.length > 0,
    seats: seats.flatMap(({ seat }) => (seat === "VP_ADMIN" || seat === "VP_GH" ? [seat] : [])),
    groups: new Set([
      ...committees.map((r) => `c:${r.committee.id}`),
      ...macroeventSeats.map((r) => `m:${r.editionId}`),
    ]),
  };
}

type Scope = Awaited<ReturnType<typeof scopeFor>>;

const isInvolved = (scope: Scope, group: string | null) =>
  scope.board || (group !== null && scope.groups.has(group));

/** De qué macroevento es cada edición; las que no son de uno quedan en `null`. */
async function macroeventsOf(editionIds: (string | null)[], exec: Executor) {
  return new Map(
    await Promise.all(
      uniqueIds(editionIds).map(async (id) => {
        const slug = (await getMacroeventEdition(id, exec))?.eventSlug;
        return [id, slug && isMacroeventSlug(slug) ? slug : null] as const;
      }),
    ),
  );
}

async function listActivities(
  from: Date,
  to: Date,
  scope: Scope,
  exec: Executor,
): Promise<Activity[]> {
  const [rows, meetings] = await Promise.all([
    exec
      .select({
        id: occasion.id,
        title: occasion.title,
        startsAt: occasion.startsAt,
        endsAt: occasion.endsAt,
        committee: occasion.committeeId,
        edition: occasion.editionId,
        status: occasion.status,
      })
      .from(occasion)
      .where(
        and(
          ne(occasion.status, "CANCELLED"),
          lt(occasion.startsAt, to),
          or(gte(occasion.startsAt, from), gt(occasion.endsAt, from)),
        ),
      )
      .orderBy(asc(occasion.startsAt)),
    scope.board ? listBoardEventsBetween(from, to, exec) : [],
  ]);
  const macroevents = await macroeventsOf(
    rows.map((row) => row.edition),
    exec,
  );
  const items: Activity[] = [];
  for (const row of rows) {
    const macroevent = row.edition ? (macroevents.get(row.edition) ?? null) : null;
    const committee = row.committee ? `c:${row.committee}` : null;
    // Un borrador solo lo ven la Junta y su comité; el de un macroevento cuenta para todos.
    if (row.status === "DRAFT" && !macroevent && !isInvolved(scope, committee)) continue;
    items.push({
      ref: `o:${row.id}`,
      title: row.title,
      startsAt: row.startsAt,
      endsAt: row.endsAt ?? row.startsAt,
      group: row.edition ? `m:${row.edition}` : committee,
      macroevent,
    });
  }
  for (const { id, title, startsAt, endsAt, allDay } of meetings) {
    if (!allDay)
      items.push({ ref: `j:${id}`, title, startsAt, endsAt, group: null, macroevent: null });
  }
  return items.sort((a, b) => +a.startsAt - +b.startsAt || a.ref.localeCompare(b.ref));
}

function conflictPair(a: Activity, b: Activity, endsAt: Date) {
  const [first, second] = a.ref < b.ref ? [a, b] : [b, a];
  const signature = [first, second].map((r) => [
    r.ref,
    r.startsAt.toISOString(),
    r.endsAt.toISOString(),
  ]);
  const seat: Seat =
    first.macroevent && second.macroevent && first.macroevent !== second.macroevent
      ? "VP_GH"
      : "VP_ADMIN";
  const withBoard = first.ref.startsWith("j:") || second.ref.startsWith("j:");
  return {
    pairKey: sha256Hex(JSON.stringify(signature)),
    firstRef: first.ref,
    secondRef: second.ref,
    firstTitle: first.title,
    secondTitle: second.title,
    // Cada posición identifica a la dirección involucrada. Las reuniones de la Junta son privadas.
    scopeKeys: withBoard ? [] : [first.group ?? "public", second.group ?? "public"],
    seat,
    startsAt: b.startsAt,
    endsAt,
  };
}

type ConflictPair = ReturnType<typeof conflictPair>;

async function pairsFor(
  scope: Scope,
  day: string,
  exec: Executor,
  now: Date,
): Promise<ConflictPair[]> {
  if (!scope.board && !scope.groups.size) return [];
  const from = atHourIn(APP_TIME_ZONE, z.iso.date().parse(day), 0);
  const items = await listActivities(
    from,
    atHourIn(APP_TIME_ZONE, addDays(day, 7), 0),
    scope,
    exec,
  );
  const pairs: ConflictPair[] = [];
  for (const [index, a] of items.entries()) {
    for (const b of items.slice(index + 1)) {
      if (!calendarOverlap(a, b)) break;
      const endsAt = new Date(Math.min(+a.endsAt, +b.endsAt));
      if (endsAt >= now && (isInvolved(scope, a.group) || isInvolved(scope, b.group))) {
        pairs.push(conflictPair(a, b, endsAt));
      }
    }
  }
  return pairs;
}

function visibleTitles(
  row: { scopeKeys: string[]; firstTitle: string; secondTitle: string },
  scope: Scope,
) {
  function titleFor(title: string, group: string | undefined) {
    return group?.startsWith("c:") && !scope.board && !scope.groups.has(group)
      ? tList("T-5195")[12]
      : title;
  }
  return {
    firstTitle: titleFor(row.firstTitle, row.scopeKeys[0]),
    secondTitle: titleFor(row.secondTitle, row.scopeKeys[1]),
  };
}

export async function weeklyScheduleConflicts(personId: string, day: string) {
  const now = new Date();
  const exec = getDb();
  const scope = await scopeFor(personId, exec, now);
  return (await pairsFor(scope, day, exec, now)).map((row) => ({
    ...row,
    ...visibleTitles(row, scope),
  }));
}

export type ScheduleConflictView = Awaited<ReturnType<typeof weeklyScheduleConflicts>>[number];

type ConflictRow = typeof scheduleConflict.$inferSelect;

/** El intervalo vigente de una actividad del cruce, o `null` si se canceló o se quitó. */
async function intervalOf(ref: string, exec: Executor) {
  const id = ref.slice(2);
  if (ref.startsWith("o:")) {
    const [row] = await exec
      .select({ startsAt: occasion.startsAt, endsAt: occasion.endsAt, status: occasion.status })
      .from(occasion)
      .where(eq(occasion.id, id));
    return row && row.status !== "CANCELLED"
      ? { startsAt: row.startsAt, endsAt: row.endsAt ?? row.startsAt }
      : null;
  }
  if (ref.startsWith("j:")) {
    const row = await getBoardEvent(id, exec);
    return row && !row.cancelledAt && !row.allDay
      ? { startsAt: row.startsAt, endsAt: row.endsAt }
      : null;
  }
  return null;
}

/**
 * Avisa a quien reportó el cruce y a las direcciones de las dos actividades, salvo a quien hizo el
 * cambio (ADR-206). Una reunión de la Junta no tiene dirección de comité.
 */
async function notifyInvolved(
  ctx: CommandContext,
  row: ConflictRow,
  notice: { title: string; body: string; dedupeKey: string },
  now: Date,
) {
  const term = await getCurrentTerm(now, ctx.tx);
  const recipients = new Set([
    row.requesterId,
    ...(term ? await listScopeDirectorIds(term.id, row.scopeKeys, ctx.tx) : []),
  ]);
  if (ctx.actor.personId) recipients.delete(ctx.actor.personId);
  await notifyApproval(ctx, [...recipients], { ...notice, url: `${coordinationPath}#${row.id}` });
}

/**
 * Vuelve a mirar los cruces pendientes de una actividad que cambió de hora o se canceló, en la
 * transacción del cambio. Los que ya no se cruzan se cierran solos y avisan.
 */
export async function settleScheduleConflicts(
  ctx: CommandContext,
  ref: ConflictRef,
  now = new Date(),
) {
  const pending = await ctx.tx
    .select()
    .from(scheduleConflict)
    .where(
      and(
        isNull(scheduleConflict.resolvedAt),
        or(eq(scheduleConflict.firstRef, ref), eq(scheduleConflict.secondRef, ref)),
      ),
    )
    .for("update");
  const [, closedText, closedTitle] = tList("T-5210");
  for (const row of pending) {
    const first = await intervalOf(row.firstRef, ctx.tx);
    const second = await intervalOf(row.secondRef, ctx.tx);
    if (first && second && calendarOverlap(first, second)) continue;
    await ctx.tx
      .update(scheduleConflict)
      .set({ resolvedAt: now })
      .where(eq(scheduleConflict.id, row.id));
    await ctx.audit({
      action: "schedule.conflict-closed",
      entityType: "schedule_conflict",
      entityId: row.id,
      after: { first: row.firstRef, second: row.secondRef },
    });
    await notifyInvolved(
      ctx,
      row,
      { title: closedTitle, body: closedText, dedupeKey: `cruce-cerrado:${row.id}` },
      now,
    );
  }
}

export function settleScheduleConflictsAs(actor: Actor, ref: ConflictRef, now = new Date()) {
  return runCommand(actor, (ctx) => settleScheduleConflicts(ctx, ref, now));
}

/** Manda el cruce a la Mesa de quien lo decide. */
async function notifyDeciders(
  ctx: CommandContext,
  pair: ConflictPair,
  conflictId: string,
  termId: string,
  dedupeKey: string,
) {
  await notifyApproval(ctx, await seatDeciders(pair.seat, termId, ctx.tx), {
    title: tList("T-5201")[0],
    body: `${pair.firstTitle} · ${pair.secondTitle}`,
    url: `${coordinationPath}#${conflictId}`,
    dedupeKey,
  });
}

async function conflictIdByKey(exec: Executor, pairKey: string): Promise<string | undefined> {
  const [row] = await exec
    .select({ id: scheduleConflict.id })
    .from(scheduleConflict)
    .where(eq(scheduleConflict.pairKey, pairKey));
  return row?.id;
}

export function reportConflictAs(
  actor: Actor,
  raw: { day: string; pairKey: string; attempts: string },
) {
  const now = new Date();
  const input = z
    .object({
      day: z.iso.date(),
      pairKey: z.string().length(64),
      attempts: z.string().trim().min(3).max(2000),
    })
    .parse(raw);
  return runCommand(actor, async (ctx) => {
    if (!actor.personId) throw new DomainError(t("T-5198"));
    await lockMembershipCycles(ctx.tx, [actor.personId]);
    const scope = await scopeFor(actor.personId, ctx.tx, now);
    const pair = (await pairsFor(scope, input.day, ctx.tx, now)).find(
      (r) => r.pairKey === input.pairKey,
    );
    if (!pair || !scope.termId) throw new DomainError(t("T-5198"));
    const reportedId = await conflictIdByKey(ctx.tx, pair.pairKey);
    if (reportedId) return reportedId;
    const values = {
      ...pair,
      requesterId: actor.personId,
      attempts: input.attempts,
      requestedAt: now,
    };
    // El mismo par con otros intervalos reemplaza el pendiente: no nace un duplicado.
    const [pending] = await ctx.tx
      .select()
      .from(scheduleConflict)
      .where(
        and(
          eq(scheduleConflict.firstRef, pair.firstRef),
          eq(scheduleConflict.secondRef, pair.secondRef),
          isNull(scheduleConflict.resolvedAt),
        ),
      )
      .for("update");
    if (pending) {
      if (pending.pairKey === pair.pairKey) return pending.id;
      await ctx.tx.update(scheduleConflict).set(values).where(eq(scheduleConflict.id, pending.id));
      await ctx.audit({
        action: "schedule.conflict-replaced",
        entityType: "schedule_conflict",
        entityId: pending.id,
        before: { pairKey: pending.pairKey, startsAt: pending.startsAt, endsAt: pending.endsAt },
        after: { pairKey: pair.pairKey, startsAt: pair.startsAt, endsAt: pair.endsAt },
      });
      const dedupeKey = `cruce-enviado:${pending.id}:${pair.pairKey.slice(0, 16)}`;
      await notifyDeciders(ctx, pair, pending.id, scope.termId, dedupeKey);
      return pending.id;
    }
    const [row] = await ctx.tx
      .insert(scheduleConflict)
      .values(values)
      .onConflictDoNothing({ target: scheduleConflict.pairKey })
      .returning({ id: scheduleConflict.id });
    if (!row) {
      return requireFound(await conflictIdByKey(ctx.tx, pair.pairKey), t("T-5198"));
    }
    await ctx.audit({
      action: "schedule.conflict-reported",
      entityType: "schedule_conflict",
      entityId: row.id,
      after: { first: pair.firstRef, second: pair.secondRef, seat: pair.seat },
    });
    await notifyDeciders(ctx, pair, row.id, scope.termId, `cruce-enviado:${row.id}`);
    return row.id;
  });
}

export function resolveConflictAs(actor: Actor, id: string, raw: string) {
  const now = new Date();
  const note = z.string().trim().min(3).max(2000).parse(raw);
  return runCommand(actor, async (ctx) => {
    const row = await requireRow(
      ctx.tx.select().from(scheduleConflict).where(eq(scheduleConflict.id, id)).for("update"),
    );
    const authority = await requireApprovalAuthority(ctx, row.seat, now);
    if (row.resolvedAt) {
      if (row.resolvedById === actor.personId && row.resolution === note) return;
      throw new DomainError(t("T-5169"));
    }
    await ctx.tx
      .update(scheduleConflict)
      .set({
        resolvedAt: now,
        resolvedAs: authority,
        resolvedById: actor.personId,
        resolution: note,
      })
      .where(eq(scheduleConflict.id, id));
    await ctx.audit({
      action: "schedule.conflict-resolved",
      entityType: "schedule_conflict",
      entityId: id,
      after: { seat: row.seat, as: authority, resolution: note },
    });
    await notifyInvolved(
      ctx,
      row,
      { title: tList("T-5201")[1], body: note, dedupeKey: `cruce-resuelto:${id}` },
      now,
    );
  });
}

export async function reportedConflictsFor(
  personId: string,
  { pendingOnly = false } = {},
  now = new Date(),
) {
  const exec = getDb();
  const scope = await scopeFor(personId, exec, now);
  const groups = [...scope.groups];
  const involved = groups.length
    ? sql`${scheduleConflict.scopeKeys} ?| array[${sql.join(
        groups.map((g) => sql`${g}`),
        sql`, `,
      )}]::text[]`
    : undefined;
  const mine = scope.seats.length ? inArray(scheduleConflict.seat, scope.seats) : undefined;
  if (pendingOnly && !mine) return [];
  const rows = await exec
    .select()
    .from(scheduleConflict)
    .where(
      and(
        pendingOnly ? mine : or(eq(scheduleConflict.requesterId, personId), mine, involved),
        pendingOnly ? isNull(scheduleConflict.resolvedAt) : undefined,
      ),
    )
    .orderBy(desc(scheduleConflict.requestedAt));
  const people = await getPeopleByIds(rows.flatMap((r) => [r.requesterId, r.resolvedById]));
  return rows.map((r) => ({
    ...r,
    ...visibleTitles(r, scope),
    canResolve: scope.seats.includes(r.seat),
    requesterName: people.get(r.requesterId)?.fullName,
    resolvedByName: people.get(r.resolvedById ?? "")?.fullName,
  }));
}

export type ReportedConflictView = Awaited<ReturnType<typeof reportedConflictsFor>>[number];
