import { and, asc, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand, type Tx } from "@/db/tx";
import {
  type BoardDecision,
  currentSeatAuthority,
  getPeopleByIds,
  listLogisticsSources,
  notifyApproval,
  notifySeat,
  readBoardDecision,
  requireApprovalAuthority,
  resolveLogisticsSource,
  type SeatAuthority,
} from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { inventorySpace, spaceBooking, spaceBookingRelease } from "../schema";
import { idInput, lockActors, repeatsDecision } from "./access";
import { INVENTORY_SOURCE_KINDS } from "./types";

const path = "/app/coordinacion";
/** Cómo se liberó una solicitud, en el orden de su etiqueta (T-5206). */
export const SPACE_BOOKING_RELEASES = spaceBookingRelease.enumValues;
/** Una solicitud liberada conserva su historia, pero ya no ocupa la franja ni espera decisión. */
const unreleased = isNull(spaceBooking.release);
type Booking = typeof spaceBooking.$inferSelect;

/** Por qué no se retira, cancela o revoca una solicitud de espacio. */
const [stale, onlyRequester, ended, revokeNoteRequired] = tList("T-5209");

const bookingInput = z.object({
  id: z.cuid2(),
  spaceId: z.cuid2(),
  sourceKind: z.enum(INVENTORY_SOURCE_KINDS),
  sourceId: idInput,
  startsAt: z.date(),
  endsAt: z.date(),
  purpose: z.string().trim().min(3).max(1000),
});

export function addSpaceAs(actor: Actor, rawName: string) {
  const name = z.string().trim().min(2).max(120).parse(rawName).replace(/\s+/g, " ");
  if (/\bvallas?\b/iu.test(name)) throw new DomainError(t("T-5200"));
  return runCommand(actor, async (ctx) => {
    await requireApprovalAuthority(ctx, "VP_ADMIN", new Date());
    const [added] = await ctx.tx
      .insert(inventorySpace)
      .values({ name })
      .onConflictDoNothing()
      .returning();
    if (added) {
      await ctx.audit({
        action: "inventory.space-added",
        entityType: "inventory_space",
        entityId: added.id,
        after: { name },
      });
      return added.id;
    }
    const existing = await requireRow(
      ctx.tx
        .select()
        .from(inventorySpace)
        .where(sql`lower(${inventorySpace.name}) = lower(${name})`),
      t("T-5200"),
    );
    return existing.id;
  });
}

export function setSpaceActiveAs(actor: Actor, id: string, active: boolean) {
  return runCommand(actor, async (ctx) => {
    await requireApprovalAuthority(ctx, "VP_ADMIN", new Date());
    const row = await lockSpace(ctx.tx, id);
    if (Boolean(row.active) === active) return;
    await ctx.tx
      .update(inventorySpace)
      .set({ active: active ? 1 : 0 })
      .where(eq(inventorySpace.id, id));
    await ctx.audit({
      action: "inventory.space-availability",
      entityType: "inventory_space",
      entityId: id,
      after: { active },
    });
  });
}

export function requestSpaceAs(actor: Actor, raw: z.input<typeof bookingInput>, now = new Date()) {
  const input = bookingInput.parse(raw);
  return runCommand(actor, async (ctx) => {
    const personId = await lockActors(ctx.tx, actor);
    const [space] = await ctx.tx
      .select()
      .from(inventorySpace)
      .where(eq(inventorySpace.id, input.spaceId))
      .for("update");
    const [prior] = await ctx.tx.select().from(spaceBooking).where(eq(spaceBooking.id, input.id));
    if (prior) {
      if (
        prior.requesterId !== personId ||
        prior.spaceId !== input.spaceId ||
        prior.sourceKind !== input.sourceKind ||
        prior.sourceId !== input.sourceId ||
        prior.purpose !== input.purpose ||
        +prior.startsAt !== +input.startsAt ||
        +prior.endsAt !== +input.endsAt
      )
        throw new DomainError(t("T-5169"));
      return prior.id;
    }
    if (!space?.active) throw new DomainError(t("T-5200"));
    if (input.startsAt < now || input.startsAt >= input.endsAt) throw new DomainError(t("T-4201"));
    const source = await resolveLogisticsSource(
      { kind: input.sourceKind, id: input.sourceId },
      ctx.tx,
      now,
    );
    if (!source?.live || source.personId !== personId) throw new DomainError(t("T-4206"));
    await ctx.tx
      .insert(spaceBooking)
      .values({ ...input, requesterId: personId, scopeLabel: source.label, requestedAt: now });
    await ctx.audit({
      action: "inventory.space-requested",
      entityType: "space_booking",
      entityId: input.id,
      after: { spaceId: space.id, sourceId: source.id },
    });
    // El aviso va a la junta vigente al pedir, aunque la edición sea de otro semestre.
    await notifySeat(ctx, "VP_ADMIN", now, {
      title: tList("T-5201")[2],
      body: space.name,
      url: `${path}#${input.id}`,
      dedupeKey: `espacio-pedido:${input.id}`,
    });
    return input.id;
  });
}

async function lockBooking(tx: Tx, id: string): Promise<Booking> {
  return requireRow(tx.select().from(spaceBooking).where(eq(spaceBooking.id, id)).for("update"));
}

/** Quien decide o libera toma primero la solicitud y después su espacio. */
async function lockSpace(tx: Tx, id: string) {
  return requireRow(
    tx.select().from(inventorySpace).where(eq(inventorySpace.id, id)).for("update"),
    t("T-5200"),
  );
}

export function decideSpaceAs(actor: Actor, id: string, raw: BoardDecision, now = new Date()) {
  const input = readBoardDecision(raw);
  return runCommand(actor, async (ctx) => {
    const as = await requireApprovalAuthority(ctx, "VP_ADMIN", now);
    const row = await lockBooking(ctx.tx, id);
    if (row.status !== "PENDING") {
      if (repeatsDecision(row, actor, input)) return;
      throw new DomainError(t("T-5169"));
    }
    if (row.release) throw new DomainError(stale);
    // Todas las decisiones del mismo espacio comparten este bloqueo, incluso si las piden direcciones distintas.
    const space = await lockSpace(ctx.tx, row.spaceId);
    if (input.decision === "APPROVED") {
      if (!space.active || row.endsAt <= now) throw new DomainError(t("T-5200"));
      const [busy] = await ctx.tx
        .select({ id: spaceBooking.id })
        .from(spaceBooking)
        .where(
          and(
            eq(spaceBooking.spaceId, row.spaceId),
            eq(spaceBooking.status, "APPROVED"),
            unreleased,
            lt(spaceBooking.startsAt, row.endsAt),
            gt(spaceBooking.endsAt, row.startsAt),
          ),
        )
        .limit(1);
      if (busy) throw new DomainError(t("T-5199"));
    }
    await ctx.tx
      .update(spaceBooking)
      .set({
        status: input.decision,
        decidedById: actor.personId,
        decidedAt: now,
        decidedAs: as,
        decisionNote: input.note,
      })
      .where(eq(spaceBooking.id, id));
    await ctx.audit({
      action: "inventory.space-decided",
      entityType: "space_booking",
      entityId: id,
      after: { ...input, as },
    });
    await notifyApproval(ctx, [row.requesterId], {
      title: tList("T-5201")[3],
      body: space.name,
      url: `${path}#${id}`,
      dedupeKey: `espacio-decidido:${id}`,
    });
  });
}

async function release(
  ctx: CommandContext,
  row: Booking,
  change: {
    kind: (typeof SPACE_BOOKING_RELEASES)[number];
    as: SeatAuthority | null;
    note: string | null;
    now: Date;
  },
) {
  const space = await lockSpace(ctx.tx, row.spaceId);
  const after = {
    release: change.kind,
    releasedById: ctx.actor.personId,
    releasedAs: change.as,
    releasedAt: change.now,
    releaseNote: change.note,
  };
  await ctx.tx.update(spaceBooking).set(after).where(eq(spaceBooking.id, row.id));
  await ctx.audit({
    action: "inventory.space-released",
    entityType: "space_booking",
    entityId: row.id,
    before: { status: row.status },
    after,
  });
  const [WITHDRAWN, CANCELLED, REVOKED] = tList("T-5208");
  const notice = {
    title: { WITHDRAWN, CANCELLED, REVOKED }[change.kind],
    body: change.note ? `${space.name} · ${change.note}` : space.name,
    url: `${path}#${row.id}`,
    dedupeKey: `espacio-liberado:${row.id}`,
  };
  // La otra parte recibe el aviso: quien decide, si quien pidió se retira; quien pidió, si se revoca.
  if (change.kind === "REVOKED") await notifyApproval(ctx, [row.requesterId], notice);
  else await notifySeat(ctx, "VP_ADMIN", change.now, notice);
}

/**
 * Quien pidió el espacio, con su cargo de Logística vigente en ese ámbito, retira la solicitud
 * pendiente o cancela la aprobada mientras la franja no termine (ADR-206). Repetirlo no cambia nada.
 */
function releaseAsRequester(actor: Actor, id: string, kind: "WITHDRAWN" | "CANCELLED", now: Date) {
  return runCommand(actor, async (ctx) => {
    const personId = await lockActors(ctx.tx, actor);
    const row = await lockBooking(ctx.tx, id);
    if (row.requesterId !== personId) throw new DomainError(onlyRequester);
    if (row.release) {
      if (row.release === kind && row.releasedById === personId) return;
      throw new DomainError(stale);
    }
    if (row.status !== (kind === "WITHDRAWN" ? "PENDING" : "APPROVED"))
      throw new DomainError(stale);
    if (kind === "CANCELLED" && row.endsAt <= now) throw new DomainError(ended);
    const source = await resolveLogisticsSource(
      { kind: row.sourceKind, id: row.sourceId },
      ctx.tx,
      now,
    );
    if (!source?.live || source.personId !== personId) throw new DomainError(onlyRequester);
    await release(ctx, row, { kind, as: null, note: null, now });
  });
}

export function withdrawSpaceAs(actor: Actor, id: string, now = new Date()) {
  return releaseAsRequester(actor, id, "WITHDRAWN", now);
}

export function cancelSpaceAs(actor: Actor, id: string, now = new Date()) {
  return releaseAsRequester(actor, id, "CANCELLED", now);
}

/** Quien decide por la VP Administrativa revoca una aprobada con su motivo; repetirlo no cambia nada. */
export function revokeSpaceAs(actor: Actor, id: string, rawNote: string, now = new Date()) {
  const note = z.string().trim().max(500).parse(rawNote);
  if (note.length < 2) throw new DomainError(revokeNoteRequired, "note");
  return runCommand(actor, async (ctx) => {
    const as = await requireApprovalAuthority(ctx, "VP_ADMIN", now);
    const row = await lockBooking(ctx.tx, id);
    if (row.release) {
      if (
        row.release === "REVOKED" &&
        row.releasedById === actor.personId &&
        row.releaseNote === note
      )
        return;
      throw new DomainError(stale);
    }
    if (row.status !== "APPROVED") throw new DomainError(stale);
    await release(ctx, row, { kind: "REVOKED", as, note, now });
  });
}

/**
 * Qué se puede hacer con una reserva: quien la pidió y quien maneja los espacios. El comando lo
 * vuelve a comprobar, y a quien la pidió le exige además su cargo de Logística vigente.
 */
function bookingActions(booking: Booking, personId: string, manages: boolean, now: Date) {
  const pending = !booking.release && booking.status === "PENDING";
  const approved = !booking.release && booking.status === "APPROVED";
  const own = booking.requesterId === personId;
  return {
    withdraw: own && pending,
    cancel: own && approved && booking.endsAt > now,
    revoke: manages && approved,
    decide: manages && pending,
  };
}

export async function spaceBookingsFor(personId: string, { pendingOnly = false } = {}) {
  const manager = await currentSeatAuthority(personId, "VP_ADMIN");
  const rows = await getDb()
    .select({ booking: spaceBooking, name: inventorySpace.name })
    .from(spaceBooking)
    .innerJoin(inventorySpace, eq(spaceBooking.spaceId, inventorySpace.id))
    .where(
      and(
        manager ? undefined : eq(spaceBooking.requesterId, personId),
        pendingOnly ? and(eq(spaceBooking.status, "PENDING"), unreleased) : undefined,
      ),
    )
    .orderBy(desc(spaceBooking.requestedAt));
  const people = await getPeopleByIds(
    rows.flatMap(({ booking: r }) => [r.requesterId, r.decidedById, r.releasedById]),
  );
  const now = new Date();
  return rows.map(({ booking: r, name }) => ({
    ...r,
    can: bookingActions(r, personId, manager !== null, now),
    name,
    requesterName: people.get(r.requesterId)?.fullName,
    decidedByName: people.get(r.decidedById ?? "")?.fullName,
    releasedByName: people.get(r.releasedById ?? "")?.fullName,
  }));
}

export type SpaceBookingView = Awaited<ReturnType<typeof spaceBookingsFor>>[number];

export async function spaceCatalogFor(personId: string, from: Date, to: Date) {
  const [manager, sources] = await Promise.all([
    currentSeatAuthority(personId, "VP_ADMIN"),
    listLogisticsSources(personId),
  ]);
  if (!manager && sources.length === 0) return { manager, sources, spaces: [], booked: [] };
  const spaces = await getDb()
    .select()
    .from(inventorySpace)
    .where(manager ? undefined : eq(inventorySpace.active, 1))
    .orderBy(asc(inventorySpace.name));
  const booked = await getDb()
    .select({
      id: spaceBooking.id,
      name: inventorySpace.name,
      startsAt: spaceBooking.startsAt,
      endsAt: spaceBooking.endsAt,
    })
    .from(spaceBooking)
    .innerJoin(inventorySpace, eq(spaceBooking.spaceId, inventorySpace.id))
    .where(
      and(
        eq(spaceBooking.status, "APPROVED"),
        unreleased,
        lt(spaceBooking.startsAt, to),
        gt(spaceBooking.endsAt, from),
      ),
    )
    .orderBy(asc(spaceBooking.startsAt), asc(inventorySpace.name));
  return { manager, sources, spaces, booked };
}

export type SpaceCatalogView = Awaited<ReturnType<typeof spaceCatalogFor>>;
