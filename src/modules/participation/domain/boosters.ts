import { and, desc, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import { requireFound, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext, Tx } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { boosterGranted } from "@/domain-events/participation";
import { getTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import {
  BOOSTER_KINDS,
  BOOSTER_STATES,
  type BoosterKind,
  type BoosterState,
  type CampaignPercent,
} from "../gamification-types";
import {
  achievement,
  badgeDefinition,
  boostCampaign,
  boosterItem,
  challenge,
  challengeParticipation,
  checkIn,
  occasion,
} from "../schema";
import { completeAttendanceCondition } from "./attendance-query";
import { campaignIsLive, listChallengesForMember, type MemberChallengeCard } from "./challenges";
import {
  audienceIncludes,
  boosterExpiresAt,
  boosterState,
  challengeState,
  isVoluntaryOccasion,
} from "./gamification-pure";
import type { GamificationSettings, MemberContext } from "./member-context";
import { listMemberAgenda } from "./occasions";

// Boosters personales y campañas de puntos (ADR-067): el booster nace de una insignia o de un
// otorgamiento manual, vence al terminar el término y se apunta a un reto o a una ocasión
// voluntaria con puntos. La campaña la crea GH por objetivo; si varias coinciden gana la mayor.

export type BoosterRow = typeof boosterItem.$inferSelect;
type BoostCampaignRow = typeof boostCampaign.$inferSelect;

interface BoosterTargetView {
  kind: "CHALLENGE" | "OCCASION";
  id: string;
  title: string;
  href: string;
}

type BoosterOrigin = { kind: "ACHIEVEMENT"; label: string } | { kind: "MANUAL"; reason: string };

export interface BoosterView {
  id: string;
  kind: BoosterKind;
  state: BoosterState;
  expiresAt: Date;
  target: BoosterTargetView | null;
  origin: BoosterOrigin | null;
}

export function boosterName(kind: BoosterKind): string {
  return tLabels("T-2451", BOOSTER_KINDS)[kind] ?? kind;
}

/** Las opciones para elegir un booster: ninguno, o cada uno con su vencimiento. */
export function boosterOptions(boosters: readonly BoosterView[]) {
  const [none, option] = tList("T-2578");
  return [
    { value: "", label: none },
    ...boosters.map(({ id, kind, expiresAt }) => ({
      value: id,
      label: option
        .replace("{booster}", boosterName(kind))
        .replace("{fecha}", formatDate(expiresAt)),
    })),
  ];
}

const boosterErrors = () => {
  const [targetTaken, expired, alreadyUsed, notApplicable, alreadyParticipating] = tList("T-2466");
  return { targetTaken, expired, alreadyUsed, notApplicable, alreadyParticipating };
};

interface BoosterFetchRow {
  item: BoosterRow;
  badgeName: string | null;
  badgeLevel: number | null;
}

function challengeTarget({ id, title }: { id: string; title: string }): BoosterTargetView {
  return { kind: "CHALLENGE", id, title, href: `/app/gh-points/retos/${id}` };
}

function occasionTarget(row: { id: string; title: string; publicId: string }): BoosterTargetView {
  return { kind: "OCCASION", id: row.id, title: row.title, href: `/a/${row.publicId}` };
}

function boosterOrigin({ item, badgeName, badgeLevel }: BoosterFetchRow): BoosterOrigin | null {
  if (item.sourceAchievementId) {
    const level = t("T-2482", { nivel: badgeLevel ?? 1 });
    return { kind: "ACHIEVEMENT", label: badgeName ? `${badgeName} · ${level}` : level };
  }
  return item.grantedById ? { kind: "MANUAL", reason: item.grantReason ?? "" } : null;
}

const uniqueIds = (ids: (string | null)[]) => [...new Set(ids.filter((id) => id !== null))];

/** Junta los títulos de los objetivos apuntados y arma las vistas. */
async function decorateBoosters(rows: BoosterFetchRow[], now: Date): Promise<BoosterView[]> {
  const db = getDb();
  const challengeIds = uniqueIds(rows.map((row) => row.item.targetChallengeId));
  const occasionIds = uniqueIds(rows.map((row) => row.item.targetOccasionId));
  const [challenges, occasions] = await Promise.all([
    challengeIds.length > 0
      ? db
          .select({ id: challenge.id, title: challenge.title })
          .from(challenge)
          .where(inArray(challenge.id, challengeIds))
      : [],
    occasionIds.length > 0
      ? db
          .select({ id: occasion.id, title: occasion.title, publicId: occasion.publicId })
          .from(occasion)
          .where(inArray(occasion.id, occasionIds))
      : [],
  ]);
  const targets = new Map([
    ...challenges.map((row) => [row.id, challengeTarget(row)] as const),
    ...occasions.map((row) => [row.id, occasionTarget(row)] as const),
  ]);
  return rows.map((row) => ({
    id: row.item.id,
    kind: row.item.kind,
    state: boosterState(row.item, now),
    expiresAt: row.item.expiresAt,
    target: targets.get(row.item.targetChallengeId ?? row.item.targetOccasionId ?? "") ?? null,
    origin: boosterOrigin(row),
  }));
}

/** Del más reciente al más viejo, con los retirados al final. */
function fetchBoosters(where: SQL): Promise<BoosterFetchRow[]> {
  return getDb()
    .select({
      item: boosterItem,
      badgeName: badgeDefinition.name,
      badgeLevel: badgeDefinition.level,
    })
    .from(boosterItem)
    .leftJoin(achievement, eq(achievement.id, boosterItem.sourceAchievementId))
    .leftJoin(badgeDefinition, eq(badgeDefinition.id, achievement.badgeId))
    .where(where)
    .orderBy(
      sql`case when ${boosterItem.status} = 'REVOKED' then 1 else 0 end`,
      desc(boosterItem.createdAt),
    );
}

/** Inventario del miembro. */
export async function listBoostersFor(personId: string, now = new Date()): Promise<BoosterView[]> {
  return decorateBoosters(await fetchBoosters(eq(boosterItem.personId, personId)), now);
}

interface BoosterAdminRow extends BoosterView {
  personId: string;
}

/** Boosters emitidos en el término (panel de GH): mismas vistas más la persona. */
export async function listBoostersForTerm(
  termId: string,
  now = new Date(),
): Promise<BoosterAdminRow[]> {
  const rows = await fetchBoosters(eq(boosterItem.termId, termId));
  const views = await decorateBoosters(rows, now);
  return views.map((view, index) => ({
    ...view,
    personId: rows[index]?.item.personId ?? "",
  }));
}

// Apuntar un booster: un objetivo por booster y un booster por objetivo.

export interface BoosterTarget {
  challengeId?: string;
  occasionId?: string;
}

/** Un reto publicado, por abrir o abierto, con puntos, de su audiencia y en el que no participa. */
async function assertChallengeTargetable(
  tx: Tx,
  challengeId: string,
  personId: string,
  member: MemberContext | null,
  now: Date,
): Promise<void> {
  const [target] = await tx.select().from(challenge).where(eq(challenge.id, challengeId)).limit(1);
  if (
    target?.status !== "PUBLISHED" ||
    !["SCHEDULED", "OPEN"].includes(challengeState(target, now)) ||
    target.basePoints <= 0 ||
    !audienceIncludes(target, member)
  ) {
    throw new DomainError(boosterErrors().notApplicable);
  }
  const [participation] = await tx
    .select({ id: challengeParticipation.id })
    .from(challengeParticipation)
    .where(
      and(
        eq(challengeParticipation.challengeId, challengeId),
        eq(challengeParticipation.personId, personId),
      ),
    )
    .limit(1);
  if (participation) {
    throw new DomainError(boosterErrors().alreadyParticipating);
  }
}

/** Una actividad voluntaria con puntos, con el check-in sin cerrar y sin asistencia propia. */
async function assertOccasionTargetable(
  tx: Tx,
  occasionId: string,
  personId: string,
  forCheckInId: string | undefined,
  now: Date,
): Promise<void> {
  const [target] = await tx.select().from(occasion).where(eq(occasion.id, occasionId)).limit(1);
  if (
    !target ||
    (target.status !== "DRAFT" && target.status !== "OPEN") ||
    !isVoluntaryOccasion(target) ||
    target.points <= 0 ||
    target.checkInClosesAt <= now
  ) {
    throw new DomainError(boosterErrors().notApplicable);
  }
  // Un check-in rechazado o anulado no cuenta como participación: la reaprobación
  // posterior puede volver a necesitar el booster apuntado.
  const [existing] = await tx
    .select({ id: checkIn.id })
    .from(checkIn)
    .where(
      and(
        eq(checkIn.occasionId, occasionId),
        eq(checkIn.personId, personId),
        inArray(checkIn.status, ["PENDING", "APPROVED"]),
        completeAttendanceCondition(),
        forCheckInId ? ne(checkIn.id, forCheckInId) : undefined,
      ),
    )
    .limit(1);
  if (existing) {
    throw new DomainError(boosterErrors().alreadyParticipating);
  }
}

/** Un booster por objetivo: no puede haber otro propio apuntado ahí (el índice único es el respaldo). */
async function assertTargetFree(
  tx: Tx,
  row: BoosterRow,
  { challengeId, occasionId }: BoosterTarget,
): Promise<void> {
  const [conflict] = await tx
    .select({ id: boosterItem.id })
    .from(boosterItem)
    .where(
      and(
        eq(boosterItem.personId, row.personId),
        ne(boosterItem.status, "REVOKED"),
        ne(boosterItem.id, row.id),
        challengeId
          ? eq(boosterItem.targetChallengeId, challengeId)
          : eq(boosterItem.targetOccasionId, occasionId ?? ""),
      ),
    )
    .limit(1);
  if (conflict) {
    throw new DomainError(boosterErrors().targetTaken);
  }
}

async function saveBoosterTarget(
  ctx: CommandContext,
  row: BoosterRow,
  target: Pick<BoosterRow, "targetChallengeId" | "targetOccasionId">,
): Promise<BoosterRow> {
  await ctx.tx.update(boosterItem).set(target).where(eq(boosterItem.id, row.id));
  await ctx.audit({
    action: "booster.targeted",
    entityType: "booster_item",
    entityId: row.id,
    before: { targetChallengeId: row.targetChallengeId, targetOccasionId: row.targetOccasionId },
    after: target,
  });
  return { ...row, ...target };
}

export async function setBoosterTarget(
  ctx: CommandContext,
  input: {
    personId: string;
    boosterId: string;
    target: BoosterTarget | null;
    now?: Date | undefined;
    /** El check-in válido continúa si otra entrega ya reservó o consumió el booster propio. */
    allowUnavailable?: boolean;
    /** La asistencia que se registra con este booster (ADR-119): ya está insertada y no cuenta. */
    forCheckInId?: string | undefined;
  },
  context: { member: MemberContext | null; settings: GamificationSettings },
): Promise<BoosterRow> {
  if (!context.settings.enabled) {
    throw new DomainError(t("T-2442"));
  }
  const now = input.now ?? new Date();
  const errors = boosterErrors();
  const [row] = await ctx.tx
    .select()
    .from(boosterItem)
    .where(and(eq(boosterItem.id, input.boosterId), eq(boosterItem.personId, input.personId)))
    .for("update");
  if (!row || row.status === "REVOKED") {
    throw new DomainError(t("T-032"));
  }
  const state = boosterState(row, now);
  if (input.allowUnavailable && (state === "RESERVED" || state === "CONSUMED")) {
    return row;
  }
  if (state !== "AVAILABLE") {
    throw new DomainError(state === "EXPIRED" ? errors.expired : errors.alreadyUsed);
  }
  if (input.target === null) {
    return saveBoosterTarget(ctx, row, { targetChallengeId: null, targetOccasionId: null });
  }

  const { challengeId, occasionId } = input.target;
  if (challengeId && !occasionId) {
    await assertChallengeTargetable(ctx.tx, challengeId, input.personId, context.member, now);
  } else if (occasionId && !challengeId) {
    await assertOccasionTargetable(ctx.tx, occasionId, input.personId, input.forCheckInId, now);
  } else {
    throw new DomainError(errors.notApplicable);
  }

  await assertTargetFree(ctx.tx, row, input.target);
  try {
    return await saveBoosterTarget(ctx, row, {
      targetChallengeId: challengeId ?? null,
      targetOccasionId: occasionId ?? null,
    });
  } catch (error) {
    throw isUniqueViolation(error) ? new DomainError(errors.targetTaken) : error;
  }
}

/** Retos y actividades a los que el miembro puede apuntar un booster ahora. */
export async function listBoosterTargetsForMember(
  personId: string,
  termId: string,
  now = new Date(),
): Promise<{
  challenges: MemberChallengeCard[];
  occasions: Array<{ id: string; publicId: string; title: string; startsAt: Date; points: number }>;
}> {
  const cards = await listChallengesForMember(personId, termId, now);
  const challenges = cards.filter(
    (card) =>
      (card.state === "OPEN" || card.state === "SCHEDULED") &&
      card.basePoints > 0 &&
      card.status === "AVAILABLE",
  );
  const agenda = await listMemberAgenda(termId, now, 50);
  const voluntary = agenda.filter((row) => isVoluntaryOccasion(row) && row.points > 0);
  const occasionIds = voluntary.map((row) => row.id);
  const checked = occasionIds.length
    ? await getDb()
        .select({ occasionId: checkIn.occasionId })
        .from(checkIn)
        .where(
          and(
            eq(checkIn.personId, personId),
            inArray(checkIn.occasionId, occasionIds),
            inArray(checkIn.status, ["PENDING", "APPROVED"]),
            completeAttendanceCondition(),
          ),
        )
    : [];
  const used = new Set(checked.map((row) => row.occasionId));
  return {
    challenges,
    occasions: voluntary
      .filter((row) => !used.has(row.id))
      .map((row) => ({
        id: row.id,
        publicId: row.publicId,
        title: row.title,
        startsAt: row.startsAt,
        points: row.points,
      })),
  };
}

// Otorgamiento y retiro por GH.

async function recordBoosterGrant(
  ctx: CommandContext,
  { id, personId, termId, kind }: BoosterRow,
  detail: { source: "MANUAL"; reason: string } | { source: "ACHIEVEMENT"; achievementId: string },
): Promise<void> {
  await ctx.audit({
    action: "booster.granted",
    entityType: "booster_item",
    entityId: id,
    after: { personId, termId, kind, ...detail },
  });
  await ctx.emit(
    eventOf(boosterGranted, { boosterId: id, personId, termId, kind, source: detail.source }),
  );
}

export async function grantBoosterManually(
  ctx: CommandContext,
  input: { personId: string; termId: string; kind: BoosterKind; reason: string },
): Promise<BoosterRow> {
  const reason = requireFound(input.reason.trim(), t("T-2564"), "reason");
  const term = requireFound(await getTerm(input.termId, ctx.tx));
  const row = await writtenRow(
    ctx.tx
      .insert(boosterItem)
      .values({
        personId: input.personId,
        termId: input.termId,
        kind: input.kind,
        expiresAt: boosterExpiresAt(term),
        grantedById: ctx.actor.personId,
        grantReason: reason,
      })
      .returning(),
  );
  await recordBoosterGrant(ctx, row, { source: "MANUAL", reason });
  return row;
}

/** Booster que nace de una insignia (G-T5): idempotente por `sourceAchievementId`. */
export async function grantBoosterForAchievement(
  ctx: CommandContext,
  input: { personId: string; termId: string; achievementId: string; level: number },
): Promise<BoosterRow | null> {
  const kind: BoosterKind = input.level >= 3 ? "PLUS_100" : "PLUS_50";
  const term = requireFound(await getTerm(input.termId, ctx.tx));
  const [row] = await ctx.tx
    .insert(boosterItem)
    .values({
      personId: input.personId,
      termId: input.termId,
      kind,
      expiresAt: boosterExpiresAt(term),
      sourceAchievementId: input.achievementId,
    })
    .onConflictDoNothing({
      target: boosterItem.sourceAchievementId,
      where: sql`${boosterItem.sourceAchievementId} is not null`,
    })
    .returning();
  if (!row) {
    return null;
  }
  await recordBoosterGrant(ctx, row, {
    source: "ACHIEVEMENT",
    achievementId: input.achievementId,
  });
  return row;
}

export async function revokeBooster(
  ctx: CommandContext,
  input: { boosterId: string; reason: string },
): Promise<void> {
  const reason = requireFound(input.reason.trim(), t("T-2564"), "reason");
  const row = await requireRow(
    ctx.tx.select().from(boosterItem).where(eq(boosterItem.id, input.boosterId)).for("update"),
  );
  if (row.status === "REVOKED") {
    return;
  }
  if (row.status !== "AVAILABLE") {
    const state = tLabels("T-2455", BOOSTER_STATES)[row.status] ?? row.status;
    throw new DomainError(t("T-676", { estado: state.toLowerCase() }));
  }
  await ctx.tx
    .update(boosterItem)
    .set({
      status: "REVOKED",
      revokedAt: new Date(),
      revokedById: ctx.actor.personId,
      revokeReason: reason,
      targetChallengeId: null,
      targetOccasionId: null,
    })
    .where(eq(boosterItem.id, row.id));
  await ctx.audit({
    action: "booster.revoked",
    entityType: "booster_item",
    entityId: row.id,
    before: { status: row.status },
    after: { status: "REVOKED", reason },
  });
}

// Campañas de puntos: una fila por objetivo; vigencia por ventana en UTC.

export const campaignInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  percent: z.coerce.number().pipe(z.union([z.literal(25), z.literal(50), z.literal(100)])),
  challengeIds: z
    .array(z.string().trim().min(1).max(80))
    .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") })
    .default([]),
  occasionIds: z
    .array(z.string().trim().min(1).max(80))
    .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") })
    .default([]),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
});

export type CampaignInput = z.infer<typeof campaignInputSchema>;

export async function createCampaigns(
  ctx: CommandContext,
  input: CampaignInput,
  context: { termId: string },
): Promise<{ ids: string[] }> {
  const errors = tList("T-2539");
  const challengeIds = [...new Set(input.challengeIds)];
  const occasionIds = [...new Set(input.occasionIds)];
  if (challengeIds.length + occasionIds.length === 0) {
    throw new DomainError(errors[0], "challengeIds");
  }
  if (!(input.startsAt < input.endsAt)) {
    throw new DomainError(errors[1], "endsAt");
  }
  const challenges = challengeIds.length
    ? await ctx.tx
        .select({ id: challenge.id, termId: challenge.termId, status: challenge.status })
        .from(challenge)
        .where(inArray(challenge.id, challengeIds))
    : [];
  const occasions = occasionIds.length
    ? await ctx.tx
        .select({ id: occasion.id, termId: occasion.termId, status: occasion.status })
        .from(occasion)
        .where(inArray(occasion.id, occasionIds))
    : [];
  const found = [...challenges, ...occasions];
  if (
    found.length !== challengeIds.length + occasionIds.length ||
    found.some((row) => row.termId !== context.termId || row.status === "CANCELLED")
  ) {
    throw new DomainError(errors[2]);
  }
  const targets = [
    ...challengeIds.map((challengeId) => ({ challengeId })),
    ...occasionIds.map((occasionId) => ({ occasionId })),
  ];
  const ids: string[] = [];
  for (const target of targets) {
    const row = await writtenRow(
      ctx.tx
        .insert(boostCampaign)
        .values({
          termId: context.termId,
          name: input.name,
          percent: input.percent,
          ...target,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          createdById: ctx.actor.personId,
        })
        .returning({ id: boostCampaign.id }),
    );
    ids.push(row.id);
    await ctx.audit({
      action: "campaign.created",
      entityType: "boost_campaign",
      entityId: row.id,
      after: { ...input, target },
    });
  }
  return { ids };
}

export async function cancelCampaign(ctx: CommandContext, id: string): Promise<void> {
  const row = await requireRow(
    ctx.tx.select().from(boostCampaign).where(eq(boostCampaign.id, id)).for("update"),
  );
  if (row.status === "CANCELLED") {
    return;
  }
  await ctx.tx
    .update(boostCampaign)
    .set({ status: "CANCELLED", cancelledAt: new Date() })
    .where(eq(boostCampaign.id, row.id));
  await ctx.audit({
    action: "campaign.cancelled",
    entityType: "boost_campaign",
    entityId: row.id,
    before: { status: row.status },
    after: { status: "CANCELLED" },
  });
}

type CampaignAdminState = "SCHEDULED" | "ACTIVE" | "ENDED" | "CANCELLED";

function campaignState(campaign: BoostCampaignRow, now: Date): CampaignAdminState {
  if (campaign.status === "CANCELLED") return "CANCELLED";
  if (campaign.startsAt > now) return "SCHEDULED";
  return campaign.endsAt > now ? "ACTIVE" : "ENDED";
}

interface CampaignAdminRow extends BoostCampaignRow {
  targetTitle: string;
  state: CampaignAdminState;
}

/** Campañas del término para el panel, con el estado derivado de la ventana. */
export async function listCampaignsAdmin(
  termId: string,
  now = new Date(),
): Promise<CampaignAdminRow[]> {
  const rows = await getDb()
    .select({
      campaign: boostCampaign,
      challengeTitle: challenge.title,
      occasionTitle: occasion.title,
    })
    .from(boostCampaign)
    .leftJoin(challenge, eq(challenge.id, boostCampaign.challengeId))
    .leftJoin(occasion, eq(occasion.id, boostCampaign.occasionId))
    .where(eq(boostCampaign.termId, termId))
    .orderBy(desc(boostCampaign.createdAt));
  return rows.map(({ campaign, challengeTitle, occasionTitle }) => ({
    ...campaign,
    targetTitle: challengeTitle ?? occasionTitle ?? "—",
    state: campaignState(campaign, now),
  }));
}

interface MemberCampaignView {
  id: string;
  percent: CampaignPercent;
  endsAt: Date;
  target: BoosterTargetView;
}

/** Campañas vigentes del término para el miembro, con el objetivo enlazado. */
export async function listActiveCampaignsForMember(
  termId: string,
  now = new Date(),
): Promise<MemberCampaignView[]> {
  const rows = await getDb()
    .select({
      id: boostCampaign.id,
      percent: boostCampaign.percent,
      endsAt: boostCampaign.endsAt,
      challengeId: boostCampaign.challengeId,
      occasionId: boostCampaign.occasionId,
      challengeTitle: challenge.title,
      occasionTitle: occasion.title,
      occasionPublicId: occasion.publicId,
    })
    .from(boostCampaign)
    .leftJoin(challenge, eq(challenge.id, boostCampaign.challengeId))
    .leftJoin(occasion, eq(occasion.id, boostCampaign.occasionId))
    .where(and(eq(boostCampaign.termId, termId), campaignIsLive(now)))
    .orderBy(boostCampaign.endsAt);
  return rows.flatMap((row): MemberCampaignView[] => {
    let target: BoosterTargetView;
    if (row.challengeId && row.challengeTitle) {
      target = challengeTarget({ id: row.challengeId, title: row.challengeTitle });
    } else if (row.occasionId && row.occasionTitle && row.occasionPublicId) {
      target = occasionTarget({
        id: row.occasionId,
        title: row.occasionTitle,
        publicId: row.occasionPublicId,
      });
    } else {
      return [];
    }
    return [{ id: row.id, percent: row.percent as CampaignPercent, endsAt: row.endsAt, target }];
  });
}
