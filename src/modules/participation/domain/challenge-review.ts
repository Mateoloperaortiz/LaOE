import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireFound, requireRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { ParticipationStatus } from "../gamification-types";
import { challenge, challengeParticipation, challengeParticipationStatus } from "../schema";
import { type AdminParticipantRow, listParticipantRows } from "./challenge-admin-reads";
import {
  challengeForShare,
  decideParticipation,
  emitCompleted,
  emitRejected,
  grantReserved,
} from "./challenge-participation";
import type { ChallengeRow, ParticipationRow } from "./challenges";
import { releaseReward, reverseReward } from "./rewards";

/** Bloquea la participación que se va a decidir; T-676 nombra el estado en que ya está. */
async function lockForDecision(
  ctx: CommandContext,
  id: string,
  expected: ParticipationStatus,
): Promise<ParticipationRow> {
  const participation = await requireRow(
    ctx.tx
      .select()
      .from(challengeParticipation)
      .where(eq(challengeParticipation.id, id))
      .for("update")
      .limit(1),
  );
  const { status } = participation;
  if (status !== expected) {
    const label = tLabels("T-3266", challengeParticipationStatus.enumValues)[status] ?? status;
    throw new DomainError(t("T-676", { estado: label.toLowerCase() }));
  }
  return participation;
}

/** Revisión de GH sobre una entrega pendiente: aprobar entrega el premio; rechazar lo libera. */
export async function reviewParticipation(
  ctx: CommandContext,
  input: {
    participationId: string;
    decision: "APPROVE" | "REJECT";
    reason?: string | null | undefined;
    now?: Date | undefined;
  },
): Promise<void> {
  const now = input.now ?? new Date();
  const participation = await lockForDecision(ctx, input.participationId, "PENDING");
  const row = await challengeForShare(ctx, participation.challengeId);
  // La presencial pendiente la decide su asistencia: acá se trata como inexistente.
  if (row?.kind !== "EVIDENCE") {
    throw new DomainError(t("T-032"));
  }
  if (input.decision === "APPROVE") {
    const granted = participation.rewardId
      ? await grantReserved(ctx, row, participation.rewardId, now)
      : null;
    await decideParticipation(ctx, participation.id, { status: "COMPLETED" }, now);
    await ctx.audit({
      action: "challenge.reviewed",
      entityType: "challenge_participation",
      entityId: participation.id,
      before: { status: "PENDING" },
      after: { status: "COMPLETED", challengeId: row.id },
    });
    if (granted) {
      await emitCompleted(ctx, row, participation, granted);
    }
    return;
  }
  const reason = requireFound(input.reason?.trim(), t("T-2564"), "reason");
  if (participation.rewardId) {
    await releaseReward(ctx, participation.rewardId, reason);
  }
  await decideParticipation(ctx, participation.id, { status: "REJECTED", reason }, now);
  await ctx.audit({
    action: "challenge.reviewed",
    entityType: "challenge_participation",
    entityId: participation.id,
    before: { status: "PENDING" },
    after: { status: "REJECTED", challengeId: row.id, reason },
  });
  await emitRejected(ctx, row, participation, reason);
}

/** Anula un premio entregado: reversión con motivo; el step-up lo exige la acción (T-2586). */
export async function annulParticipation(
  ctx: CommandContext,
  participationId: string,
  reason: string,
  now = new Date(),
): Promise<void> {
  const participation = await lockForDecision(ctx, participationId, "COMPLETED");
  const cleanReason = requireFound(reason.trim(), t("T-2564"), "reason");
  if (participation.rewardId) {
    await reverseReward(ctx, participation.rewardId, cleanReason, now);
  }
  await decideParticipation(
    ctx,
    participation.id,
    { status: "ANNULLED", reason: cleanReason },
    now,
  );
  await ctx.audit({
    action: "challenge.annulled",
    entityType: "challenge_participation",
    entityId: participation.id,
    before: { status: "COMPLETED" },
    after: { status: "ANNULLED", reason: cleanReason },
  });
}

interface PendingReviewRow extends AdminParticipantRow {
  challenge: { id: string; title: string; kind: ChallengeRow["kind"] };
}

/** Entregas de evidencia del término por revisar (o todas), de la más vieja a la más nueva. */
export async function listPendingReviews(
  termId: string,
  options: { all?: boolean } = {},
): Promise<PendingReviewRow[]> {
  const db = getDb();
  const termChallenges = db
    .select({ id: challenge.id })
    .from(challenge)
    .where(and(eq(challenge.termId, termId), eq(challenge.kind, "EVIDENCE")));
  const rows = await listParticipantRows(
    db,
    and(
      inArray(challengeParticipation.challengeId, termChallenges),
      options.all ? undefined : eq(challengeParticipation.status, "PENDING"),
    ),
  );
  if (rows.length === 0) {
    return [];
  }
  const challenges = await db
    .select({ id: challenge.id, title: challenge.title, kind: challenge.kind })
    .from(challenge)
    .where(
      inArray(
        challenge.id,
        rows.map((row) => row.participation.challengeId),
      ),
    );
  const byId = new Map(challenges.map((row) => [row.id, row]));
  return rows.map((row) => ({
    ...row,
    challenge: byId.get(row.participation.challengeId) ?? {
      id: row.participation.challengeId,
      title: "",
      kind: "EVIDENCE",
    },
  }));
}
