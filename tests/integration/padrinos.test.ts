import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { runCommand } from "@/db/tx";
import { mentorshipsFor } from "@/modules/people";
import { anonymizePerson } from "@/modules/people/domain/membership";
import {
  assignMentorAs,
  MENTEES_PER_MENTOR,
  removeMentorship,
} from "@/modules/people/domain/mentorship";
import { mentorship, person } from "@/modules/people/schema";
import { t } from "@/shared/copy";
import { seedMembership, seedPerson, seedTerm } from "../factories";
import { outboxRows } from "../helpers/records";
import { truncateAll } from "./db";

// Padrinos (ADR-185): a un nuevo del semestre, un veterano que participa o un egresado con acceso; uno
// por nuevo, hasta tres por padrino, y cada uno ve al otro en Mi OE.

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-15T15:00:00Z"));
  await truncateAll();
});
afterEach(() => vi.useRealTimers());
afterAll(() => closeDb());

const admin = { personId: null, ip: null };

async function setup() {
  const previous = await seedTerm("2026-1", { startsOn: "2026-01-19", endsOn: "2026-06-05" });
  const current = await seedTerm("2026-2", {
    startsOn: "2026-07-13",
    endsOn: "2026-12-05",
  });
  async function member(
    email: string,
    firstTermId: string,
    status: "ACTIVE" | "HONORARY" = "ACTIVE",
  ) {
    const id = await seedPerson(email, { firstName: email.split("@")[0] ?? "" });
    await seedMembership(id, firstTermId, status);
    return id;
  }
  async function alumnus(email: string, endReason: "GRADUATION" | "RESIGNATION") {
    const id = await seedPerson(email, { firstName: email.split("@")[0] ?? "", stage: "ALUMNI" });
    await seedMembership(id, previous, "INACTIVE", { endReason });
    return id;
  }
  return { previous, current, member, alumnus };
}

describe("padrinos", () => {
  it("un veterano o un egresado apadrinan a un nuevo, y cada uno ve al otro", async () => {
    const { previous, current, member, alumnus } = await setup();
    const newcomer = await member("nueva@eafit.edu.co", current);
    const veteran = await member("veterano@eafit.edu.co", previous);
    const alumna = await alumnus("egresada@eafit.edu.co", "GRADUATION");

    await assignMentorAs(admin, { menteeId: newcomer, mentorId: veteran });
    expect((await mentorshipsFor(newcomer)).mentor).toMatchObject({
      personId: veteran,
      alumni: false,
    });
    expect((await mentorshipsFor(veteran)).mentees.map((item) => item.personId)).toEqual([
      newcomer,
    ]);

    // Cambiar el padrino deja una sola relación para el nuevo.
    await assignMentorAs(admin, { menteeId: newcomer, mentorId: alumna });
    expect((await mentorshipsFor(newcomer)).mentor).toMatchObject({
      personId: alumna,
      alumni: true,
    });
    expect((await mentorshipsFor(veteran)).mentees).toEqual([]);
    expect(await getDb().select().from(mentorship)).toHaveLength(1);

    // Los dos reciben el aviso, que lleva a la página de padrinos.
    const notices = await outboxRows("notification.requested");
    const recipients = notices.flatMap(
      (row) => (row.payload as { recipients: { personId: string }[] }).recipients,
    );
    expect(recipients.map((item) => item.personId)).toEqual(
      expect.arrayContaining([newcomer, veteran, alumna]),
    );
  });

  it("solo un nuevo tiene padrino, y no apadrina un nuevo ni quien renunció", async () => {
    const { previous, current, member, alumnus } = await setup();
    const newcomer = await member("nueva2@eafit.edu.co", current);
    const otherNewcomer = await member("otra.nueva@eafit.edu.co", current);
    const veteran = await member("veterano2@eafit.edu.co", previous);
    const resigned = await alumnus("renuncio@eafit.edu.co", "RESIGNATION");

    await expect(assignMentorAs(admin, { menteeId: veteran, mentorId: newcomer })).rejects.toThrow(
      t("T-5010"),
    );
    await expect(
      assignMentorAs(admin, { menteeId: newcomer, mentorId: otherNewcomer }),
    ).rejects.toThrow(t("T-5011"));
    await expect(assignMentorAs(admin, { menteeId: newcomer, mentorId: resigned })).rejects.toThrow(
      t("T-5011"),
    );
    await expect(assignMentorAs(admin, { menteeId: newcomer, mentorId: newcomer })).rejects.toThrow(
      t("T-5011"),
    );
  });

  it("un padrino acompaña a lo sumo a tres nuevos por semestre", async () => {
    const { previous, current, member } = await setup();
    const veteran = await member("padrino@eafit.edu.co", previous, "HONORARY");
    const newcomers = [];
    for (let index = 0; index <= MENTEES_PER_MENTOR; index += 1) {
      newcomers.push(await member(`nuevo${index}@eafit.edu.co`, current));
    }
    for (const newcomer of newcomers.slice(0, MENTEES_PER_MENTOR)) {
      await assignMentorAs(admin, { menteeId: newcomer, mentorId: veteran });
    }
    const last = newcomers[MENTEES_PER_MENTOR] ?? "";
    await expect(assignMentorAs(admin, { menteeId: last, mentorId: veteran })).rejects.toThrow(
      t("T-5012", { n: MENTEES_PER_MENTOR }),
    );
  });

  it("quitar la relación o anonimizar a uno de los dos la borra", async () => {
    const { previous, current, member } = await setup();
    const newcomer = await member("nueva3@eafit.edu.co", current);
    const other = await member("otra3@eafit.edu.co", current);
    const veteran = await member("veterano3@eafit.edu.co", previous);
    const { id } = await assignMentorAs(admin, { menteeId: newcomer, mentorId: veteran });
    await assignMentorAs(admin, { menteeId: other, mentorId: veteran });

    await runCommand(admin, (ctx) => removeMentorship(ctx, id));
    expect((await mentorshipsFor(newcomer)).mentor).toBeNull();

    await getDb()
      .update(person)
      .set({ deletionRequestedAt: new Date() })
      .where(eq(person.id, veteran));
    await runCommand(admin, (ctx) => anonymizePerson(ctx, veteran));
    expect(await getDb().select().from(mentorship)).toEqual([]);
  });
});
