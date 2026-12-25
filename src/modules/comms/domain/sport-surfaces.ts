import { randomBytes } from "node:crypto";
import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import { type Actor, type CommandContext, runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { sportSurfaceRegistered } from "@/domain-events/comms";
import { eventOf } from "@/domain-events/define";
import { getSportMatchDelivery } from "@/modules/participation";
import { sendSportPush } from "@/shared/adapters/native-push";
import { t } from "@/shared/copy";
import { errorCode } from "@/shared/lib/error-sanitizer";
import { DomainError } from "@/shared/lib/errors";
import { sportSurfaceState } from "@/shared/sport-surface";
import { sportSurfaceDevice as device, sportSurfaceValidity as validity } from "../schema";

const matchId = z.string().regex(/^[a-z0-9]{1,64}$/);
const appleToken = z
  .string()
  .min(32)
  .max(512)
  .regex(/^(?:[a-f\d]{2})+$/i)
  .transform((v) => v.toLowerCase());
export const sportDeviceInput = z.discriminatedUnion("kind", [
  z.object({ matchId, kind: z.literal("ios-start"), token: appleToken }).strict(),
  z
    .object({
      matchId,
      kind: z.literal("ios-update"),
      token: appleToken,
      registrationKey: z
        .string()
        .regex(/^[A-Za-z0-9_-]{43}$/)
        .optional(),
    })
    .strict(),
  z
    .object({
      matchId,
      kind: z.literal("android"),
      token: z
        .string()
        .min(16)
        .max(2048)
        .regex(/^[A-Za-z0-9_.:-]+$/),
    })
    .strict(),
]);
type Input = z.infer<typeof sportDeviceInput>;

function unavailable() {
  return new DomainError(t("T-5236"));
}
async function catchUp(ctx: CommandContext, id: string, matchId: string) {
  await ctx.emit(eventOf(sportSurfaceRegistered, { matchId, deviceId: id }));
}

/** La clave que recibe ActivityKit solo puede registrar el token de actualización de esa actividad. */
export async function registerSportSurface(
  actor: (Actor & { sessionId: string; personId: string }) | null,
  input: Input,
) {
  const key = input.kind === "ios-update" ? input.registrationKey : undefined;
  if (!actor && !key) throw unavailable();
  const db = getDb();
  const target = key
    ? (
        await db
          .select({ personId: device.personId, sessionId: device.sessionId })
          .from(device)
          .innerJoin(validity, eq(validity.deviceId, device.id))
          .where(
            and(
              eq(device.matchId, input.matchId),
              eq(device.registrationKey, key),
              gt(validity.expiresAt, new Date()),
            ),
          )
      )[0]
    : actor;
  if (!target) throw unavailable();
  const { match, followerIds } = await getSportMatchDelivery(input.matchId);
  if (!followerIds.includes(target.personId)) throw unavailable();
  try {
    await runCommand(actor ?? SYSTEM_ACTOR, async (ctx) => {
      await ctx.tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${"sport-token:" + target.personId + ":" + input.matchId},0))`,
      );
      const rows = await ctx.tx
        .select()
        .from(device)
        .where(
          and(
            eq(device.matchId, input.matchId),
            or(eq(device.sessionId, target.sessionId), eq(device.token, input.token)),
          ),
        )
        .for("update");
      const old = rows.find((r) => r.sessionId === target.sessionId);
      const existingToken = rows.find((r) => r.token === input.token);
      if (key && (!old || old.registrationKey !== key)) throw unavailable();
      if (existingToken && existingToken.personId !== target.personId) throw unavailable();
      if (!match && (!old || input.kind !== "ios-update")) throw unavailable();
      if (match?.status === "final" && !old) throw unavailable();
      if (old?.kind === "ios-update" && input.kind === "ios-start") return;
      if (old?.token === input.token && old.kind === input.kind) return;
      if (existingToken && existingToken.sessionId !== target.sessionId)
        await ctx.tx.delete(device).where(eq(device.id, existingToken.id));
      const fields = {
        token: input.token,
        kind: input.kind,
        registrationKey:
          input.kind === "ios-start"
            ? (old?.registrationKey ?? randomBytes(32).toString("base64url"))
            : (old?.registrationKey ?? null),
        deliveredVersion: old?.kind === input.kind ? old.deliveredVersion : -1,
      };
      const [saved] = old
        ? await ctx.tx
            .update(device)
            .set(fields)
            .where(eq(device.id, old.id))
            .returning({ id: device.id })
        : await ctx.tx
            .insert(device)
            .values({
              ...fields,
              personId: target.personId,
              sessionId: target.sessionId,
              matchId: input.matchId,
            })
            .returning({ id: device.id });
      if (saved) await catchUp(ctx, saved.id, input.matchId);
    });
  } catch (e) {
    if (isUniqueViolation(e) || (e instanceof Error && errorCode(e) === "23503"))
      throw unavailable();
    throw e;
  }
}

export async function removeSportSurface(sessionId: string, matchId: string) {
  await getDb()
    .delete(device)
    .where(and(eq(device.sessionId, sessionId), eq(device.matchId, matchId)));
}

type Snapshot = Awaited<ReturnType<typeof getSportMatchDelivery>>;
function display(match: Snapshot["match"], version: number) {
  return (
    (match && sportSurfaceState(match, t)) ?? {
      title: t("T-5225"),
      score: "",
      detail: t("T-5236"),
      version,
    }
  );
}

async function deliverTo(id: string, snapshot: Snapshot, now: Date) {
  const { match, followerIds } = snapshot;
  return getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(device).where(eq(device.id, id)).for("update");
    if (!row || !followerIds.includes(row.personId)) return;
    const [current] = await tx
      .select({ id: validity.deviceId })
      .from(validity)
      .where(and(eq(validity.deviceId, id), gt(validity.expiresAt, now)));
    if (!current) return;
    const status = match?.status ?? "ended";
    const version = match?.version ?? row.deliveredVersion + 1;
    if (status === "scheduled" || version <= row.deliveredVersion) return;
    // El token de inicio solo acepta un start. El teléfono entrega su token de actividad tras despertar.
    if (row.kind === "ios-start" && (status !== "live" || row.deliveredVersion >= 0)) return;
    // Un resultado cargado después del encuentro no abre una transmisión en Android.
    if (row.kind === "android" && status !== "live" && row.deliveredVersion < 0) return;
    const timestamp = Math.max(
      Math.floor(Date.now() / 1000),
      Math.floor((row.pushedAt?.getTime() ?? 0) / 1000) + 1,
    );
    const outcome = await sendSportPush(
      row,
      row.matchId,
      display(match, version),
      status,
      timestamp,
    );
    if (outcome.ok) {
      if (status !== "live") await tx.delete(device).where(eq(device.id, id));
      else
        await tx
          .update(device)
          .set({ deliveredVersion: version, pushedAt: new Date(timestamp * 1000) })
          .where(eq(device.id, id));
    } else if (outcome.gone) await tx.delete(device).where(eq(device.id, id));
    else throw new Error("No se pudo entregar el marcador al dispositivo");
  });
}

/** Se confirma cada dispositivo por separado; al reintentar se toma el marcador vigente. */
export async function deliverSportSurfaces(matchId: string, now: Date, deviceId?: string) {
  const snapshot = await getSportMatchDelivery(matchId);
  if (!snapshot.followerIds.length || snapshot.match?.status === "scheduled") return;
  const rows = await getDb()
    .select({ id: device.id })
    .from(device)
    .where(
      and(
        eq(device.matchId, matchId),
        inArray(device.personId, snapshot.followerIds),
        deviceId ? eq(device.id, deviceId) : undefined,
      ),
    );
  let failed = false;
  for (const row of rows) {
    try {
      await deliverTo(row.id, snapshot, now);
    } catch {
      failed = true;
    }
  }
  if (failed) throw new Error("Quedan dispositivos por actualizar para este partido");
}
