import { and, desc, eq, isNull } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { adminAreaRoles } from "@/app/_authz/admin-area";
import { closeDb } from "@/db/client";
import { advisoryLock } from "@/db/locks";
import { interaction, task } from "@/modules/crm/schema";
import {
  addCommitteeMemberAs,
  anonymizePersonAs,
  endMembershipAs,
  listCommitteesMissingRequiredRoles,
  listMyCommitteeCapabilities,
  requestCommitteeRemovalAs,
  requestDeletionAs,
  searchCommitteeMembers,
  searchEligibleMembers,
  setCommitteeMemberships,
  setMemberRolesAs,
} from "@/modules/people";
import { addCommitteeMember } from "@/modules/people/domain/committee-direction";
import { getCurrentMembership } from "@/modules/people/domain/committee-memberships";
import { endMembership } from "@/modules/people/domain/membership";
import { committeeMembership, committeeRoleAssignment } from "@/modules/people/schema";
import { auditLog } from "@/modules/system/schema";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedMembership,
  seedPerson,
  seedTerm,
  seedVeteran,
} from "../factories";
import { actor, memberActor } from "../factories/actor";
import { copyPattern } from "../helpers/copy";
import {
  firstThenSecond,
  heldThenSettled,
  holdCommand,
  holdTransaction,
  outcome,
} from "../helpers/locks";
import { drainOutbox } from "../helpers/outbox";
import { auditRows, outboxRows } from "../helpers/records";
import { db, truncateAll } from "./db";

// La dirección del comité por áreas (ADR-058): capacidades derivadas de los cargos, alerta de cargos
// obligatorios, elegibles para entrar, y los comandos con eje comité con cada una de sus guardas.

interface Fixture {
  termId: string;
  a3: string;
  pixel: string;
  general: string;
  gh: string;
  logistics: string;
  member: string;
  newbie: string;
}

async function seedFixture(): Promise<Fixture> {
  const termId = await seedTerm();
  const a3 = await seedCommittee("a3", "A3");
  const pixel = await seedCommittee("pixel", "PIXEL");
  await seedCommittee("ius", "IUS");
  const general = await seedMember("general@eafit.edu.co", {
    firstName: "Gala",
    lastName: "General",
  });
  const gh = await seedMember("gh@eafit.edu.co", { firstName: "Gema", lastName: "Humana" });
  const logistics = await seedMember("logistica@eafit.edu.co", {
    firstName: "Lucho",
    lastName: "Logi",
  });
  const member = await seedVeteran("miembro@eafit.edu.co", {
    firstName: "Mila",
    lastName: "Miembro",
  });
  const newbie = await seedMember("nuevo@eafit.edu.co", { firstName: "Nico", lastName: "Nuevo" });
  await seedCommitteeMembership(general, a3, termId, "GENERAL");
  await seedCommitteeMembership(gh, a3, termId, "GESTION_HUMANA");
  await seedCommitteeMembership(logistics, a3, termId, "LOGISTICA");
  await seedCommitteeMembership(member, a3, termId);
  await seedCommitteeMembership(member, pixel, termId);
  return { termId, a3, pixel, general, gh, logistics, member, newbie };
}

const director = { isAdmin: false, allCapabilities: false };
const admin = { isAdmin: true, allCapabilities: true };

beforeEach(truncateAll);
afterAll(closeDb);

describe("capacidades por cargo", () => {
  it("deriva las capacidades de los cargos vivos de dirección con membresía que opera", async () => {
    const fixture = await seedFixture();
    const [ghA3] = await listMyCommitteeCapabilities(fixture.gh, fixture.termId);
    expect(ghA3?.committee.slug).toBe("a3");
    expect(ghA3?.capabilities).toEqual(["ROSTER", "PERMANENCE"]);
    expect(ghA3?.isGeneral).toBe(false);
    const [generalA3] = await listMyCommitteeCapabilities(fixture.general, fixture.termId);
    expect(generalA3?.capabilities).toHaveLength(9);
    expect(generalA3?.isGeneral).toBe(true);
    expect(await listMyCommitteeCapabilities(fixture.member, fixture.termId)).toEqual([]);

    // En licencia se conservan las capacidades del cargo de mesa sobre su comité (Regl. art. 27
    // par. 6; ADR-060); una membresía terminada no opera.
    const onLeave = await seedPerson("licencia@eafit.edu.co");
    await seedMembership(onLeave, fixture.termId, "ON_LEAVE");
    await seedCommitteeMembership(onLeave, fixture.pixel, fixture.termId, "GENERAL");
    expect((await listMyCommitteeCapabilities(onLeave, fixture.termId))[0]).toMatchObject({
      isGeneral: true,
    });
    const inactive = await seedPerson("baja@eafit.edu.co", { stage: "ALUMNI" });
    await seedMembership(inactive, fixture.termId, "INACTIVE");
    await seedCommitteeMembership(inactive, fixture.pixel, fixture.termId, "FINANCIERO");
    expect(await listMyCommitteeCapabilities(inactive, fixture.termId)).toEqual([]);
  });

  it("avisa qué comités con gente quedaron sin un cargo obligatorio", async () => {
    const fixture = await seedFixture();
    const missing = await listCommitteesMissingRequiredRoles(fixture.termId);
    expect(missing.map((row) => [row.committee.slug, row.missing.map((r) => r.roleCode)])).toEqual([
      ["a3", ["FINANCIERO"]],
      ["pixel", ["GENERAL", "FINANCIERO"]],
    ]);
  });

  it("busca elegibles activos que no estén ya en el comité, sin correo", async () => {
    const fixture = await seedFixture();
    const found = await searchEligibleMembers(fixture.a3, fixture.termId, "Nico");
    expect(found.map((row) => [row.fullName, row.committeeCount])).toEqual([["Nico Nuevo", 0]]);
    expect(found[0]).not.toHaveProperty("email");
    expect(await searchEligibleMembers(fixture.a3, fixture.termId, "Gema")).toEqual([]);
    expect(
      (await searchEligibleMembers(fixture.pixel, fixture.termId, "Gema")).map(
        (r) => r.committeeCount,
      ),
    ).toEqual([1]);
  });

  it("la paleta de la dirección busca solo en los comités que recibe, por nombre y sin correo", async () => {
    const fixture = await seedFixture();
    const inA3 = await searchCommitteeMembers("Mila", [fixture.a3], fixture.termId);
    expect(inA3).toEqual([
      { id: fixture.member, fullName: "Mila Miembro", committeeId: fixture.a3 },
    ]);
    expect(inA3[0]).not.toHaveProperty("email");
    expect(
      await searchCommitteeMembers("Nico", [fixture.a3, fixture.pixel], fixture.termId),
    ).toEqual([]);
    expect(
      (await searchCommitteeMembers("Mila", [fixture.a3, fixture.pixel], fixture.termId))
        .map((row) => row.committeeId)
        .sort(),
    ).toEqual([fixture.a3, fixture.pixel].sort());
    expect(await searchCommitteeMembers("Mila", [], fixture.termId)).toEqual([]);
  });
});

describe("agregar, cargos y pedido de retiro", () => {
  it("GH agrega miembros con cupo y activos; los cargos de dirección los da el General", async () => {
    const fixture = await seedFixture();
    const scope = { committeeId: fixture.a3, termId: fixture.termId };
    await expect(
      addCommitteeMemberAs(actor(fixture.member), scope, director, {
        personId: fixture.newbie,
        roles: [],
      }),
    ).rejects.toMatchObject({ message: expect.stringMatching(copyPattern("T-2162")) });
    await expect(
      addCommitteeMemberAs(actor(fixture.gh), scope, director, {
        personId: fixture.newbie,
        roles: [{ roleCode: "LOGISTICA", coDirector: false }],
      }),
    ).rejects.toMatchObject({ message: expect.stringContaining(t("T-2167")) });

    const added = await addCommitteeMemberAs(actor(fixture.gh), scope, director, {
      personId: fixture.newbie,
      roles: [],
    });
    expect(added.revived).toBe(false);
    await expect(
      addCommitteeMemberAs(actor(fixture.gh), scope, director, {
        personId: fixture.newbie,
        roles: [],
      }),
    ).rejects.toMatchObject({ message: expect.stringMatching(copyPattern("T-2165")) });

    const onLeave = await seedPerson("licencia@eafit.edu.co");
    await seedMembership(onLeave, fixture.termId, "ON_LEAVE");
    await expect(
      addCommitteeMemberAs(actor(fixture.gh), scope, director, { personId: onLeave, roles: [] }),
    ).rejects.toMatchObject({ message: expect.stringContaining(t("T-2164")) });

    const full = await seedMember("lleno@eafit.edu.co", { firstName: "Lleno", lastName: "Total" });
    for (const id of [fixture.pixel, await seedCommittee("cigma"), await seedCommittee("eco")]) {
      await seedCommitteeMembership(full, id, fixture.termId);
    }
    await expect(
      addCommitteeMemberAs(actor(fixture.gh), scope, director, { personId: full, roles: [] }),
    ).rejects.toMatchObject({ message: expect.stringMatching(copyPattern("T-2166", { max: 3 })) });

    // El General nombra con cargos, y el cargo principal derivado queda en la pertenencia.
    const co = await seedVeteran("co@eafit.edu.co", { firstName: "Cora", lastName: "Codi" });
    await addCommitteeMemberAs(actor(fixture.general), scope, director, {
      personId: co,
      roles: [
        { roleCode: "MERCADEO", coDirector: false },
        { roleCode: "GENERAL", coDirector: true },
      ],
    });
    const mine = await getCurrentMembership(co);
    expect(mine.committees.map((item) => item.roleCode)).toEqual(["GENERAL"]);
    // Publicidad quedó retirado del catálogo de comités: no se nombra nuevo.
    await expect(
      setMemberRolesAs(actor(fixture.general), scope, director, {
        personId: co,
        roles: [{ roleCode: "PUBLICIDAD", coDirector: false }],
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(copyPattern("T-2212", { nuevo: "Mercadeo" })),
    });
    const [audit] = await auditRows("committee-membership.added")
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect(audit?.entityId).toBe(co);
    const events = await outboxRows("committee-membership.changed");
    expect(events.length).toBeGreaterThanOrEqual(2);
  });

  // ADR-118 por «Agregar»: el estado y el cupo se leen con la fila de la membresía tomada, la misma
  // que toman la baja y el cambio de comités.
  const DEPARTURE = {
    endReason: "RESIGNATION",
    memorialConsent: false,
    contactConsent: false,
  } as const;

  async function liveOf(personId: string): Promise<string[]> {
    const rows = await db()
      .select({ committeeId: committeeMembership.committeeId })
      .from(committeeMembership)
      .where(and(eq(committeeMembership.personId, personId), isNull(committeeMembership.leftAt)));
    return rows.map((row) => row.committeeId).sort();
  }

  it("si la baja entra primero, el «Agregar» que hacía cola responde que la persona no está activa", async () => {
    const fixture = await seedFixture();
    const scope = { committeeId: fixture.a3, termId: fixture.termId };
    const held = await holdCommand(actor(fixture.gh), (ctx) =>
      endMembership(ctx, fixture.newbie, DEPARTURE),
    );
    const { during, after } = await heldThenSettled(held, () =>
      addCommitteeMemberAs(actor(fixture.gh), scope, director, {
        personId: fixture.newbie,
        roles: [],
      }),
    );

    expect(during).toBe("hizo cola");
    expect(after).toEqual({
      status: "rejected",
      reason: new DomainError(t("T-2164"), "personId"),
    });
    expect(await liveOf(fixture.newbie)).toEqual([]);
  });

  it("si el «Agregar» entra primero, la baja que hacía cola cierra también esa pertenencia", async () => {
    const fixture = await seedFixture();
    const scope = { committeeId: fixture.a3, termId: fixture.termId };
    const held = await holdCommand(actor(fixture.gh), (ctx) =>
      addCommitteeMember(ctx, scope, director, { personId: fixture.newbie, roles: [] }),
    );
    const { during, after } = await heldThenSettled(held, () =>
      endMembershipAs(actor(fixture.gh), fixture.newbie, DEPARTURE),
    );

    expect(during).toBe("hizo cola");
    expect(outcome(after)).toBe("ok");
    expect(await liveOf(fixture.newbie)).toEqual([]);
  });

  it("si GH saca a la persona del comité primero, el cambio de cargos que hacía cola responde que ya no es del comité (DT-325)", async () => {
    const fixture = await seedFixture();
    const scope = { committeeId: fixture.a3, termId: fixture.termId };
    // Mila está en A3 y PIXEL. GH la deja solo en PIXEL: queda escrito y sin confirmar.
    const held = await holdCommand(actor(fixture.gh), (ctx) =>
      setCommitteeMemberships(ctx, fixture.member, fixture.termId, [
        { committeeId: fixture.pixel },
      ]),
    );
    const { during, after } = await heldThenSettled(held, () =>
      setMemberRolesAs(actor(fixture.gh), scope, admin, {
        personId: fixture.member,
        roles: [{ roleCode: "MERCADEO", coDirector: false }],
      }),
    );

    expect(during).toBe("hizo cola");
    expect(after).toEqual({
      status: "rejected",
      reason: new DomainError(t("T-2173"), "personId"),
    });
    const live = await db()
      .select({ roleCode: committeeRoleAssignment.roleCode })
      .from(committeeRoleAssignment)
      .where(
        and(
          eq(committeeRoleAssignment.personId, fixture.member),
          eq(committeeRoleAssignment.committeeId, fixture.a3),
          isNull(committeeRoleAssignment.endedAt),
        ),
      );
    expect(live).toEqual([]);
  });

  it("si anonimizan a la persona mientras la dirección le cambia los cargos, la anonimización hace cola y los dos terminan, sin interbloqueo (DT-325)", async () => {
    const fixture = await seedFixture();
    const scope = { committeeId: fixture.a3, termId: fixture.termId };
    await requestDeletionAs(actor(fixture.member));
    // El cambio de cargos ya tomó la fila de la membresía de Mila y se detiene en el consultivo de las
    // inhabilidades, antes de escribir el cargo, que es lo que referencia su fila de `person`.
    const held = await holdTransaction((tx) => advisoryLock(tx, `leadership:${fixture.member}`));

    const [changed, anonymized] = await firstThenSecond(
      held,
      () =>
        setMemberRolesAs(actor(fixture.gh), scope, admin, {
          personId: fixture.member,
          roles: [{ roleCode: "MERCADEO", coDirector: false }],
        }),
      () => anonymizePersonAs(actor(fixture.gh), fixture.member),
    );

    expect([outcome(changed), outcome(anonymized)]).toEqual(["ok", "ok"]);
    // La anonimización entró después: cierra las pertenencias y, con ellas, el cargo recién puesto.
    expect(await liveOf(fixture.member)).toEqual([]);
    const live = await db()
      .select({ roleCode: committeeRoleAssignment.roleCode })
      .from(committeeRoleAssignment)
      .where(
        and(
          eq(committeeRoleAssignment.personId, fixture.member),
          isNull(committeeRoleAssignment.endedAt),
        ),
      );
    expect(live).toEqual([]);
  });

  it("dos «Agregar» a la vez de la misma persona no la dejan con un comité de más (DT-209 c)", async () => {
    const fixture = await seedFixture();
    const cigma = await seedCommittee("cigma", "CIGMA");
    const eco = await seedCommittee("eco", "ECO");
    // Mila ya está en A3 y PIXEL: le queda un cupo de los tres.
    const held = await holdCommand(actor(fixture.gh), (ctx) =>
      addCommitteeMember(ctx, { committeeId: cigma, termId: fixture.termId }, admin, {
        personId: fixture.member,
        roles: [],
      }),
    );
    const { during, after } = await heldThenSettled(held, () =>
      addCommitteeMemberAs(actor(fixture.gh), { committeeId: eco, termId: fixture.termId }, admin, {
        personId: fixture.member,
        roles: [],
      }),
    );

    expect(during).toBe("hizo cola");
    expect(outcome(after)).toMatch(copyPattern("T-2166", { max: 3 }));
    expect(await liveOf(fixture.member)).toEqual([fixture.a3, fixture.pixel, cigma].sort());
  });

  it("cambia cargos con sus guardas: propia fila, dirección, obligatorios y titular repetido", async () => {
    const fixture = await seedFixture();
    const scope = { committeeId: fixture.a3, termId: fixture.termId };
    const logistics = [{ roleCode: "LOGISTICA", coDirector: false }];
    await expect(
      setMemberRolesAs(actor(fixture.gh), scope, director, {
        personId: fixture.member,
        roles: logistics,
      }),
    ).rejects.toMatchObject({ message: expect.stringContaining(t("T-2167")) });
    await expect(
      setMemberRolesAs(actor(fixture.general), scope, director, {
        personId: fixture.general,
        roles: [],
      }),
    ).rejects.toMatchObject({ message: expect.stringContaining(t("T-2163")) });
    await expect(
      setMemberRolesAs(actor(fixture.general), scope, director, {
        personId: fixture.newbie,
        roles: [],
      }),
    ).rejects.toMatchObject({ message: expect.stringContaining(t("T-2173")) });

    // Un segundo titular de Logística choca; la codirección convive.
    await expect(
      setMemberRolesAs(actor(fixture.general), scope, director, {
        personId: fixture.member,
        roles: logistics,
      }),
    ).rejects.toMatchObject({
      message: expect.stringContaining(t("T-452", { comité: "A3", cargo: "Logística" })),
    });
    const changed = await setMemberRolesAs(actor(fixture.general), scope, director, {
      personId: fixture.member,
      roles: [{ roleCode: "LOGISTICA", coDirector: true }],
    });
    expect(changed).toEqual({ changed: true });
    expect(
      await setMemberRolesAs(actor(fixture.general), scope, director, {
        personId: fixture.member,
        roles: [{ roleCode: "LOGISTICA", coDirector: true }],
      }),
    ).toEqual({ changed: false });

    // Nombrar Financiero titular; el General no puede dejar el cargo obligatorio vacío, ADMIN sí.
    await setMemberRolesAs(actor(fixture.general), scope, director, {
      personId: fixture.member,
      roles: [{ roleCode: "FINANCIERO", coDirector: false }],
    });
    expect(await listCommitteesMissingRequiredRoles(fixture.termId)).toEqual([
      expect.objectContaining({
        missing: [
          { roleCode: "GENERAL", roleLabel: "General" },
          { roleCode: "FINANCIERO", roleLabel: "Financiero" },
        ],
      }),
    ]);
    await expect(
      setMemberRolesAs(actor(fixture.general), scope, director, {
        personId: fixture.member,
        roles: [],
      }),
    ).rejects.toMatchObject({
      message: expect.stringContaining(t("T-2168", { cargo: "Financiero" })),
    });
    await setMemberRolesAs(actor(fixture.general), scope, admin, {
      personId: fixture.member,
      roles: [],
    });
    const rows = await db()
      .select({ roleCode: committeeMembership.roleCode })
      .from(committeeMembership)
      .where(
        and(
          eq(committeeMembership.personId, fixture.member),
          eq(committeeMembership.committeeId, fixture.a3),
        ),
      );
    expect(rows[0]?.roleCode).toBe("MIEMBRO");
    const assignments = await db()
      .select()
      .from(committeeRoleAssignment)
      .where(
        and(
          eq(committeeRoleAssignment.personId, fixture.member),
          eq(committeeRoleAssignment.committeeId, fixture.a3),
        ),
      );
    expect(assignments.every((row) => row.endedAt !== null)).toBe(true);
    const audits = await auditRows("committee-roles.set");
    expect(audits.length).toBe(3);
  });

  it("pide a GH un retiro: tarea sin responsable, idempotente, y línea de tiempo", async () => {
    const fixture = await seedFixture();
    const scope = { committeeId: fixture.a3, termId: fixture.termId };
    await expect(
      requestCommitteeRemovalAs(actor(fixture.gh), scope, director, {
        personId: fixture.gh,
        reason: "Me voy",
      }),
    ).rejects.toBeInstanceOf(DomainError);
    await requestCommitteeRemovalAs(actor(fixture.gh), scope, director, {
      personId: fixture.member,
      reason: "No volvió a las reuniones",
    });
    await drainOutbox();
    const tasks = await db().select().from(task).where(eq(task.personId, fixture.member));
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ kind: "COMMITTEE_REMOVAL", status: "OPEN", assigneeId: null });
    expect(tasks[0]?.title).toContain("Mila Miembro");
    expect(tasks[0]?.title).toContain("A3");
    expect(tasks[0]?.dueAt).not.toBeNull();

    await requestCommitteeRemovalAs(actor(fixture.gh), scope, director, {
      personId: fixture.member,
      reason: "No volvió a las reuniones",
    });
    await drainOutbox();
    expect(await db().select().from(task).where(eq(task.personId, fixture.member))).toHaveLength(1);
    const notes = await db()
      .select({ summary: interaction.summary })
      .from(interaction)
      .where(eq(interaction.personId, fixture.member));
    expect(
      notes.some((row) =>
        row.summary.includes(t("T-2171", { comité: "A3", motivo: "No volvió a las reuniones" })),
      ),
    ).toBe(true);
    const still = await db()
      .select({ leftAt: committeeMembership.leftAt })
      .from(committeeMembership)
      .where(
        and(
          eq(committeeMembership.personId, fixture.member),
          eq(committeeMembership.committeeId, fixture.a3),
        ),
      );
    expect(still[0]?.leftAt).toBeNull();
  });
});

describe("roles del área de administración", () => {
  it("la dirección entra al admin con su comité y sus capacidades; un miembro no", async () => {
    const fixture = await seedFixture();
    const gh = await adminAreaRoles(memberActor(fixture.gh));
    expect(gh.any).toBe(true);
    expect(
      gh.committees.map((item) => [item.committee.slug, item.capabilities, item.isLeader]),
    ).toEqual([["a3", ["ROSTER", "PERMANENCE"], false]]);
    const member = await adminAreaRoles(memberActor(fixture.member));
    expect(member).toMatchObject({ any: false, committees: [] });
  });
});
