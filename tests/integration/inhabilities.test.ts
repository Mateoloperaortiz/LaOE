import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import {
  addAppointmentAs,
  addMacroeventDirectorAs,
  recordSanctionAs,
  setCommitteeMembershipsAs,
  setMemberRolesAs,
} from "@/modules/people";
import { leadershipContext } from "@/modules/people/domain/inhabilities";
import { loadPeopleFacts, loadTermFacts } from "@/modules/permanence";
import { t, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedEdition,
  seedEvent,
  seedMember,
  seedMembership,
  seedMembershipTerm,
  seedPerson,
  seedTerm,
} from "../factories";
import { ghActor } from "../helpers/gh";
import { auditRows } from "../helpers/records";
import { truncateAll } from "./db";

// Inhabilidades y topes al nombrar cargos (Regl. art. 11 y 27; ADR-060): entre comités,
// macroeventos y junta; nuevos sin aval; inhabilidad viva; ADMIN fuerza con motivo y queda
// auditado.

const allCapabilities = { isAdmin: true, allCapabilities: true };
const [
  officeBan,
  boardSeat,
  newMember,
  twoMacroevents,
  twoGenerals,
  ,
  tooManyRoles,
  needsCoDirection,
] = tList("T-2281");

/** Un activo veterano: su primer término es anterior al actual. */
async function veteran(email: string): Promise<string> {
  const old = await seedTerm("2025-1");
  const personId = await seedPerson(email);
  await seedMembership(personId, old);
  return personId;
}

async function editionOf(slug: string): Promise<string> {
  const eventId = await seedEvent(slug, slug, { publicationStatus: "PUBLISHED" });
  return seedEdition(eventId, "2026", "2026", { startsAt: new Date("2026-10-20T14:00:00Z") });
}

describe("inhabilidades y topes de cargos", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("no deja ser General de dos comités ni dos cargos sin codirección; ADMIN fuerza con motivo auditado", async () => {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const pixel = await seedCommittee("pixel", "PIXEL");
    const gala = await veteran("gala@eafit.edu.co");
    await seedCommitteeMembership(gala, a3, termId, "GENERAL");

    const rows = (second: { roleCode: string; coDirector: boolean }) => [
      { committeeId: a3, roles: [{ roleCode: "GENERAL", coDirector: false }] },
      { committeeId: pixel, roles: [second] },
    ];
    await expect(
      setCommitteeMembershipsAs(
        SYSTEM_ACTOR,
        gala,
        termId,
        rows({ roleCode: "GENERAL", coDirector: true }),
      ),
    ).rejects.toThrow(twoGenerals);
    await expect(
      setCommitteeMembershipsAs(
        SYSTEM_ACTOR,
        gala,
        termId,
        rows({ roleCode: "LOGISTICA", coDirector: false }),
      ),
    ).rejects.toThrow(needsCoDirection);
    // Con codirección sí; y la dirección del comité pasa por la misma guarda.
    await setCommitteeMembershipsAs(
      SYSTEM_ACTOR,
      gala,
      termId,
      rows({ roleCode: "LOGISTICA", coDirector: true }),
    );
    await expect(
      setMemberRolesAs(SYSTEM_ACTOR, { committeeId: pixel, termId }, allCapabilities, {
        personId: gala,
        roles: [{ roleCode: "LOGISTICA", coDirector: false }],
      }),
    ).rejects.toThrow(needsCoDirection);

    // Forzado con motivo: se nombra y queda la excepción auditada.
    await setCommitteeMembershipsAs(
      SYSTEM_ACTOR,
      gala,
      termId,
      rows({ roleCode: "GENERAL", coDirector: true }),
      { reason: "Decisión de la junta del 2026-09-13" },
    );
    const [audit] = await auditRows("inhabilities.overridden", gala);
    expect(audit?.after).toMatchObject({
      termId,
      codes: ["TWO_GENERAL"],
      reason: "Decisión de la junta del 2026-09-13",
    });
  });

  it("la junta no convive con la mesa, un nuevo no recibe cargo de mesa sin aval y la inhabilidad viva bloquea", async () => {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const presidency = await veteran("presi@eafit.edu.co");
    await seedCommitteeMembership(presidency, a3, termId, "GENERAL");
    await expect(
      addAppointmentAs(SYSTEM_ACTOR, presidency, { kind: "PRESIDENT", termId }),
    ).rejects.toThrow(boardSeat);
    // GH no es junta: se puede.
    await addAppointmentAs(SYSTEM_ACTOR, presidency, { kind: "GH_DIRECTOR", termId });
    await addAppointmentAs(
      SYSTEM_ACTOR,
      presidency,
      { kind: "PRESIDENT", termId },
      { reason: "Transición" },
    );

    const newcomer = await seedMember("nuevo@eafit.edu.co");
    await expect(
      setCommitteeMembershipsAs(SYSTEM_ACTOR, newcomer, termId, [
        { committeeId: a3, roles: [{ roleCode: "LOGISTICA", coDirector: false }] },
      ]),
    ).rejects.toThrow(newMember);
    // La mesa de un comité nuevo se reporta como activa, y eso no la exime del aval (ADR-209).
    await seedMembershipTerm(newcomer, termId, false, { reportAsVeteran: true });
    await expect(
      setCommitteeMembershipsAs(SYSTEM_ACTOR, newcomer, termId, [
        { committeeId: a3, roles: [{ roleCode: "LOGISTICA", coDirector: false }] },
      ]),
    ).rejects.toThrow(newMember);

    const sanctioned = await veteran("sancionada@eafit.edu.co");
    await recordSanctionAs(
      await ghActor(),
      sanctioned,
      {
        termId,
        kind: "OFFICE_BAN",
        cause: "Inhabilidad de prueba",
        occurredOn: todayKey(),
      },
      { by: "GH" },
    );
    await expect(
      addAppointmentAs(SYSTEM_ACTOR, sanctioned, { kind: "VP_FINANCE", termId }),
    ).rejects.toThrow(officeBan);
    await expect(
      setCommitteeMembershipsAs(SYSTEM_ACTOR, sanctioned, termId, [
        { committeeId: a3, roles: [{ roleCode: "FINANCIERO", coDirector: false }] },
      ]),
    ).rejects.toThrow(officeBan);
    // Como Miembro sí entra.
    await setCommitteeMembershipsAs(SYSTEM_ACTOR, sanctioned, termId, [{ committeeId: a3 }]);
  });

  it("cuenta los cargos de macroevento: dos cargos exigen codirección y nadie dirige dos macroeventos", async () => {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const inventiva = await editionOf("inventiva");
    const diasEafit = await editionOf("dias-eafit");
    const gala = await veteran("gala@eafit.edu.co");
    await seedCommitteeMembership(gala, a3, termId, "GENERAL");

    await expect(
      addMacroeventDirectorAs(SYSTEM_ACTOR, {
        editionId: inventiva,
        termId,
        personId: gala,
        roleCode: "LOGISTICA",
      }),
    ).rejects.toThrow(needsCoDirection);
    await addMacroeventDirectorAs(SYSTEM_ACTOR, {
      editionId: inventiva,
      termId,
      personId: gala,
      roleCode: "LOGISTICA",
      coDirector: true,
    });
    const error = await addMacroeventDirectorAs(SYSTEM_ACTOR, {
      editionId: diasEafit,
      termId,
      personId: gala,
      roleCode: "SEGURIDAD",
      coDirector: true,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).message).toBe(
      t("T-2282", { motivos: [twoMacroevents, tooManyRoles].join("; ") }),
    );
  });
});

// Quién es nuevo en un término, según la guarda de cargos (`leadershipContext`) y según la
// permanencia (`personStanding`). Nuevo es quien ingresó en este término o retoma como nuevo (Est.
// art. 5 par. 1; ADR-060). Para la permanencia, que GH lo reporte como activo lo saca de nuevo;
// para la guarda de cargos no: las dos lecturas difieren solo en esa marca. No es el «nuevo» de la
// agenda, el check-in «solo nuevos» y el onboarding, que miran solo el término de ingreso.
describe("quién es nuevo en el término, para la guarda de cargos y para la permanencia", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  const cases = [
    {
      title: "quien ingresó en este término es nuevo",
      entered: "este",
      generalRow: null,
      isNew: true,
      isNewForSeat: true,
    },
    {
      title: "quien ingresó en un término anterior no es nuevo",
      entered: "anterior",
      generalRow: null,
      isNew: false,
      isNewForSeat: false,
    },
    {
      title: "quien retoma como nuevo es nuevo aunque haya ingresado en un término anterior",
      entered: "anterior",
      generalRow: { resumedNew: true, reportAsVeteran: false },
      isNew: true,
      isNewForSeat: true,
    },
    {
      title:
        "quien ingresó en este término y GH reporta como activo no es nuevo para la permanencia, pero sí para un cargo de mesa",
      entered: "este",
      generalRow: { resumedNew: false, reportAsVeteran: true },
      isNew: false,
      isNewForSeat: true,
    },
    {
      title:
        "quien retoma como nuevo y GH reporta como activo no es nuevo para la permanencia, pero sí para un cargo de mesa",
      entered: "anterior",
      generalRow: { resumedNew: true, reportAsVeteran: true },
      isNew: false,
      isNewForSeat: true,
    },
    {
      title: "una fila del término sin ninguna de las dos marcas no hace nuevo a nadie",
      entered: "anterior",
      generalRow: { resumedNew: false, reportAsVeteran: false },
      isNew: false,
      isNewForSeat: false,
    },
  ] as const;

  it.each(cases)("$title", async (scene) => {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const personId =
      scene.entered === "este"
        ? await seedMember("persona@eafit.edu.co")
        : await veteran("persona@eafit.edu.co");
    await seedCommitteeMembership(personId, a3, termId);
    if (scene.generalRow) {
      await seedMembershipTerm(personId, termId, false, scene.generalRow);
    }

    // La permanencia: con qué condición llega la persona al cálculo.
    const facts = await loadTermFacts(termId);
    if (!facts) throw new Error("sin hechos");
    const [person] = await loadPeopleFacts(facts, [personId]);
    expect(person?.isNew).toBe(scene.isNew);

    // La guarda de cargos: lo que lee, y lo que hace el comando con eso. Un nuevo no recibe cargo de
    // mesa sin aval.
    expect((await leadershipContext(getDb(), personId, termId)).isNew).toBe(scene.isNewForSeat);
    const verdict = await setCommitteeMembershipsAs(SYSTEM_ACTOR, personId, termId, [
      { committeeId: a3, roles: [{ roleCode: "LOGISTICA", coDirector: false }] },
    ]).then(
      () => "nombrado",
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    expect(verdict).toBe(scene.isNewForSeat ? t("T-2282", { motivos: newMember }) : "nombrado");
  });

  it("sin membresía ni fila del término, la guarda no cuenta a la persona como nueva", async () => {
    const termId = await seedTerm();
    const personId = await seedPerson("sin-membresia@eafit.edu.co");
    expect((await leadershipContext(getDb(), personId, termId)).isNew).toBe(false);
  });
});
