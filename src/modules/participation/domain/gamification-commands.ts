import { requireFound } from "@/db/rows";
import { type Actor, runCommand } from "@/db/tx";
import { findTermContaining, getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import type { BoosterKind } from "../gamification-types";
import { markSeen, setFeatured } from "./badge-collection";
import { type CampaignInput, cancelCampaign, createCampaigns } from "./boost-campaigns";
import {
  type BoosterRow,
  type BoosterTarget,
  grantBoosterManually,
  revokeBooster,
  setBoosterTarget,
} from "./boosters";
import { challengeBoosts } from "./challenge-boosts";
import { annulParticipation, reviewParticipation } from "./challenge-review";
import {
  replaySubmission,
  type SubmitResult,
  submitEvidence,
  submitTrivia,
} from "./challenge-submissions";
import {
  type ChallengeInput,
  cancelChallenge,
  createChallenge,
  duplicateChallenge,
  findChallenge,
  publishChallenge,
  updateChallenge,
} from "./challenges";
import {
  discardEvidenceUpload,
  type EvidenceDiscardOutcome,
  lockEvidenceUploads,
  verifyEvidenceObjects,
} from "./evidence";
import { loadGamificationSettings, resolveMemberContext } from "./member-context";
import { getOccasion } from "./occasion-reads";
import { resumeReconciliation, startReconciliation } from "./reconciliation";
import { createSpecialBadge, type SpecialBadgeInput } from "./special-badges";

// Comandos de la gamificación (ADR-012): el término, la membresía y los objetos ya subidos se
// resuelven antes de abrir la transacción; el booster apuntado y la campaña vigente se leen
// dentro de la tx para que la reserva del premio sea atómica con su consumo.

export async function createChallengeAs(
  actor: Actor & { personId: string },
  input: ChallengeInput,
): Promise<{ id: string }> {
  const settings = await loadGamificationSettings();
  const term = requireFound(
    await findTermContaining(todayKey(input.opensAt)),
    t("T-675"),
    "opensAt",
  );
  return runCommand(actor, (ctx) =>
    createChallenge(ctx, input, {
      termId: term.id,
      defaultPassPercent: settings.defaults.passPercent,
    }),
  );
}

export async function updateChallengeAs(
  actor: Actor & { personId: string },
  id: string,
  input: ChallengeInput,
): Promise<void> {
  const settings = await loadGamificationSettings();
  const row = requireFound(await findChallenge(id));
  return runCommand(actor, (ctx) =>
    updateChallenge(ctx, id, input, {
      termId: row.termId,
      defaultPassPercent: settings.defaults.passPercent,
    }),
  );
}

export function publishChallengeAs(actor: Actor & { personId: string }, id: string): Promise<void> {
  return runCommand(actor, (ctx) => publishChallenge(ctx, id));
}

export function cancelChallengeAs(
  actor: Actor & { personId: string },
  id: string,
  reason: string,
): Promise<{ released: number; granted: number }> {
  return runCommand(actor, (ctx) => cancelChallenge(ctx, id, reason));
}

export function duplicateChallengeAs(
  actor: Actor & { personId: string },
  id: string,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => duplicateChallenge(ctx, id));
}

interface TriviaSubmitInput {
  challengeId: string;
  requestId: string;
  answers: number[];
  now?: Date | undefined;
}

export async function submitTriviaAs(
  actor: Actor & { personId: string },
  input: TriviaSubmitInput,
): Promise<SubmitResult> {
  const settings = await loadGamificationSettings();
  const row = await findChallenge(input.challengeId);
  const member = row ? await resolveMemberContext(actor.personId, row.termId) : null;
  return runCommand(actor, async (ctx) => {
    const now = input.now ?? new Date();
    const boosts = await challengeBoosts(ctx.tx, actor.personId, input.challengeId, now);
    return submitTrivia(
      ctx,
      { ...input, personId: actor.personId, now },
      { member, settings, ...boosts },
    );
  });
}

interface EvidenceSubmitInput {
  challengeId: string;
  requestId: string;
  text: string;
  keys: string[];
  now?: Date | undefined;
}

export async function submitEvidenceAs(
  actor: Actor & { personId: string },
  input: EvidenceSubmitInput,
): Promise<SubmitResult> {
  const settings = await loadGamificationSettings();
  const previous = await runCommand(actor, (ctx) =>
    replaySubmission(ctx, { ...input, personId: actor.personId }),
  );
  if (previous) return previous;
  if (!settings.enabled) {
    return { ok: false, reason: "DISABLED" };
  }
  const row = await findChallenge(input.challengeId);
  const member = row ? await resolveMemberContext(actor.personId, row.termId) : null;
  return runCommand(actor, async (ctx) => {
    // El candado de lo subido va antes del HEAD y dura hasta el commit (ADR-122): la imagen que la
    // persona quita a la vez se borra antes, y el HEAD no la encuentra, o después, y ya es de la entrega.
    await lockEvidenceUploads(ctx.tx, actor.personId);
    let files: Awaited<ReturnType<typeof verifyEvidenceObjects>>;
    try {
      files = await verifyEvidenceObjects(actor.personId, input.keys);
    } catch (error) {
      // Otra copia de esta entrega pudo confirmarse y eliminar el original antes de este HEAD.
      const saved = await replaySubmission(ctx, { ...input, personId: actor.personId });
      if (saved) return saved;
      throw error;
    }
    const now = input.now ?? new Date();
    const boosts = await challengeBoosts(ctx.tx, actor.personId, input.challengeId, now);
    return submitEvidence(
      ctx,
      { ...input, personId: actor.personId, files, now },
      { member, settings, ...boosts },
    );
  });
}

/** La imagen que la persona subió y quitó de la lista antes de entregar. */
export function discardEvidenceUploadAs(
  actor: Actor & { personId: string },
  input: { key: string },
): Promise<EvidenceDiscardOutcome> {
  return runCommand(actor, (ctx) =>
    discardEvidenceUpload(ctx, { personId: actor.personId, key: input.key }),
  );
}

interface ReviewInput {
  participationId: string;
  decision: "APPROVE" | "REJECT";
  reason?: string | null | undefined;
  now?: Date | undefined;
}

export function reviewParticipationAs(
  actor: Actor & { personId: string },
  input: ReviewInput,
): Promise<void> {
  return runCommand(actor, (ctx) => reviewParticipation(ctx, input));
}

export function annulParticipationAs(
  actor: Actor & { personId: string },
  participationId: string,
  reason: string,
): Promise<void> {
  return runCommand(actor, (ctx) => annulParticipation(ctx, participationId, reason));
}

/** El término de la ocasión o del reto al que se apunta, si existe. */
async function targetTermId(target: {
  occasionId?: string | null | undefined;
  challengeId?: string | null | undefined;
}): Promise<string | undefined> {
  if (target.occasionId) return (await getOccasion(target.occasionId))?.termId;
  return target.challengeId ? (await findChallenge(target.challengeId))?.termId : undefined;
}

// Boosters y campañas (ADR-067): la membresía se resuelve en el término del objetivo porque el
// público del reto compara `firstTermId` y los comités vigentes son por término.

export async function setBoosterTargetAs(
  actor: Actor & { personId: string },
  input: { boosterId: string; target: BoosterTarget | null; now?: Date },
): Promise<BoosterRow> {
  const settings = await loadGamificationSettings();
  const termId = (await targetTermId(input.target ?? {})) ?? (await getCurrentTerm())?.id;
  const member = termId ? await resolveMemberContext(actor.personId, termId) : null;
  return runCommand(actor, (ctx) =>
    setBoosterTarget(ctx, { personId: actor.personId, ...input }, { member, settings }),
  );
}

export function grantBoosterAs(
  actor: Actor & { personId: string },
  input: { personId: string; termId: string; kind: BoosterKind; reason: string },
): Promise<BoosterRow> {
  return runCommand(actor, (ctx) => grantBoosterManually(ctx, input));
}

export function revokeBoosterAs(
  actor: Actor & { personId: string },
  input: { boosterId: string; reason: string },
): Promise<void> {
  return runCommand(actor, (ctx) => revokeBooster(ctx, input));
}

/** Una campaña por objetivo; el término sale de la fecha de inicio en día civil de Colombia. */
export async function createCampaignsAs(
  actor: Actor & { personId: string },
  input: CampaignInput,
): Promise<{ ids: string[] }> {
  const term = requireFound(
    await findTermContaining(todayKey(input.startsAt)),
    t("T-675"),
    "startsAt",
  );
  return runCommand(actor, (ctx) => createCampaigns(ctx, input, { termId: term.id }));
}

export function cancelCampaignAs(actor: Actor & { personId: string }, id: string): Promise<void> {
  return runCommand(actor, (ctx) => cancelCampaign(ctx, id));
}

// Insignias: destacar y marcar vistas son comandos del propio miembro.

/** Edición especial vinculada a una ocasión o a un reto: el término es el del objetivo. */
export async function createSpecialBadgeAs(
  actor: Actor & { personId: string },
  input: SpecialBadgeInput,
): Promise<{ id: string }> {
  const { specialOccasionId: occasionId, specialChallengeId: challengeId } = input;
  const termId = requireFound(await targetTermId({ occasionId, challengeId }), t("T-675"));
  return runCommand(actor, (ctx) => createSpecialBadge(ctx, input, { termId }));
}

export function setFeaturedAs(
  actor: Actor & { personId: string },
  input: { achievementId: string; featured: boolean },
): Promise<void> {
  return runCommand(actor, (ctx) => setFeatured(ctx, { personId: actor.personId, ...input }));
}

export function markSeenAs(
  actor: Actor & { personId: string },
  achievementIds: string[],
): Promise<void> {
  return runCommand(actor, (ctx) => markSeen(ctx, actor.personId, achievementIds));
}

// Conciliación histórica: solo GH; Simular (DRY_RUN) no escribe y Aplicar (APPLY) exige step-up en
// la acción del panel. Los lotes corren por el outbox.

export function startReconciliationAs(
  actor: Actor & { personId: string },
  mode: "DRY_RUN" | "APPLY",
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => startReconciliation(ctx, { mode }));
}

export function resumeReconciliationAs(
  actor: Actor & { personId: string },
  runId: string,
): Promise<void> {
  return runCommand(actor, (ctx) => resumeReconciliation(ctx, runId));
}
