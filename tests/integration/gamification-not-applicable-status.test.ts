import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { runCommand } from "@/db/tx";
import {
  annulParticipationAs,
  getReconciliationRun,
  grantReward,
  releaseReward,
  rereserveReward,
  reserveReward,
  resumeReconciliationAs,
  reverseReward,
  reviewParticipationAs,
  startReconciliationAs,
  submitEvidenceAs,
} from "@/modules/participation";
import {
  challengeParticipationStatus,
  reconciliationStatus,
  rewardStatus,
} from "@/modules/participation/schema";
import { t, tLabels, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { seedChallenge, seedMember, seedParticipation, seedTerm } from "../factories";
import { enableGamification } from "../helpers/gamification";
import { drainOutbox } from "../helpers/outbox";
import { truncateAll } from "./db";

// ADR-123: el error de una decisión que ya no aplica nombra el estado con la palabra del catálogo,
// no con el valor del enum. Son siete sitios: revisar y anular una entrega, los cuatro
// pasos de un premio y reanudar una conciliación.

// El orden de cada enum, escrito acá: la primera prueba lo compara con el del esquema, así que un
// estado nuevo o movido deja en rojo esta lista y recuerda la del catálogo.
const PARTICIPATION_STATUSES = ["PENDING", "COMPLETED", "REJECTED", "ANNULLED"] as const;
const REWARD_STATUSES = ["RESERVED", "GRANTED", "RELEASED", "REVERSED"] as const;
const RUN_STATUSES = ["RUNNING", "DONE", "FAILED"] as const;

type ParticipationStatus = (typeof PARTICIPATION_STATUSES)[number];
type RewardStatus = (typeof REWARD_STATUSES)[number];

const CAPS = { daily: 1_000, weekly: 1_000 };
const REASONS = { base: "Reto sintético", extra: "Impulso sintético" };

/** La palabra de cada estado, por valor: la lista de su enum con el orden escrito arriba. */
const WORDS = {
  "T-3266": tLabels("T-3266", PARTICIPATION_STATUSES),
  "T-3267": tLabels("T-3267", REWARD_STATUSES),
  "T-2559": tLabels("T-2559", RUN_STATUSES),
};

function word(code: keyof typeof WORDS, status: string) {
  const labels: Readonly<Record<string, string>> = WORDS[code];
  const label = labels[status];
  if (!label) throw new Error(`El catálogo no nombra ${status} en ${code}`);
  return label.toLowerCase();
}

const participationIs = (status: ParticipationStatus) =>
  t("T-676", { estado: word("T-3266", status) });
const rewardIs = (status: RewardStatus) => t("T-676", { estado: word("T-3267", status) });
const runIs = (status: (typeof RUN_STATUSES)[number]) =>
  t("T-3268", { estado: word("T-2559", status) });

/** El texto con el que el dominio se niega. */
async function refusal(run: Promise<unknown>): Promise<string> {
  const error = await run.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).message;
}

async function reviewers() {
  const termId = await seedTerm();
  const reviewer = { personId: await seedMember("estados.revisora@eafit.edu.co"), ip: null };
  const personId = await seedMember("estados.entrega@eafit.edu.co");
  await enableGamification(reviewer.personId);
  return { termId, reviewer, personId };
}

type Fixture = Awaited<ReturnType<typeof reviewers>>;

let submissions = 0;

/** Una entrega pendiente de un reto de evidencia nuevo: hay una sola por persona y reto. */
async function submitEvidence(f: Fixture): Promise<string> {
  submissions += 1;
  const challengeId = await seedChallenge(f.termId, {
    kind: "EVIDENCE",
    passPercent: null,
    basePoints: 5,
  });
  const result = await submitEvidenceAs(
    { personId: f.personId, ip: null },
    {
      challengeId,
      requestId: `req-estados-${submissions}`,
      text: "Evidencia de prueba con suficiente texto.",
      keys: [],
    },
  );
  if (!result.ok) throw new Error("La entrega falló");
  return result.participation.id;
}

function review(f: Fixture, participationId: string, decision: "APPROVE" | "REJECT") {
  return reviewParticipationAs(f.reviewer, {
    participationId,
    decision,
    reason: decision === "REJECT" ? "No se ve la actividad" : null,
  });
}

function annul(f: Fixture, participationId: string) {
  return annulParticipationAs(f.reviewer, participationId, "Se cargó por error");
}

/** Un premio de reto llevado hasta `status` por los pasos del dominio. */
async function rewardIn(status: RewardStatus, personId: string, termId: string) {
  const actor = { personId, ip: null };
  const challengeId = await seedChallenge(termId);
  const input = {
    personId,
    termId,
    source: "CHALLENGE" as const,
    participationId: await seedParticipation(challengeId, personId),
    expectedTarget: { challengeId },
    base: 5,
    personalPercent: 0 as const,
    campaignPercent: 0 as const,
  };
  const reserved = await runCommand(actor, (ctx) => reserveReward(ctx, input, CAPS));
  const id = reserved.reward.id;
  if (status === "GRANTED" || status === "REVERSED") {
    await runCommand(actor, (ctx) => grantReward(ctx, id, REASONS));
  }
  if (status === "REVERSED") {
    await runCommand(actor, (ctx) => reverseReward(ctx, id, "Reversión sintética"));
  }
  if (status === "RELEASED") {
    await runCommand(actor, (ctx) => releaseReward(ctx, id, "Liberación sintética"));
  }
  return { id, input, actor };
}

describe("«esa decisión no aplica» nombra el estado en español", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("el catálogo trae una palabra por cada estado de una entrega, de un premio y de una conciliación, en el orden de su enum", () => {
    expect([...challengeParticipationStatus.enumValues]).toEqual([...PARTICIPATION_STATUSES]);
    expect([...rewardStatus.enumValues]).toEqual([...REWARD_STATUSES]);
    expect([...reconciliationStatus.enumValues]).toEqual([...RUN_STATUSES]);
    expect(tList("T-3266")).toHaveLength(PARTICIPATION_STATUSES.length);
    expect(tList("T-3267")).toHaveLength(REWARD_STATUSES.length);
    expect(tList("T-2559")).toHaveLength(RUN_STATUSES.length);
  });

  it("revisar una entrega completada, rechazada o anulada responde con la palabra de su estado", async () => {
    const f = await reviewers();
    const completed = await submitEvidence(f);
    await review(f, completed, "APPROVE");
    const rejected = await submitEvidence(f);
    await review(f, rejected, "REJECT");

    expect(await refusal(review(f, completed, "REJECT"))).toBe(participationIs("COMPLETED"));
    expect(await refusal(review(f, rejected, "APPROVE"))).toBe(participationIs("REJECTED"));
    await annul(f, completed);
    expect(await refusal(review(f, completed, "APPROVE"))).toBe(participationIs("ANNULLED"));
  });

  it("anular una entrega pendiente, rechazada o ya anulada responde con la palabra de su estado", async () => {
    const f = await reviewers();
    const pending = await submitEvidence(f);
    const rejected = await submitEvidence(f);
    await review(f, rejected, "REJECT");
    const annulled = await submitEvidence(f);
    await review(f, annulled, "APPROVE");
    await annul(f, annulled);

    expect(await refusal(annul(f, pending))).toBe(participationIs("PENDING"));
    expect(await refusal(annul(f, rejected))).toBe(participationIs("REJECTED"));
    expect(await refusal(annul(f, annulled))).toBe(participationIs("ANNULLED"));
  });

  it("entregar un premio liberado o anulado responde con la palabra de su estado", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("estados.premio@eafit.edu.co");
    for (const status of ["RELEASED", "REVERSED"] as const) {
      const reward = await rewardIn(status, personId, termId);
      expect(
        await refusal(runCommand(reward.actor, (ctx) => grantReward(ctx, reward.id, REASONS))),
      ).toBe(rewardIs(status));
    }
  });

  it("liberar un premio entregado o anulado responde con la palabra de su estado", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("estados.premio@eafit.edu.co");
    for (const status of ["GRANTED", "REVERSED"] as const) {
      const reward = await rewardIn(status, personId, termId);
      expect(
        await refusal(
          runCommand(reward.actor, (ctx) => releaseReward(ctx, reward.id, "Liberación")),
        ),
      ).toBe(rewardIs(status));
    }
  });

  it("anular un premio reservado o liberado responde con la palabra de su estado", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("estados.premio@eafit.edu.co");
    for (const status of ["RESERVED", "RELEASED"] as const) {
      const reward = await rewardIn(status, personId, termId);
      expect(
        await refusal(
          runCommand(reward.actor, (ctx) => reverseReward(ctx, reward.id, "Reversión")),
        ),
      ).toBe(rewardIs(status));
    }
  });

  it("volver a reservar un premio reservado, entregado o anulado responde con la palabra de su estado", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("estados.premio@eafit.edu.co");
    for (const status of ["RESERVED", "GRANTED", "REVERSED"] as const) {
      const reward = await rewardIn(status, personId, termId);
      expect(
        await refusal(
          runCommand(reward.actor, (ctx) => rereserveReward(ctx, reward.id, reward.input, CAPS)),
        ),
      ).toBe(rewardIs(status));
    }
  });

  // Ese mismo error salta cuando el premio sí está liberado y lo que no coincide es la persona o el
  // semestre: ahí el estado no es la causa. Ningún llamador llega con un premio ajeno, porque los dos
  // leen el premio de la misma entrega o asistencia que reservan.
  it("volver a reservar un premio liberado a nombre de otra persona, o en otro semestre, responde igual, con su estado", async () => {
    const termId = await seedTerm();
    const otherTermId = await seedTerm("2019-1");
    const personId = await seedMember("estados.premio@eafit.edu.co");
    const otherId = await seedMember("estados.ajena@eafit.edu.co");
    const reward = await rewardIn("RELEASED", personId, termId);

    expect(
      await refusal(
        runCommand(reward.actor, (ctx) =>
          rereserveReward(ctx, reward.id, { ...reward.input, personId: otherId }, CAPS),
        ),
      ),
    ).toBe(rewardIs("RELEASED"));
    expect(
      await refusal(
        runCommand(reward.actor, (ctx) =>
          rereserveReward(ctx, reward.id, { ...reward.input, termId: otherTermId }, CAPS),
        ),
      ),
    ).toBe(rewardIs("RELEASED"));
  });

  it("reanudar una conciliación en curso o terminada dice en qué estado está", async () => {
    await seedTerm();
    const admin = { personId: await seedMember("estados.gh@eafit.edu.co"), ip: null };
    const { id } = await startReconciliationAs(admin, "DRY_RUN");

    expect(await refusal(resumeReconciliationAs(admin, id))).toBe(runIs("RUNNING"));
    await drainOutbox();
    expect((await getReconciliationRun(id))?.status).toBe("DONE");
    expect(await refusal(resumeReconciliationAs(admin, id))).toBe(runIs("DONE"));
  });
});
