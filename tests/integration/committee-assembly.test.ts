import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { type CommandContext, runCommand, SYSTEM_ACTOR } from "@/db/tx";
import {
  listAssemblyRepresentation,
  listCommitteeRepresentation,
  recomputeCommitteeAssembly,
} from "@/modules/participation";
import { closeOccasion } from "@/modules/participation/domain/occasions";
import { committeeAssemblyAttendance } from "@/modules/participation/schema";
import {
  endMembershipAs,
  leaveCommitteeAs,
  listRepresentatives,
  setCommitteeMembershipsAs,
  setRepresentativeAs,
} from "@/modules/people";
import { setCommitteeMemberships } from "@/modules/people/domain/committee-memberships";
import { endMembership } from "@/modules/people/domain/membership";
import { setRepresentative } from "@/modules/people/domain/representatives";
import { leaveCommittee } from "@/modules/people/domain/term-outcomes";
import { committeeMembership } from "@/modules/people/schema";
import { nextTermCode } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  currentTermCode,
  seedCheckIn,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedMembership,
  seedOccasion,
  seedPerson,
  seedTerm,
} from "../factories";
import { anonymize } from "../helpers/gh";
import { heldThenSettled, holdCommand, outcome } from "../helpers/locks";
import { drainOutbox } from "../helpers/outbox";
import { auditRows } from "../helpers/records";
import { db, truncateAll } from "./db";

// Representación de los comités ante la Asamblea Directiva (ADR-060): titular y suplente activos
// del comité, asistencia por comité derivada al cerrar la asamblea (titular, suplente o cualquier
// cargo de dirección), excusa aceptada y la escalera del término.

async function seedAssembly(termId: string, title: string, daysAgo: number) {
  const startsAt = new Date(Date.now() - daysAgo * 86_400_000);
  return seedOccasion(termId, {
    title,
    kind: "ASSEMBLY",
    assemblyKind: "ORDINARY",
    points: 0,
    status: "OPEN",
    startsAt,
    checkInOpensAt: new Date(startsAt.getTime() - 3_600_000),
    checkInClosesAt: new Date(startsAt.getTime() + 3_600_000),
  });
}

const representatives = async (termId: string, committeeId: string) =>
  (await listRepresentatives(termId, committeeId)).map((row) => [row.role, row.personId]);

describe("representación en la asamblea", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("nombra titular y suplente entre los activos del comité, uno por rol", async () => {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const gh = await seedMember("gh@eafit.edu.co");
    const holder = await seedMember("titular@eafit.edu.co");
    const alternate = await seedMember("suplente@eafit.edu.co");
    const outsider = await seedMember("ajeno@eafit.edu.co");
    const onLeave = await seedPerson("licencia@eafit.edu.co");
    await seedMembership(onLeave, termId, "ON_LEAVE");
    await seedCommitteeMembership(holder, a3, termId, "GENERAL");
    await seedCommitteeMembership(alternate, a3, termId);
    await seedCommitteeMembership(onLeave, a3, termId);
    const actor = { personId: gh, ip: null };
    const base = { committeeId: a3, termId };

    await expect(
      setRepresentativeAs(actor, { ...base, role: "TITULAR", personId: outsider }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      setRepresentativeAs(actor, { ...base, role: "TITULAR", personId: onLeave }),
    ).rejects.toBeInstanceOf(DomainError);
    await setRepresentativeAs(actor, { ...base, role: "TITULAR", personId: holder });
    await setRepresentativeAs(actor, { ...base, role: "SUPLENTE", personId: alternate });
    expect((await representatives(termId, a3)).sort()).toEqual([
      ["SUPLENTE", alternate],
      ["TITULAR", holder],
    ]);
    // Pasar al suplente a titular lo saca del otro rol; vaciar un rol lo borra.
    await setRepresentativeAs(actor, { ...base, role: "TITULAR", personId: alternate });
    expect(await representatives(termId, a3)).toEqual([["TITULAR", alternate]]);
    await setRepresentativeAs(actor, { ...base, role: "TITULAR", personId: null });
    expect(await listRepresentatives(termId, a3)).toEqual([]);
  });

  it("al cerrar una asamblea calcula qué comités estuvieron representados y con qué excusas", async () => {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const pixel = await seedCommittee("pixel", "PIXEL");
    const ius = await seedCommittee("ius", "IUS");
    const gh = await seedMember("gh@eafit.edu.co");
    const generalA3 = await seedMember("general@eafit.edu.co");
    const a3Member = await seedMember("miembro@eafit.edu.co");
    const pixelAlternate = await seedMember("suplente@eafit.edu.co");
    const pixelMember = await seedMember("otro@eafit.edu.co");
    const iusMember = await seedMember("ius@eafit.edu.co");
    await seedCommitteeMembership(generalA3, a3, termId, "GENERAL");
    await seedCommitteeMembership(a3Member, a3, termId);
    await seedCommitteeMembership(pixelAlternate, pixel, termId);
    await seedCommitteeMembership(pixelMember, pixel, termId);
    await seedCommitteeMembership(iusMember, ius, termId);
    const actor = { personId: gh, ip: null };
    await setRepresentativeAs(actor, {
      committeeId: pixel,
      termId,
      role: "SUPLENTE",
      personId: pixelAlternate,
    });

    // Primera asamblea: A3 por su General (sin representante nombrado), Pixel por su suplente,
    // IUS sin nadie de la mesa aunque un miembro raso asistió.
    const first = await seedAssembly(termId, "Primera", 10);
    await seedCheckIn(first.id, generalA3);
    await seedCheckIn(first.id, pixelAlternate);
    await seedCheckIn(first.id, iusMember);
    expect(await recomputeCommitteeAssembly(first.id)).toBe(0); // abierta todavía
    await runCommand(SYSTEM_ACTOR, (ctx) => closeOccasion(ctx, first.id));
    await drainOutbox();
    const rows = await db()
      .select()
      .from(committeeAssemblyAttendance)
      .where(eq(committeeAssemblyAttendance.occasionId, first.id));
    const byCommittee = new Map(rows.map((row) => [row.committeeId, row]));
    expect(byCommittee.get(a3)).toMatchObject({ represented: true, representedById: generalA3 });
    expect(byCommittee.get(pixel)).toMatchObject({
      represented: true,
      representedById: pixelAlternate,
    });
    expect(byCommittee.get(ius)).toMatchObject({ represented: false, excused: false });
    expect((await listAssemblyRepresentation(termId)).get(first.id)).toMatchObject({
      represented: 2,
      total: 3,
    });

    // Segunda asamblea: nadie de A3; el suplente de Pixel con excusa aceptada; IUS de nuevo sin mesa.
    const second = await seedAssembly(termId, "Segunda", 3);
    await seedCheckIn(second.id, pixelAlternate, "EXCUSED");
    await runCommand(SYSTEM_ACTOR, (ctx) => closeOccasion(ctx, second.id));
    await drainOutbox();
    const summary = await listCommitteeRepresentation(termId);
    const summaryOf = (id: string) => summary.find((row) => row.committeeId === id);
    expect(summaryOf(a3)).toMatchObject({
      assemblies: 2,
      represented: 1,
      unexcused: 1,
      excused: 0,
      ladder: 1,
    });
    expect(summaryOf(pixel)).toMatchObject({
      assemblies: 2,
      represented: 1,
      unexcused: 0,
      excused: 1,
      ladder: 0,
      alternate: expect.objectContaining({ personId: pixelAlternate }),
    });
    expect(summaryOf(ius)).toMatchObject({
      assemblies: 2,
      represented: 0,
      unexcused: 2,
      ladder: 2,
    });

    // Un check-in aprobado después del cierre vuelve a calcular la asamblea.
    await seedCheckIn(second.id, generalA3);
    await recomputeCommitteeAssembly(second.id);
    const [a3Second] = await db()
      .select()
      .from(committeeAssemblyAttendance)
      .where(
        and(
          eq(committeeAssemblyAttendance.occasionId, second.id),
          eq(committeeAssemblyAttendance.committeeId, a3),
        ),
      );
    expect(a3Second).toMatchObject({ represented: true, representedById: generalA3 });
    expect(summaryOf(a3)?.ladder).toBe(1);
    expect(
      (await listCommitteeRepresentation(termId)).find((row) => row.committeeId === a3),
    ).toMatchObject({ unexcused: 0, ladder: 0 });
  });

  // ADR-118: todo cierre de pertenencia retira la representación de ese comité. La asamblea se
  // cierra después: las ya cerradas no se recalculan.
  interface Departure {
    gh: { personId: string; ip: null };
    holder: string;
    a3: string;
    pixel: string;
    termId: string;
  }
  type Leave = (departure: Departure) => Promise<unknown>;
  const DEPARTURE = {
    endReason: "RESIGNATION",
    memorialConsent: false,
    contactConsent: false,
  } as const;
  const moveToPixel: Leave = ({ gh, holder, pixel, termId }) =>
    setCommitteeMembershipsAs(gh, holder, termId, [{ committeeId: pixel }]);
  const leaveA3: Leave = ({ gh, holder, a3, termId }) =>
    leaveCommitteeAs(gh, holder, a3, termId, "Cierre");
  const resign: Leave = ({ gh, holder }) => endMembershipAs(gh, holder, DEPARTURE);
  const departures: Array<[string, Leave]> = [
    ["GH la pasa a otro comité", moveToPixel],
    ["el cierre de permanencia la saca del comité", leaveA3],
    ["se da de baja", resign],
    ["pide que borren sus datos", ({ gh, holder }) => anonymize(holder, gh)],
  ];

  it.each(
    departures,
  )("la titular deja de representar a su comité cuando %s, aunque haya asistido a la asamblea", async (_case, leave) => {
    const departure = await readyToAppoint();
    const { gh, holder, a3, termId } = departure;
    const staying = await seedMember("queda@eafit.edu.co");
    await seedCommitteeMembership(staying, a3, termId);
    await setRepresentativeAs(gh, { committeeId: a3, termId, role: "TITULAR", personId: holder });
    const ordinary = await seedAssembly(termId, "Asamblea", 1);
    await seedCheckIn(ordinary.id, holder);

    await leave(departure);

    await runCommand(SYSTEM_ACTOR, (ctx) => closeOccasion(ctx, ordinary.id));
    await recomputeCommitteeAssembly(ordinary.id);
    const [row] = await db()
      .select()
      .from(committeeAssemblyAttendance)
      .where(
        and(
          eq(committeeAssemblyAttendance.occasionId, ordinary.id),
          eq(committeeAssemblyAttendance.committeeId, a3),
        ),
      );
    expect(row).toMatchObject({ represented: false, representedById: null });
    expect(await listRepresentatives(termId, a3)).toEqual([]);
    // El retiro queda en la auditoría del comité, igual que un nombramiento.
    const trail = await auditRows("committee-representative.set", a3);
    expect(trail.map((row) => (row.after as { personId: string | null }).personId)).toEqual(
      expect.arrayContaining([holder, null]),
    );
  });

  // ADR-118 con dos solicitudes a la vez: el nombramiento lee su elegibilidad bajo candado. Llegue
  // primero el cierre o el nombramiento, no queda nombrada quien ya no es del comité.
  const closings: Array<
    [string, (ctx: CommandContext, departure: Departure) => Promise<unknown>, Leave]
  > = [
    ["la baja", (ctx, { holder }) => endMembership(ctx, holder, DEPARTURE), resign],
    [
      "la salida por el cierre de permanencia",
      (ctx, { holder, a3, termId }) => leaveCommittee(ctx, holder, a3, termId, "Cierre"),
      leaveA3,
    ],
    [
      "el cambio de comités",
      (ctx, { holder, pixel, termId }) =>
        setCommitteeMemberships(ctx, holder, termId, [{ committeeId: pixel }]),
      moveToPixel,
    ],
  ];

  async function readyToAppoint(): Promise<Departure> {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const pixel = await seedCommittee("pixel", "PIXEL");
    const gh = { personId: await seedMember("gh@eafit.edu.co"), ip: null };
    const holder = await seedMember("titular@eafit.edu.co");
    await seedCommitteeMembership(holder, a3, termId);
    return { gh, holder, a3, pixel, termId };
  }

  async function staysInCommittee({ holder, a3, termId }: Departure): Promise<boolean> {
    const live = await db()
      .select({ id: committeeMembership.id })
      .from(committeeMembership)
      .where(
        and(
          eq(committeeMembership.personId, holder),
          eq(committeeMembership.committeeId, a3),
          eq(committeeMembership.termId, termId),
          isNull(committeeMembership.leftAt),
        ),
      );
    return live.length > 0;
  }

  it.each(
    closings,
  )("si %s entra primero, el nombramiento que hacía cola responde que la persona no es elegible", async (_case, close) => {
    const departure = await readyToAppoint();
    const held = await holdCommand(departure.gh, (ctx) => close(ctx, departure));
    const { during, after } = await heldThenSettled(held, () =>
      setRepresentativeAs(departure.gh, {
        committeeId: departure.a3,
        termId: departure.termId,
        role: "TITULAR",
        personId: departure.holder,
      }),
    );

    expect(during).toBe("hizo cola");
    expect(after).toEqual({
      status: "rejected",
      reason: new DomainError(t("T-2255"), "personId"),
    });
    expect(await staysInCommittee(departure)).toBe(false);
    expect(await listRepresentatives(departure.termId, departure.a3)).toEqual([]);
  });

  it.each(
    closings,
  )("si el nombramiento entra primero, %s que hacía cola retira también a la recién nombrada", async (_case, _close, closeAs) => {
    const departure = await readyToAppoint();
    const held = await holdCommand(departure.gh, (ctx) =>
      setRepresentative(ctx, {
        committeeId: departure.a3,
        termId: departure.termId,
        role: "TITULAR",
        personId: departure.holder,
      }),
    );
    const { during, after } = await heldThenSettled(held, () => closeAs(departure));

    expect(during).toBe("hizo cola");
    expect(outcome(after)).toBe("ok");

    expect(await staysInCommittee(departure)).toBe(false);
    expect(await listRepresentatives(departure.termId, departure.a3)).toEqual([]);
  });

  // ADR-118, el alcance del retiro: «de esa persona en ese comité y término». Quien representa dos
  // comités, o el mismo comité en dos términos, conserva la representación que no se cerró.
  const singleCommitteeDepartures: Array<[string, Leave]> = [
    ["el cambio de comités", moveToPixel],
    ["la salida por el cierre de permanencia", leaveA3],
  ];

  /** Los retiros por cierre de pertenencia que anotó la auditoría: comité y rol. */
  async function removalsByClosing(): Promise<Array<[string, string]>> {
    const trail = await auditRows("committee-representative.set");
    return trail
      .filter((row) => (row.after as { cause?: string }).cause === "membership-closed")
      .map((row) => [row.entityId, (row.before as { role: string }).role]);
  }

  it.each(
    singleCommitteeDepartures,
  )("quien representa dos comités y sale de uno por %s conserva la representación del otro", async (_case, leave) => {
    const departure = await readyToAppoint();
    await seedCommitteeMembership(departure.holder, departure.pixel, departure.termId);
    const base = { termId: departure.termId, personId: departure.holder };
    await setRepresentativeAs(departure.gh, {
      ...base,
      committeeId: departure.a3,
      role: "TITULAR",
    });
    await setRepresentativeAs(departure.gh, {
      ...base,
      committeeId: departure.pixel,
      role: "SUPLENTE",
    });

    await leave(departure);

    expect(await staysInCommittee(departure)).toBe(false);
    expect(await representatives(departure.termId, departure.a3)).toEqual([]);
    expect(await representatives(departure.termId, departure.pixel)).toEqual([
      ["SUPLENTE", departure.holder],
    ]);
    // La auditoría retira solo la del comité que se cerró.
    expect(await removalsByClosing()).toEqual([[departure.a3, "TITULAR"]]);
  });

  it("cerrar la pertenencia de un término no toca la representación del mismo comité en el otro", async () => {
    const departure = await readyToAppoint();
    const next = await seedTerm(nextTermCode(currentTermCode()));
    await seedCommitteeMembership(departure.holder, departure.a3, next);
    const base = {
      committeeId: departure.a3,
      role: "TITULAR" as const,
      personId: departure.holder,
    };
    await setRepresentativeAs(departure.gh, { ...base, termId: departure.termId });
    await setRepresentativeAs(departure.gh, { ...base, termId: next });

    // Un cambio de comité aprobado escribe las pertenencias del término siguiente por este comando.
    await setCommitteeMembershipsAs(departure.gh, departure.holder, next, [
      { committeeId: departure.pixel },
    ]);

    expect(await representatives(next, departure.a3)).toEqual([]);
    expect(await staysInCommittee(departure)).toBe(true);
    expect(await representatives(departure.termId, departure.a3)).toEqual([
      ["TITULAR", departure.holder],
    ]);
  });
});
