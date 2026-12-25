import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { getGroupDetail } from "@/modules/permanence/domain/group-reads";
import { createGroupAs } from "@/modules/permanence/domain/groups";
import {
  configureMacroeventGroupAs,
  findMacroeventGroup,
  prepareMacroeventGroupAs,
} from "@/modules/permanence/domain/macroevents";
import { workGroup } from "@/modules/permanence/schema";
import { term } from "@/modules/terms/schema";
import { t } from "@/shared/copy";
import { seedEdition, seedEvent, seedMember, seedTerm } from "../factories";
import { warmPool } from "../helpers/pool";
import { truncateAll } from "./db";

async function setup() {
  const termId = await seedTerm();
  return { eventId: await seedEvent("inventiva", "Inventiva"), termId };
}

describe("equipo del macroevento por semestre", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("preparar dos veces, incluso en paralelo, conserva un solo equipo", async () => {
    const { eventId, termId } = await setup();
    await warmPool();
    const groups = await Promise.all(
      [1, 2].map(() => prepareMacroeventGroupAs(SYSTEM_ACTOR, eventId, termId, "GT_MACROEVENT")),
    );
    expect(groups[0]?.id).toBe(groups[1]?.id);
    expect(await findMacroeventGroup(eventId, termId)).toMatchObject({
      id: groups[0]?.id,
      eventId,
      kind: "GT_MACROEVENT",
    });
    expect(await getDb().select().from(workGroup)).toHaveLength(1);
    const otherTerm = await seedTerm("2025-2");
    const other = await prepareMacroeventGroupAs(SYSTEM_ACTOR, eventId, otherTerm, "GT_MACROEVENT");
    expect(other.id).not.toBe(groups[0]?.id);
  });

  it("reutiliza el GT vinculado por edición y rechaza otro GT del mismo evento", async () => {
    const { eventId, termId } = await setup();
    const editionId = await seedEdition(eventId, "prueba", "Edición de prueba");
    const group = await createGroupAs(SYSTEM_ACTOR, {
      name: "GT existente",
      kind: "GT_MACROEVENT",
      termId,
      editionId,
    });
    const again = await prepareMacroeventGroupAs(SYSTEM_ACTOR, eventId, termId, "GT_MACROEVENT");
    expect(again.id).toBe(group.id);
    await expect(
      createGroupAs(SYSTEM_ACTOR, { name: "Duplicado", kind: "GT_MACROEVENT", termId, eventId }),
    ).rejects.toThrow(t("T-2352"));
  });

  it("guarda responsables juntos: ni una edición de otro evento ni una lista de evaluadores inválida los cambian a medias", async () => {
    const { eventId, termId } = await setup();
    const group = await prepareMacroeventGroupAs(SYSTEM_ACTOR, eventId, termId, "GT_MACROEVENT");
    const leader = await seedMember("lider@example.com");
    const evaluator = await seedMember("evaluador@example.com");
    await configureMacroeventGroupAs(SYSTEM_ACTOR, group.id, {
      leaderPersonId: leader,
      evaluatorIds: [evaluator],
      editionId: undefined,
    });
    const otherEventId = await seedEvent("enfemenino", "Otro");
    const editionId = await seedEdition(otherEventId, "prueba", "Prueba");
    await expect(
      configureMacroeventGroupAs(SYSTEM_ACTOR, group.id, {
        leaderPersonId: undefined,
        evaluatorIds: [],
        editionId,
      }),
    ).rejects.toThrow(t("T-2353"));
    // La lista se revisa después de escribir el líder: su rechazo tiene que deshacerlo.
    await expect(
      configureMacroeventGroupAs(SYSTEM_ACTOR, group.id, {
        leaderPersonId: undefined,
        evaluatorIds: [""],
        editionId: undefined,
      }),
    ).rejects.toThrow(t("T-260"));
    const detail = await getGroupDetail(group.id);
    expect(detail?.group.leaderPersonId).toBe(leader);
    expect(detail?.evaluators.map((row) => row.personId)).toEqual([evaluator]);
  });

  it("con la permanencia del término cerrada no prepara el equipo", async () => {
    const { eventId, termId } = await setup();
    await getDb().update(term).set({ permanenceClosedAt: new Date() }).where(eq(term.id, termId));
    await expect(
      prepareMacroeventGroupAs(SYSTEM_ACTOR, eventId, termId, "GT_MACROEVENT"),
    ).rejects.toThrow(t("T-834"));
  });
});
