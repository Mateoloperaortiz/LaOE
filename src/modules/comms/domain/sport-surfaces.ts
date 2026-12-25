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
type Device = typeof device.$inferSelect;
type Snapshot = Awaited<ReturnType<typeof getSportMatchDelivery>>;
type Owner = { personId: string; sessionId: string };

function unavailable() {
  return new DomainError(t("T-5236"));
}

/** La sesión que recibió esta clave de ActivityKit, mientras siga vigente. */
async function findOwnerByKey(matchId: string, key: string): Promise<Owner | undefined> {
  const [owner] = await getDb()
    .select({ personId: device.personId, sessionId: device.sessionId })
    .from(device)
    .innerJoin(validity, eq(validity.deviceId, device.id))
    .where(
      and(
        eq(device.matchId, matchId),
        eq(device.registrationKey, key),
        gt(validity.expiresAt, new Date()),
      ),
    );
  return owner;
}

/** `current` es el dispositivo que ya tiene la sesión; `holder`, el que ya tiene ese token. */
function mayRegister(
  input: Input,
  owner: Owner,
  match: Snapshot["match"],
  current: Device | undefined,
  holder: Device | undefined,
): boolean {
  const key = input.kind === "ios-update" ? input.registrationKey : undefined;
  if (key && current?.registrationKey !== key) return false;
  if (holder && holder.personId !== owner.personId) return false;
  if (!match) return current !== undefined && input.kind === "ios-update";
  return match.status !== "final" || current !== undefined;
}

async function saveDevice(
  ctx: CommandContext,
  input: Input,
  owner: Owner,
  match: Snapshot["match"],
): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`sport-token:${owner.personId}:${input.matchId}`},0))`,
  );
  const rows = await ctx.tx
    .select()
    .from(device)
    .where(
      and(
        eq(device.matchId, input.matchId),
        or(eq(device.sessionId, owner.sessionId), eq(device.token, input.token)),
      ),
    )
    .for("update");
  const current = rows.find((row) => row.sessionId === owner.sessionId);
  const holder = rows.find((row) => row.token === input.token);
  if (!mayRegister(input, owner, match, current, holder)) throw unavailable();
  if (current?.kind === "ios-update" && input.kind === "ios-start") return;
  if (current?.token === input.token && current.kind === input.kind) return;
  if (holder && holder.sessionId !== owner.sessionId)
    await ctx.tx.delete(device).where(eq(device.id, holder.id));
  const newKey = input.kind === "ios-start" ? randomBytes(32).toString("base64url") : null;
  const fields = {
    token: input.token,
    kind: input.kind,
    registrationKey: current?.registrationKey ?? newKey,
    deliveredVersion: current?.kind === input.kind ? current.deliveredVersion : -1,
  };
  const [saved] = current
    ? await ctx.tx
        .update(device)
        .set(fields)
        .where(eq(device.id, current.id))
        .returning({ id: device.id })
    : await ctx.tx
        .insert(device)
        .values({
          ...fields,
          personId: owner.personId,
          sessionId: owner.sessionId,
          matchId: input.matchId,
        })
        .returning({ id: device.id });
  if (saved)
    await ctx.emit(eventOf(sportSurfaceRegistered, { matchId: input.matchId, deviceId: saved.id }));
}

/** La clave que recibe ActivityKit solo puede registrar el token de actualización de esa actividad. */
export async function registerSportSurface(actor: (Actor & Owner) | null, input: Input) {
  const key = input.kind === "ios-update" ? input.registrationKey : undefined;
  const owner = key ? await findOwnerByKey(input.matchId, key) : actor;
  if (!owner) throw unavailable();
  const { match, followerIds } = await getSportMatchDelivery(input.matchId);
  if (!followerIds.includes(owner.personId)) throw unavailable();
  try {
    await runCommand(actor ?? SYSTEM_ACTOR, (ctx) => saveDevice(ctx, input, owner, match));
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

/** Si a este dispositivo le toca esta versión del marcador. */
function awaitsVersion(row: Device, status: string, version: number): boolean {
  if (version <= row.deliveredVersion) return false;
  const started = row.deliveredVersion >= 0;
  // El token de inicio solo acepta un start. El teléfono entrega su token de actividad tras despertar.
  if (row.kind === "ios-start") return status === "live" && !started;
  // Un resultado cargado después del encuentro no abre una transmisión en Android.
  if (row.kind === "android") return status === "live" || started;
  return true;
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
    if (status === "scheduled" || !awaitsVersion(row, status, version)) return;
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
    if (!outcome.ok && !outcome.gone)
      throw new Error("No se pudo entregar el marcador al dispositivo");
    if (!outcome.ok || status !== "live") {
      await tx.delete(device).where(eq(device.id, id));
      return;
    }
    await tx
      .update(device)
      .set({ deliveredVersion: version, pushedAt: new Date(timestamp * 1000) })
      .where(eq(device.id, id));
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
