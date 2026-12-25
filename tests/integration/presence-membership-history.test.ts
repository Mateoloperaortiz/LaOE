import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import {
  type PresenceOccasionFact,
  presenceStreakFromFacts,
} from "@/modules/participation/domain/presence-streak-pure";
import { getPresenceMembershipHistory, setCommitteeMembershipsAs } from "@/modules/people";
import { membership } from "@/modules/people/schema";
import { seedCommittee, seedMembershipEvent, seedTerm, seedVeteran } from "../factories";
import { truncateAll } from "./db";

const at = (day: string) => new Date(`${day}T17:00:00Z`);

/** Una actividad ya cerrada de ese comité, o de toda la OE, publicada el 1 de septiembre. */
const closedOccasion = (
  day: string,
  committeeId: string | null,
  checkInStatus: PresenceOccasionFact["checkInStatus"],
): PresenceOccasionFact => ({
  startsAt: at(day),
  openedAt: at("2026-09-01"),
  status: "CLOSED",
  committeeId,
  newMembersOnly: false,
  checkInStatus,
});

describe("oportunidades con historia de comités", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("2026-09-01"));
    await truncateAll();
  });
  afterEach(() => vi.useRealTimers());
  afterAll(closeDb);

  it("reconstruye A→B→A por comandos públicos y no transforma en falta una semana fuera de A", async () => {
    const termId = await seedTerm("2026-2");
    const personId = await seedVeteran("historia-comite@example.test");
    await seedMembershipEvent(personId, { from: null, to: "ACTIVE", at: at("2026-07-01") });
    const committeeA = await seedCommittee("historia-a");
    const committeeB = await seedCommittee("historia-b");
    const moveToCommittee = async (day: string, committeeId: string) => {
      vi.setSystemTime(at(day));
      await setCommitteeMembershipsAs(SYSTEM_ACTOR, personId, termId, [{ committeeId }]);
    };
    await moveToCommittee("2026-09-01", committeeA);
    await moveToCommittee("2026-09-14", committeeB);
    await moveToCommittee("2026-09-21", committeeA);
    const history = await getPresenceMembershipHistory(personId, termId);
    expect(history?.committees).toEqual([
      { committeeId: committeeA, joinedAt: at("2026-09-01"), leftAt: at("2026-09-14") },
      { committeeId: committeeB, joinedAt: at("2026-09-14"), leftAt: at("2026-09-21") },
      { committeeId: committeeA, joinedAt: at("2026-09-21"), leftAt: null },
    ]);
    const result = presenceStreakFromFacts({
      term: { id: termId, startsOn: "2026-09-07", endsOn: "2026-12-31" },
      member: history,
      launchedAt: at("2026-09-01"),
      now: at("2026-09-28"),
      occasions: [
        closedOccasion("2026-09-08", committeeA, "APPROVED"),
        closedOccasion("2026-09-15", committeeA, null),
        closedOccasion("2026-09-22", committeeA, "APPROVED"),
      ],
    });
    expect(result.weeks[1]).toMatchObject({ status: "PAUSED", streak: 1 });
    expect(result.currentStreak).toBe(2);
  });

  it("una membresía importada sin eventos no crea oportunidades antes de su primera evidencia", async () => {
    const personId = await seedVeteran("sin-historia-miembro@example.test");
    const termId = await seedTerm("2026-2");
    // `created_at` la pone el reloj de PostgreSQL, que no sigue el Date simulado.
    const importedAt = at("2026-09-21");
    await getDb()
      .update(membership)
      .set({ createdAt: importedAt })
      .where(eq(membership.personId, personId));
    const history = await getPresenceMembershipHistory(personId, termId);
    expect(history?.changes).toEqual([{ at: importedAt, from: "INACTIVE", to: "ACTIVE" }]);
    const result = presenceStreakFromFacts({
      term: { id: termId, startsOn: "2026-09-07", endsOn: "2026-12-31" },
      member: history,
      launchedAt: at("2026-09-01"),
      now: at("2026-09-28"),
      occasions: [
        closedOccasion("2026-09-15", null, null),
        closedOccasion("2026-09-22", null, null),
      ],
    });
    expect(result.weeks.slice(1, 3).map((week) => week.status)).toEqual(["PAUSED", "MISSED"]);
  });
});
