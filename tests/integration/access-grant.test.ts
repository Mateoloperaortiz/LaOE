import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { grantPermission, grantPermissionAs, revokePermission } from "@/modules/identity";
import {
  consumeAccessGrant,
  issueAccessGrant,
  issueAccessGrantAs,
  resolveAccessGrant,
} from "@/modules/identity/domain/access-grant";
import { findPasswordHash, signInWithPassword } from "@/modules/identity/domain/password";
import { hashToken, verifyPassword } from "@/modules/identity/domain/pure";
import { createSession, resolveActor } from "@/modules/identity/domain/session";
import { accessGrant, credential, permission, session } from "@/modules/identity/schema";
import {
  applyRosterImportAs,
  changeMembershipStatus,
  createRosterPreviewAs,
  endMembershipAs,
} from "@/modules/people";
import { endMembership } from "@/modules/people/domain/membership";
import { membership, person } from "@/modules/people/schema";
import { term } from "@/modules/terms/schema";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { seedCommittee, seedCredential } from "../factories";
import { seedAccount } from "../helpers/accounts";
import {
  backendPid,
  deferred,
  firstThenSecond,
  heldThenSettled,
  holdCommand,
  holdPerson,
  outcome,
  whileHeld,
} from "../helpers/locks";
import { drainOutbox } from "../helpers/outbox";
import { warmPool } from "../helpers/pool";
import { auditRows, outboxRows } from "../helpers/records";
import { db, truncateAll } from "./db";

// Enlace de un solo uso que emite la junta (ADR-051).

const PASSWORD = "trapecio verde 41";

/** El nombre sale en el enlace y en su auditoría. */
const seedMember = (email: string, status?: "ACTIVE" | "INACTIVE") =>
  seedAccount(email, status, "Camila");

const DEPARTURE = {
  endReason: "RESIGNATION",
  memorialConsent: false,
  contactConsent: false,
} as const;

async function linksOf(personId: string): Promise<number> {
  const rows = await db().select().from(accessGrant).where(eq(accessGrant.personId, personId));
  return rows.length;
}

async function permissionOf(personId: string): Promise<string> {
  const [row] = await db()
    .select({ id: permission.id })
    .from(permission)
    .where(eq(permission.personId, personId));
  if (!row) throw new Error("permiso");
  return row.id;
}

/** Un comité sin publicar, que es como nace una fila de `committee`. */
function seedDraftCommittee(slug: string): Promise<string> {
  return seedCommittee(slug, `Comité ${slug}`, { publicationStatus: "DRAFT" });
}

/** Miembro activo con sus permisos técnicos, concedidos por el comando de permisos. */
async function seedMemberWith(
  email: string,
  ...grants: Array<"ADMIN" | "BOARD" | { leaderOf: string }>
): Promise<string> {
  const personId = await seedMember(email);
  for (const grant of grants) {
    await grantPermissionAs(
      SYSTEM_ACTOR,
      typeof grant === "string"
        ? { email, code: grant }
        : { email, code: "COMMITTEE_LEADER", committeeId: grant.leaderOf },
    );
  }
  return personId;
}

async function putOnLeave(personId: string): Promise<void> {
  await db()
    .update(membership)
    .set({ status: "ON_LEAVE" })
    .where(eq(membership.personId, personId));
}

/** El comando rechazó por la regla de privilegio y no dejó enlace, auditoría ni evento. */
async function expectNoPrivilegeGain(issuerId: string, recipientId: string): Promise<void> {
  const attempt = issueAccessGrantAs(
    { personId: issuerId, ip: null },
    { personId: recipientId, kind: "RECOVERY" },
  );
  await expect(attempt).rejects.toBeInstanceOf(DomainError);
  await expect(attempt).rejects.toThrow(t("T-3206"));
  expect(await db().select().from(accessGrant)).toHaveLength(0);
  expect(await auditRows("access-grant.issued")).toHaveLength(0);
  expect(await outboxRows("access-grant.issued")).toHaveLength(0);
}

describe("enlace de acceso", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("emite, audita y consume el enlace anterior de esa persona", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    const recipient = await seedMember("destino@eafit.edu.co");

    const first = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient, kind: "ACTIVATION" },
    );
    const second = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient, kind: "RECOVERY" },
    );

    expect(await resolveAccessGrant(first.token)).toBeNull();
    expect(await resolveAccessGrant(second.token)).toMatchObject({
      personId: recipient,
      kind: "RECOVERY",
      name: "Camila",
    });
    expect(await auditRows("access-grant.issued")).toHaveLength(2);
  });

  it("nunca guarda el token en claro", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    const recipient = await seedMember("destino@eafit.edu.co");

    const { token } = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient, kind: "ACTIVATION" },
    );

    const rows = await db().select().from(accessGrant);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("no deja emitir para uno mismo ni para quien no puede entrar", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    const retired = await seedMember("retirada@eafit.edu.co", "INACTIVE");

    await expect(
      issueAccessGrantAs({ personId: issuer, ip: null }, { personId: issuer, kind: "RECOVERY" }),
    ).rejects.toThrow();
    await expect(
      issueAccessGrantAs({ personId: issuer, ip: null }, { personId: retired, kind: "ACTIVATION" }),
    ).rejects.toThrow();
    expect(await db().select().from(accessGrant)).toHaveLength(0);
  });

  it("fija la contraseña, cierra las sesiones viejas y deja una sesión que sí resuelve", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    const recipient = await seedMember("destino@eafit.edu.co");
    // Una sesión anterior, como la de un celular perdido.
    const old = await createSession(db(), {
      personId: recipient,
      remember: true,
      userAgent: "viejo",
      ip: null,
    });
    const { token } = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient, kind: "RECOVERY" },
    );

    const result = await consumeAccessGrant({
      token,
      password: PASSWORD,
      ip: "10.0.0.9",
      userAgent: "vitest",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // La regresión que motivó la corrección de la regla 5: la sesión nueva tiene que resolver.
    expect((await resolveActor(result.token))?.personId).toBe(recipient);
    expect(await resolveActor(old.token)).toBeNull();
    const sessions = await db().select().from(session).where(eq(session.personId, recipient));
    expect(sessions).toHaveLength(1);
    const saved = await findPasswordHash(recipient);
    expect(saved).not.toBeNull();
    expect(await verifyPassword(saved ?? "", PASSWORD)).toBe(true);
    const [row] = await db().select().from(accessGrant);
    expect(row?.consumedAt).toBeInstanceOf(Date);
    expect(row?.consumedIp).toBe("10.0.0.9");
  });

  it("la contraseña nueva sirve para entrar por el ingreso normal", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    await seedMember("destino@eafit.edu.co");
    const [recipient] = await db()
      .select({ id: person.id })
      .from(person)
      .where(eq(person.email, "destino@eafit.edu.co"));
    const { token } = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient?.id ?? "", kind: "ACTIVATION" },
    );
    await consumeAccessGrant({ token, password: PASSWORD, ip: null, userAgent: null });

    const signIn = await signInWithPassword({
      email: "destino@eafit.edu.co",
      password: PASSWORD,
      ip: null,
      userAgent: null,
      remember: false,
    });

    expect(signIn.ok).toBe(true);
  });

  it("sirve una sola vez", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    const recipient = await seedMember("destino@eafit.edu.co");
    const { token } = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient, kind: "ACTIVATION" },
    );
    await consumeAccessGrant({ token, password: PASSWORD, ip: null, userAgent: null });

    const again = await consumeAccessGrant({
      token,
      password: "otra clave larga distinta",
      ip: null,
      userAgent: null,
    });

    expect(again).toEqual({ ok: false, reason: "INVALID" });
    // La segunda no pisó la primera contraseña.
    expect(await verifyPassword((await findPasswordHash(recipient)) ?? "", PASSWORD)).toBe(true);
  });

  it("una contraseña que no pasa las reglas deja el enlace vivo", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    const recipient = await seedMember("destino@eafit.edu.co");
    const { token } = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient, kind: "ACTIVATION" },
    );

    expect(
      await consumeAccessGrant({ token, password: "corta", ip: null, userAgent: null }),
    ).toEqual({
      ok: false,
      reason: "PASSWORD",
      problem: "SHORT",
    });
    expect(
      await consumeAccessGrant({ token, password: "camila y su clave", ip: null, userAgent: null }),
    ).toEqual({ ok: false, reason: "PASSWORD", problem: "PERSONAL" });

    expect(await resolveAccessGrant(token)).not.toBeNull();
    expect(await findPasswordHash(recipient)).toBeNull();
  });

  it("un enlace vencido, desconocido o de persona retirada no resuelve", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    const recipient = await seedMember("destino@eafit.edu.co");
    const { token } = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient, kind: "ACTIVATION" },
    );

    const inTwoHours = new Date(Date.now() + 2 * 60 * 60_000);
    expect(await resolveAccessGrant(token, inTwoHours)).toBeNull();
    expect(await resolveAccessGrant("un-token-inventado")).toBeNull();

    // Sale por la baja. El enlace sigue guardado: lo borra el handler cuando corre el outbox, y acá no
    // corre, así que lo que deja de resolver es la membresía.
    await endMembershipAs({ personId: issuer, ip: null }, recipient, {
      endReason: "OTHER",
      memorialConsent: false,
      contactConsent: false,
    });
    expect(await resolveAccessGrant(token)).toBeNull();
  });

  it("reemplaza la contraseña anterior cuando es una recuperación", async () => {
    const issuer = await seedMember("junta@eafit.edu.co");
    const recipient = await seedMember("destino@eafit.edu.co");
    await seedCredential(recipient, "la vieja larga");
    const { token } = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: recipient, kind: "RECOVERY" },
    );

    await consumeAccessGrant({ token, password: PASSWORD, ip: null, userAgent: null });

    const saved = (await findPasswordHash(recipient)) ?? "";
    expect(await verifyPassword(saved, PASSWORD)).toBe(true);
    expect(await verifyPassword(saved, "la vieja larga")).toBe(false);
    expect(await db().select().from(credential)).toHaveLength(1);
  });

  // Quien emite ve el enlace y puede entrar como su destinatario (amenaza aceptada de ADR-051): por
  // eso el enlace no le puede dar permisos que no tiene (ADR-113).
  describe("emitirlo no deja subir de privilegio", () => {
    it("la junta sin ADMIN no emite un enlace para una persona con ADMIN", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const admin = await seedMemberWith("admin@eafit.edu.co", "ADMIN");

      await expectNoPrivilegeGain(board, admin);
    });

    it("la junta no emite para quien lidera un comité que ella no lidera", async () => {
      const gemis = await seedDraftCommittee("gemis");
      const nexos = await seedDraftCommittee("nexos");
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD", { leaderOf: gemis });
      const leader = await seedMemberWith("lider@eafit.edu.co", { leaderOf: nexos });

      await expectNoPrivilegeGain(board, leader);
    });

    // Basta un permiso de más: que quien emite cubra alguno de los del destinatario no alcanza, los
    // tiene que cubrir todos. Una persona de la junta que además es ADMIN es el caso de DT-055.
    it("la junta no emite para quien además de ser de la junta es ADMIN", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const boardAndAdmin = await seedMemberWith("admin@eafit.edu.co", "BOARD", "ADMIN");

      await expectNoPrivilegeGain(board, boardAndAdmin);
    });

    it("la junta que lidera un comité no emite para quien lidera ese y otro más", async () => {
      const gemis = await seedDraftCommittee("gemis");
      const nexos = await seedDraftCommittee("nexos");
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD", { leaderOf: gemis });
      const leader = await seedMemberWith(
        "lider@eafit.edu.co",
        { leaderOf: nexos },
        { leaderOf: gemis },
      );

      await expectNoPrivilegeGain(board, leader);
    });

    it("quien no tiene permisos no emite para una persona de la junta", async () => {
      const member = await seedMember("miembro@eafit.edu.co");
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");

      await expectNoPrivilegeGain(member, board);
    });

    it("la junta sigue emitiendo para un miembro sin permisos y para quien tiene los mismos que ella", async () => {
      const gemis = await seedDraftCommittee("gemis");
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD", { leaderOf: gemis });
      const member = await seedMember("miembro@eafit.edu.co");
      const colleague = await seedMemberWith("colega@eafit.edu.co", "BOARD");
      const leader = await seedMemberWith("lider@eafit.edu.co", { leaderOf: gemis });

      for (const recipient of [member, colleague, leader]) {
        const { token } = await issueAccessGrantAs(
          { personId: board, ip: null },
          { personId: recipient, kind: "RECOVERY" },
        );
        expect(await resolveAccessGrant(token)).toMatchObject({ personId: recipient });
      }
    });

    it("ADMIN emite para cualquiera, también para otro ADMIN, y nunca para sí mismo", async () => {
      const gemis = await seedDraftCommittee("gemis");
      const admin = await seedMemberWith("admin@eafit.edu.co", "ADMIN");
      const other = await seedMemberWith("otro@eafit.edu.co", "ADMIN", "BOARD", {
        leaderOf: gemis,
      });

      const { token } = await issueAccessGrantAs(
        { personId: admin, ip: null },
        { personId: other, kind: "RECOVERY" },
      );

      expect(await resolveAccessGrant(token)).toMatchObject({ personId: other });
      await expect(
        issueAccessGrantAs({ personId: admin, ip: null }, { personId: admin, kind: "RECOVERY" }),
      ).rejects.toThrow(t("T-2126"));
    });

    it("los permisos de quien emite no cuentan mientras está en licencia", async () => {
      const onLeave = await seedMemberWith("licencia@eafit.edu.co", "ADMIN");
      const admin = await seedMemberWith("admin@eafit.edu.co", "ADMIN");
      await putOnLeave(onLeave);

      await expectNoPrivilegeGain(onLeave, admin);
    });

    it("los permisos del destinatario cuentan aunque esté en licencia", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const adminOnLeave = await seedMemberWith("admin@eafit.edu.co", "ADMIN");
      await putOnLeave(adminOnLeave);

      await expectNoPrivilegeGain(board, adminOnLeave);
    });

    // DT-292, ADR-120: el estado de quien emite se lee con el candado de su ciclo de membresía
    // tomado. Leído por otra conexión, la licencia que todavía no confirma no se ve y el enlace
    // nace con los permisos de alguien que ya no los opera.
    describe("mientras cambia el estado de quien emite", () => {
      const TODAY = new Date("2026-08-03T15:00:00Z");

      /** Deja a la persona saliendo a licencia, escrito y sin confirmar. */
      function leavingOnHold(personId: string) {
        return holdCommand(SYSTEM_ACTOR, (ctx) =>
          changeMembershipStatus(
            ctx,
            personId,
            { to: "ON_LEAVE", reason: "Intercambio", leaveUntil: "2026-09-01" },
            TODAY,
          ),
        );
      }

      it("la emisión que llega mientras quien emite sale a licencia espera, y se rechaza con la licencia ya puesta", async () => {
        const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
        const colleague = await seedMemberWith("colega@eafit.edu.co", "BOARD");

        const held = await leavingOnHold(board);
        const { during, after } = await heldThenSettled(held, () =>
          issueAccessGrantAs(
            { personId: board, ip: null },
            { personId: colleague, kind: "RECOVERY" },
          ),
        );

        expect(during).toBe("hizo cola");
        expect(after).toEqual({ status: "rejected", reason: new DomainError(t("T-3206")) });
        expect(await db().select().from(accessGrant)).toHaveLength(0);
      });

      it("si la licencia no llega a confirmar, la emisión que esperaba sale con el estado que quedó", async () => {
        const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
        const colleague = await seedMemberWith("colega@eafit.edu.co", "BOARD");

        const ready = deferred<number>();
        const release = deferred<void>();
        const leave = runCommand(SYSTEM_ACTOR, async (ctx) => {
          await changeMembershipStatus(
            ctx,
            board,
            { to: "ON_LEAVE", reason: "Intercambio", leaveUntil: "2026-09-01" },
            TODAY,
          );
          ready.resolve(await backendPid(ctx.tx));
          await release.promise;
          throw new Error("la licencia no confirma");
        });
        void leave.catch(ready.reject);
        const held = {
          pid: await ready.promise,
          release: () => release.resolve(),
          done: leave.catch(() => undefined),
        };
        const { during, after } = await heldThenSettled(held, () =>
          issueAccessGrantAs(
            { personId: board, ip: null },
            { personId: colleague, kind: "RECOVERY" },
          ),
        );

        expect(during).toBe("hizo cola");
        expect(outcome(after)).toBe("ok");
        expect(await db().select().from(accessGrant)).toHaveLength(1);
      });

      it("para un destinatario sin permisos la emisión no espera el ciclo de quien emite", async () => {
        const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
        const member = await seedMember("miembro@eafit.edu.co");

        const held = await leavingOnHold(board);
        try {
          await issueAccessGrantAs(
            { personId: board, ip: null },
            { personId: member, kind: "RECOVERY" },
          );
        } finally {
          held.release();
          await held.done;
        }

        expect(await db().select().from(accessGrant)).toHaveLength(1);
      });
    });
  });

  // ADR-119: la regla de privilegio mira los permisos al emitir, así que el enlace emitido antes de
  // una concesión no puede seguir vivo después de ella.
  describe("conceder un permiso deja sin enlace a quien lo recibe", () => {
    const RECIPIENT = "destino@eafit.edu.co";

    it("el enlace que la junta emitió antes de la concesión ya no abre ni fija contraseña", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const recipient = await seedMember(RECIPIENT);
      const { token } = await issueAccessGrantAs(
        { personId: board, ip: null },
        { personId: recipient, kind: "RECOVERY" },
      );
      expect(await resolveAccessGrant(token)).toMatchObject({ personId: recipient });

      await grantPermissionAs(SYSTEM_ACTOR, { email: RECIPIENT, code: "ADMIN" });

      expect(await resolveAccessGrant(token)).toBeNull();
      expect(
        await consumeAccessGrant({ token, password: PASSWORD, ip: null, userAgent: null }),
      ).toEqual({ ok: false, reason: "INVALID" });
      expect(await findPasswordHash(recipient)).toBeNull();
      expect(await linksOf(recipient)).toBe(0);
    });

    it("el enlace de otra persona sigue vivo", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const recipient = await seedMember(RECIPIENT);
      const other = await seedMember("otra@eafit.edu.co");
      const foreign = await issueAccessGrantAs(
        { personId: board, ip: null },
        { personId: other, kind: "ACTIVATION" },
      );

      await grantPermissionAs(SYSTEM_ACTOR, { email: RECIPIENT, code: "BOARD" });

      expect(await resolveAccessGrant(foreign.token)).toMatchObject({ personId: other });
      expect(await linksOf(recipient)).toBe(0);
    });

    it("una concesión que no entra, porque ya tenía ese permiso, deja el enlace como estaba", async () => {
      const admin = await seedMemberWith("admin@eafit.edu.co", "ADMIN");
      const recipient = await seedMemberWith(RECIPIENT, "BOARD");
      const { token } = await issueAccessGrantAs(
        { personId: admin, ip: null },
        { personId: recipient, kind: "RECOVERY" },
      );

      await expect(
        grantPermissionAs(SYSTEM_ACTOR, { email: RECIPIENT, code: "BOARD" }),
      ).rejects.toThrow(t("T-268"));

      expect(await resolveAccessGrant(token)).toMatchObject({ personId: recipient });
    });

    // Las dos solicitudes a la vez: sin un candado común la emisión leería los permisos de antes de
    // una concesión que todavía no confirma, y el enlace nacería después de que ella borró.
    it("la emisión que llega mientras se concede espera, y se rechaza con el permiso ya puesto", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const recipient = await seedMember(RECIPIENT);

      const held = await holdCommand(SYSTEM_ACTOR, (ctx) =>
        grantPermission(ctx, { email: RECIPIENT, code: "ADMIN" }),
      );
      const { during, after } = await heldThenSettled(held, () =>
        issueAccessGrantAs(
          { personId: board, ip: null },
          { personId: recipient, kind: "RECOVERY" },
        ),
      );

      expect(during).toBe("hizo cola");
      expect(outcome(after)).toBe(t("T-3206"));
      expect(await linksOf(recipient)).toBe(0);
    });

    it("la concesión que llega mientras se emite espera, y borra el enlace recién emitido", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const recipient = await seedMember(RECIPIENT);

      let token = "";
      const held = await holdCommand({ personId: board, ip: null }, async (ctx) => {
        token = (await issueAccessGrant(ctx, { personId: recipient, kind: "RECOVERY" })).token;
      });
      const { during, after } = await heldThenSettled(held, () =>
        grantPermissionAs(SYSTEM_ACTOR, { email: RECIPIENT, code: "ADMIN" }),
      );

      expect(during).toBe("hizo cola");
      expect(outcome(after)).toBe("ok");
      expect(token).not.toBe("");
      expect(await resolveAccessGrant(token)).toBeNull();
      expect(await linksOf(recipient)).toBe(0);
    });
  });

  // Emitir y revocar un permiso toman el candado antes de leer quién puede entrar y qué permisos
  // tiene quien emite (ADR-122). Cada cruce se fuerza en los dos órdenes de llegada, con uno de los
  // dos comandos escrito y sin confirmar.
  describe("mientras dan de baja al destinatario o le revocan un permiso a quien emite", () => {
    const RECIPIENT = "destino.carrera@eafit.edu.co";
    async function statusOf(personId: string) {
      const [row] = await db()
        .select({ status: membership.status })
        .from(membership)
        .where(eq(membership.personId, personId));
      return row?.status;
    }

    /** La emisión de la junta para esa persona: «emitió» o el error con que se rechazó. */
    function issuing(issuerId: string, recipientId: string) {
      const answer: { value: unknown } = { value: null };
      const run = async () => {
        answer.value = await issueAccessGrantAs(
          { personId: issuerId, ip: null },
          { personId: recipientId, kind: "RECOVERY" },
        ).then(
          () => "emitió",
          (error: unknown) => error,
        );
      };
      return { answer, run };
    }

    it("la emisión que llega mientras dan de baja al destinatario espera, y se rechaza con la baja ya puesta", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const recipient = await seedMember(RECIPIENT);
      const held = await holdCommand(SYSTEM_ACTOR, (ctx) =>
        endMembership(ctx, recipient, DEPARTURE),
      );
      const issuance = issuing(board, recipient);

      const how = await whileHeld(held, issuance.run);

      expect(issuance.answer.value).toEqual(new DomainError(t("T-2127")));
      expect(await linksOf(recipient)).toBe(0);
      expect(how).toBe("hizo cola");
    });

    it("la baja que llega mientras se emite espera, y lo que depura borra el enlace recién emitido", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const recipient = await seedMember(RECIPIENT);
      const held = await holdCommand({ personId: board, ip: null }, (ctx) =>
        issueAccessGrant(ctx, { personId: recipient, kind: "RECOVERY" }),
      );

      const how = await whileHeld(held, async () => {
        await endMembershipAs(SYSTEM_ACTOR, recipient, DEPARTURE);
        await drainOutbox();
      });

      expect(await statusOf(recipient)).toBe("INACTIVE");
      expect(await linksOf(recipient)).toBe(0);
      expect(how).toBe("hizo cola");
    });

    it("la emisión que llega mientras le revocan el permiso a quien emite espera, y se rechaza sin ese permiso", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const colleague = await seedMemberWith("colega@eafit.edu.co", "BOARD");
      const permissionId = await permissionOf(board);
      const held = await holdCommand(SYSTEM_ACTOR, (ctx) => revokePermission(ctx, permissionId));
      const issuance = issuing(board, colleague);

      const how = await whileHeld(held, issuance.run);

      expect(issuance.answer.value).toEqual(new DomainError(t("T-3206")));
      expect(await linksOf(colleague)).toBe(0);
      expect(how).toBe("hizo cola");
    });

    it("la revocación que llega mientras quien pierde el permiso emite espera, y el enlace que ya había emitido sigue (decisión abierta 68)", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const colleague = await seedMemberWith("colega@eafit.edu.co", "BOARD");
      const permissionId = await permissionOf(board);
      const held = await holdCommand({ personId: board, ip: null }, (ctx) =>
        issueAccessGrant(ctx, { personId: colleague, kind: "RECOVERY" }),
      );

      const how = await whileHeld(held, () =>
        runCommand(SYSTEM_ACTOR, (ctx) => revokePermission(ctx, permissionId)),
      );

      expect(how).toBe("hizo cola");
      expect(await db().select().from(permission).where(eq(permission.personId, board))).toEqual(
        [],
      );
      // Es lo que queda si la revocación llega un instante después de emitir: no borra lo emitido.
      // Si debe borrarlo es la decisión abierta 68; acá se conserva la conducta de hoy.
      expect(await linksOf(colleague)).toBe(1);
    });

    it("dos de la junta que se emiten enlace el uno al otro a la vez terminan los dos, sin cruzarse", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const colleague = await seedMemberWith("colega@eafit.edu.co", "BOARD");
      for (let round = 0; round < 10; round += 1) {
        await warmPool();
        const [a, b] = await Promise.allSettled([
          issueAccessGrantAs(
            { personId: board, ip: null },
            { personId: colleague, kind: "RECOVERY" },
          ),
          issueAccessGrantAs(
            { personId: colleague, ip: null },
            { personId: board, kind: "RECOVERY" },
          ),
        ]);
        expect([a.status, b.status]).toEqual(["fulfilled", "fulfilled"]);
      }
    });

    // La importación del roster retiene el consultivo de cada persona de su archivo hasta el final.
    // Si los tomaba en el orden de las filas, con la de `id` mayor primero, una emisión entre esas
    // dos personas que cayera en medio tenía el que la importación esperaba, y al revés.
    it("la emisión entre dos personas del archivo que cae en medio de una importación del roster termina, y la importación también", async () => {
      const admin = { personId: await seedMember("admin.roster@eafit.edu.co"), ip: null };
      const emails = new Map([
        [await seedMemberWith("junta@eafit.edu.co", "BOARD"), "junta@eafit.edu.co"],
        [await seedMemberWith("colega@eafit.edu.co", "BOARD"), "colega@eafit.edu.co"],
      ]);
      const [low, high] = [...emails.keys()].sort();
      if (!low || !high) throw new Error("seed");
      const [current] = await db().select({ id: term.id }).from(term);
      if (!current) throw new Error("término");
      const lines = ["CORREO;ESTADO", `${emails.get(high)};Activo`, `${emails.get(low)};Activo`];
      const { jobId } = await createRosterPreviewAs(admin, {
        filename: "estados.csv",
        contentType: "text/csv",
        bytes: new TextEncoder().encode(`${lines.join("\r\n")}\r\n`),
        termId: current.id,
      });
      // Alguien retiene la fila de la primera persona del archivo: la importación se detiene ahí,
      // con lo que ya tomó, y la emisión llega en ese momento.
      const results = await firstThenSecond(
        await holdPerson(high),
        () => applyRosterImportAs(admin, jobId),
        () => issueAccessGrantAs({ personId: low, ip: null }, { personId: high, kind: "RECOVERY" }),
      );

      expect(results.map(outcome)).toEqual(["ok", "ok"]);
    });
  });

  // ADR-122, «Revocar un permiso»: la fila se vuelve a leer con el candado tomado, y el último
  // ADMIN se cuenta con las revocaciones de ADMIN de a una (05-acceso.md, T-266).
  describe("revocar un permiso a la vez que otra revocación o que la baja", () => {
    /** Cuántas veces quedó dicho que ese permiso se revocó: en la auditoría y en los eventos. */
    async function revocations(permissionId: string) {
      const audits = await auditRows("permission.revoked", permissionId);
      const events = await outboxRows("permission.revoked");
      return { audits: audits.length, events: events.length };
    }

    const admins = () =>
      db().select({ id: permission.id }).from(permission).where(eq(permission.code, "ADMIN"));

    it("la segunda revocación del mismo permiso espera a la primera y termina sin auditar ni emitir otra vez", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const permissionId = await permissionOf(board);
      const held = await holdCommand(SYSTEM_ACTOR, (ctx) => revokePermission(ctx, permissionId));

      const how = await whileHeld(held, () =>
        runCommand(SYSTEM_ACTOR, (ctx) => revokePermission(ctx, permissionId)),
      );

      expect(how).toBe("hizo cola");
      expect(await revocations(permissionId)).toEqual({ audits: 1, events: 1 });
    });

    it("la revocación que llega mientras dan de baja a quien lo pierde espera, y el permiso queda revocado una sola vez", async () => {
      const board = await seedMemberWith("junta@eafit.edu.co", "BOARD");
      const permissionId = await permissionOf(board);
      const held = await holdCommand(SYSTEM_ACTOR, (ctx) => endMembership(ctx, board, DEPARTURE));

      const how = await whileHeld(held, () =>
        runCommand(SYSTEM_ACTOR, (ctx) => revokePermission(ctx, permissionId)),
      );
      await drainOutbox();

      expect(how).toBe("hizo cola");
      expect(await db().select().from(permission).where(eq(permission.personId, board))).toEqual(
        [],
      );
      expect(await revocations(permissionId)).toEqual({ audits: 1, events: 1 });
    });

    it("dos revocaciones de ADMIN a la vez no dejan la casa sin ADMIN: la segunda espera y se rechaza", async () => {
      const one = await seedMemberWith("admin.uno@eafit.edu.co", "ADMIN");
      const two = await seedMemberWith("admin.dos@eafit.edu.co", "ADMIN");
      const first = await permissionOf(one);
      const second = await permissionOf(two);
      const held = await holdCommand(SYSTEM_ACTOR, (ctx) => revokePermission(ctx, first));
      const answer: { error: unknown } = { error: null };

      const how = await whileHeld(held, () =>
        runCommand(SYSTEM_ACTOR, (ctx) => revokePermission(ctx, second)).catch((error: unknown) => {
          answer.error = error;
        }),
      );

      expect(how).toBe("hizo cola");
      expect(answer.error).toEqual(new DomainError(t("T-266")));
      expect(await admins()).toEqual([{ id: second }]);
    });

    it("la baja de un ADMIN a la vez que la revocación del otro conserva el último ADMIN", async () => {
      const one = await seedMemberWith("admin.uno@eafit.edu.co", "ADMIN");
      const two = await seedMemberWith("admin.dos@eafit.edu.co", "ADMIN");
      const first = await permissionOf(one);
      const second = await permissionOf(two);
      const held = await holdCommand(SYSTEM_ACTOR, (ctx) => revokePermission(ctx, first));

      const how = await whileHeld(held, async () => {
        await endMembershipAs(SYSTEM_ACTOR, two, DEPARTURE);
        await drainOutbox();
      });

      expect(how).toBe("hizo cola");
      expect(await admins()).toEqual([{ id: second }]);
    });
  });
});
