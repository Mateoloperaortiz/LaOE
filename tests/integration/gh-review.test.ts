import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { APPOINTMENT_KINDS, getGhReviewRubric, saveGhReviewRubricAs } from "@/modules/people";
import { auditLog } from "@/modules/system/schema";
import { t, tLabels } from "@/shared/copy";
import { seedMember, seedPermission, seedTerm } from "../factories";
import { actor } from "../factories/actor";
import { seedAppointee } from "../factories/appointee";
import { ghActor } from "../helpers/gh";
import { warmPool } from "../helpers/pool";
import { truncateAll } from "./db";

const first = { kind: "SANCTION" as const, revision: 0, criteria: ["El respaldo consta en acta"] };

describe("Rúbricas de avales por cargo vigente (ADR-221)", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("autoriza a la Presidencia solo en suplencia y nunca por ADMIN", async () => {
    const term = await seedTerm();
    const president = actor(await seedAppointee("presidencia@ensayo.example", term, "PRESIDENT"));
    const admin = { personId: await seedMember("admin@ensayo.example"), ip: null };
    await seedPermission(admin.personId, "ADMIN");
    const created = await saveGhReviewRubricAs(president, first);
    expect(created.revision).toBe(1);
    const holder = await ghActor();
    for (const actor of [admin, president]) {
      expect(await getGhReviewRubric(actor.personId, "SANCTION")).toBeNull();
      await expect(saveGhReviewRubricAs(actor, created)).rejects.toThrow(
        t("T-5088", { cargo: tLabels("T-444", APPOINTMENT_KINDS).VP_GH }),
      );
    }
    expect(await getGhReviewRubric(holder.personId, "SANCTION")).toEqual(created);
    expect(await getGhReviewRubric(holder.personId, "CANDIDACY")).toEqual({
      kind: "CANDIDACY",
      revision: 0,
      criteria: [],
    });
    const records = await getDb()
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityType, "gh_review_rubric"));
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      actorId: president.personId,
      entityId: "SANCTION",
      after: { as: "PRESIDENCY", revision: 1, count: 1 },
    });
    expect(JSON.stringify(records)).not.toContain(first.criteria[0]);
  });

  it("impide que dos ediciones simultáneas se pisen, incluida la creación inicial", async () => {
    const actor = await ghActor();
    await warmPool();
    for (const revision of [0, 1]) {
      const attempts = await Promise.allSettled(
        ["Primera", "Segunda"].map((label) =>
          saveGhReviewRubricAs(actor, { ...first, revision, criteria: [label] }),
        ),
      );
      expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
      expect(attempts.find((a) => a.status === "rejected")?.reason.message).toBe(t("T-5769"));
      expect((await getGhReviewRubric(actor.personId, first.kind))?.revision).toBe(revision + 1);
    }
  });
});
