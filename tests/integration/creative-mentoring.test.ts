import { createId } from "@paralleldrive/cuid2";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { notificationRequested } from "@/domain-events/comms";
import {
  creativeMentoringFor,
  leaveCreativeFeedbackAs,
  publishCreativeAs,
  verifyHistoricalFeedAs,
} from "@/modules/comms";
import { creativeApproval } from "@/modules/comms/schema";
import { listMarketingDirectors } from "@/modules/people";
import { committeeRoleAssignment } from "@/modules/people/schema";
import { outbox } from "@/modules/system/schema";
import { t } from "@/shared/copy";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedCommitteeRole,
  seedMember,
  seedTerm,
  seedWorkGroup,
  seedWorkGroupMembership,
} from "../factories";
import { seedCreativePiece } from "../factories/creative";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(closeDb);
it("cada nombramiento tiene sus tres publicaciones, el CCM comenta una vez y se verifica el histórico", async () => {
  const now = new Date("2026-09-13T15:00:00Z");
  const term = await seedTerm("2026-2");
  const committee = await seedCommittee("mercadeo-prueba", "Mercadeo de prueba");
  const one = await seedMember("director-uno@eafit.edu.co");
  const two = await seedMember("director-dos@eafit.edu.co");
  const mentor = await seedMember("mentor@eafit.edu.co");
  const outsider = await seedMember("otra-persona@eafit.edu.co");
  await seedCommitteeMembership(one, committee, term, "MERCADEO");
  await seedCommitteeMembership(two, committee, term, "MERCADEO", { coDirector: true });
  const group = await seedWorkGroup(term, "CCM de prueba", { kind: "WORK_COMMITTEE", code: "CCM" });
  await seedWorkGroupMembership(group, mentor);
  const directors = await listMarketingDirectors(committee, term);
  async function piece(personId: string, index: number, legacy = false) {
    const director = directors.find((row) => row.personId === personId);
    if (!director) throw new Error("Falta Mercadeo");
    const id = createId();
    const at = new Date(now.getTime() + index * 1000);
    await seedCreativePiece({
      id,
      committeeId: committee,
      title: "Cartel de prueba",
      channel: "Instagram",
      fileName: "pieza.png",
      digest: "a".repeat(64),
      status: "APPROVED",
      decidedAt: now,
      decidedAs: "HOLDER",
      marketingAssignmentId: legacy ? null : director.id,
      marketingTermId: legacy ? null : term,
      marketingDirectorId: legacy ? null : personId,
      channelVerified: !legacy,
    });
    await publishCreativeAs({ personId: two, ip: null }, committee, id, at);
    await publishCreativeAs({ personId: two, ip: null }, committee, id, at);
    return id;
  }
  const historical = await piece(one, 0, true);
  const first = await piece(one, 1);
  await piece(two, 2);
  await piece(one, 3);
  const fourth = await piece(one, 4);
  expect((await creativeMentoringFor(mentor, now)).pieces).toHaveLength(4);
  await verifyHistoricalFeedAs(
    { personId: one, ip: null },
    committee,
    historical,
    directors.find((row) => row.personId === one)?.id ?? "",
  );
  const followed = await creativeMentoringFor(one, now);
  expect(followed.pieces.map((row) => row.id)).toContain(historical);
  expect(followed.pieces.map((row) => row.id)).not.toContain(fourth);
  expect((await creativeMentoringFor(outsider, now)).pieces).toHaveLength(0);
  const note = { id: createId(), pieceId: first, body: "Revisa el margen del título." };
  const write = (personId: string) => leaveCreativeFeedbackAs({ personId, ip: null }, note, now);
  await expect(write(outsider)).rejects.toThrow(t("T-032"));
  await write(mentor);
  await write(mentor);
  expect(
    (await creativeMentoringFor(one, now)).pieces.find((row) => row.id === first)?.notes,
  ).toHaveLength(1);
  await getDb().delete(creativeApproval).where(eq(creativeApproval.id, fourth));
});

it("pasar de titular a codirección no reinicia las tres primeras y el CCM y Mercadeo reciben los avisos", async () => {
  const now = new Date("2026-09-13T15:00:00Z");
  const term = await seedTerm("2026-2");
  const committee = await seedCommittee("mercadeo-relevo", "Mercadeo relevo");
  const director = await seedMember("mercadeo-relevo@eafit.edu.co");
  const poster = await seedMember("cartelera-relevo@eafit.edu.co");
  const mentor = await seedMember("mentor-relevo@eafit.edu.co");
  const peer = await seedMember("mentor-par-relevo@eafit.edu.co");
  const seat = await seedCommitteeMembership(director, committee, term, "MERCADEO");
  const group = await seedWorkGroup(term, "CCM relevo", { kind: "WORK_COMMITTEE", code: "CCM" });
  await seedWorkGroupMembership(group, mentor);
  await seedWorkGroupMembership(group, peer);
  async function piece(index: number) {
    const [assignment] = await listMarketingDirectors(committee, term);
    if (!assignment) throw new Error("Falta Mercadeo");
    const id = createId();
    await seedCreativePiece({
      id,
      committeeId: committee,
      title: `Publicación ${index}`,
      channel: "Instagram",
      fileName: "pieza.png",
      digest: "b".repeat(64),
      status: "APPROVED",
      decidedAt: now,
      decidedAs: "HOLDER",
      marketingAssignmentId: assignment.id,
      marketingTermId: term,
      marketingDirectorId: director,
      channelVerified: true,
    });
    await publishCreativeAs(
      { personId: poster, ip: null },
      committee,
      id,
      new Date(now.getTime() + index * 1000),
    );
    return id;
  }
  const first = await piece(1);
  const second = await piece(2);
  // Pasa de titular a codirección en el mismo comité: el cargo nace de nuevo, la persona es la misma.
  await getDb()
    .update(committeeRoleAssignment)
    .set({ endedAt: now })
    .where(
      and(eq(committeeRoleAssignment.membershipId, seat), isNull(committeeRoleAssignment.endedAt)),
    );
  await seedCommitteeRole(seat, "MERCADEO", true);
  const third = await piece(3);
  const fourth = await piece(4);
  expect((await creativeMentoringFor(mentor, now)).pieces.map((row) => row.id)).toEqual([
    first,
    second,
    third,
  ]);
  const notices = async () =>
    (
      await getDb().select().from(outbox).where(eq(outbox.eventType, notificationRequested.type))
    ).map((row) => notificationRequested.schema.parse(row.payload));
  const to = (url: string, list: Awaited<ReturnType<typeof notices>>) =>
    list
      .filter((notice) => notice.url === url)
      .flatMap((notice) => notice.recipients.map((r) => r.personId))
      .sort();
  const published = await notices();
  for (const id of [first, second, third])
    expect(to(`/app/mercadeo#${id}`, published)).toEqual([director, mentor, peer].sort());
  expect(to(`/app/mercadeo#${fourth}`, published)).toEqual([]);
  await leaveCreativeFeedbackAs(
    { personId: mentor, ip: null },
    { id: createId(), pieceId: second, body: "Buen contraste." },
    now,
  );
  const commented = (await notices()).filter((notice) =>
    notice.dedupeKey?.startsWith("mercadeo-observacion:"),
  );
  expect(to(`/app/mercadeo#${second}`, commented)).toEqual([director, peer].sort());
});
