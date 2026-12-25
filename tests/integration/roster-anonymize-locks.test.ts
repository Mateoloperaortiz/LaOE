import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import {
  anonymizePersonAs,
  applyRosterImportAs,
  createRosterPreviewAs,
  endMembershipAs,
  lockMembershipCycle,
  requestDeletionAs,
} from "@/modules/people";
import { anonymizePerson } from "@/modules/people/domain/membership";
import { membership, person } from "@/modules/people/schema";
import { seedMember, seedTerm } from "../factories";
import {
  firstThenSecond,
  holdCommand,
  holdPerson,
  holdTransaction,
  outcome,
  waitingOn,
} from "../helpers/locks";
import { db, truncateAll } from "./db";

// ADR-120: el roster toma a cada persona en el orden del ciclo de membresía, primero el consultivo
// `wallet-member:<persona>` y después su fila. Antes tomaba la fila y recién después, al dar de
// baja o cambiar el estado, el consultivo: cruzado con anonimizar, que siempre fue consultivo y
// después fila, las dos se quedaban esperándose.

const EMAIL = "prueba.sale@eafit.edu.co";
const OTHER = "prueba.sigue@eafit.edu.co";

async function scenario(lines: string[]) {
  const termId = await seedTerm();
  const admin = { personId: await seedMember("admin.roster@eafit.edu.co"), ip: null };
  const leaving = await seedMember(EMAIL);
  const staying = await seedMember(OTHER);
  await requestDeletionAs({ personId: leaving, ip: null });
  const bytes = new TextEncoder().encode(`${["CORREO;ESTADO", ...lines].join("\r\n")}\r\n`);
  const { jobId } = await createRosterPreviewAs(admin, {
    filename: "estados.csv",
    contentType: "text/csv",
    bytes,
    termId,
  });
  return { admin, leaving, staying, jobId };
}

async function stateAfter(personId: string) {
  const [row] = await db()
    .select({
      anonymizedAt: person.anonymizedAt,
      status: membership.status,
    })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(eq(person.id, personId));
  return { anonymized: row?.anonymizedAt != null, status: row?.status };
}

const withThatEmail = () =>
  db().select({ id: person.id }).from(person).where(eq(person.email, EMAIL));

const queued = (pid: number, expected: number) =>
  vi.waitFor(async () => expect(await waitingOn(pid)).toBe(expected), { timeout: 5_000 });

describe("importar el roster y anonimizar a la misma persona", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("cruzadas, la anonimización primera en la cola del candado del ciclo y el roster ya en esa persona, terminan las dos", async () => {
    const { admin, leaving, jobId } = await scenario([`${EMAIL};Retirado`]);
    // Alguien retiene el candado del ciclo de membresía de la persona: detrás hace cola primero la
    // anonimización y después el roster, que con el orden viejo ya traía tomada la fila de `person`.
    const held = await holdTransaction((tx) => lockMembershipCycle(tx, leaving));
    let results: PromiseSettledResult<unknown>[];
    try {
      const anonymizing = anonymizePersonAs(admin, leaving);
      await queued(held.pid, 1);
      const importing = applyRosterImportAs(admin, jobId);
      await queued(held.pid, 2);
      held.release();
      results = await Promise.allSettled([anonymizing, importing]);
    } finally {
      held.release();
      await held.done;
    }

    expect(results.map(outcome)).toEqual(["ok", "ok"]);
    // Entró primero la anonimización: el roster ya no encuentra a nadie con ese correo y no la recrea.
    expect(await stateAfter(leaving)).toEqual({ anonymized: true, status: "INACTIVE" });
    expect(await withThatEmail()).toEqual([]);
  });

  it("si el roster ya pasó por la persona, la anonimización espera a que la importación confirme y la anonimiza", async () => {
    const { admin, leaving, staying, jobId } = await scenario([
      `${EMAIL};Retirado`,
      `${OTHER};Activo`,
    ]);
    // El roster da de baja a la primera persona y se queda esperando la fila de la segunda, que
    // alguien retiene: la importación es una sola transacción y conserva lo que ya tomó.
    const results = await firstThenSecond(
      await holdPerson(staying),
      () => applyRosterImportAs(admin, jobId),
      () => anonymizePersonAs(admin, leaving),
    );

    expect(results.map(outcome)).toEqual(["ok", "ok"]);
    // A quien sigue activa el roster le escribe por primera vez la fila del término: esa fila
    // también se cuenta por lo que escribió (ADR-120).
    expect(results[0]).toMatchObject({ value: { updated: 2, unchanged: 0 } });
    expect(await stateAfter(leaving)).toEqual({ anonymized: true, status: "INACTIVE" });
    expect(await stateAfter(staying)).toEqual({ anonymized: false, status: "ACTIVE" });
  });

  it("si la anonimización ya está escrita, el roster espera a que confirme, no encuentra a nadie con ese correo y no la recrea", async () => {
    const { admin, leaving, jobId } = await scenario([`${EMAIL};Retirado`]);
    const held = await holdCommand(admin, (ctx) => anonymizePerson(ctx, leaving));
    let result: PromiseSettledResult<unknown>;
    try {
      const importing = applyRosterImportAs(admin, jobId);
      await queued(held.pid, 1);
      held.release();
      [result] = await Promise.allSettled([importing]);
    } finally {
      held.release();
      await held.done;
    }

    expect(outcome(result)).toBe("ok");
    // La importación vuelve a validar con el consultivo tomado (ADR-127): ya no hay nadie con ese
    // correo y el archivo no trae las columnas de una persona nueva, así que la fila se salta.
    expect(result).toMatchObject({
      value: { created: 0, updated: 0, unchanged: 0, skipped: 1 },
    });
    expect(await stateAfter(leaving)).toEqual({ anonymized: true, status: "INACTIVE" });
    expect(await withThatEmail()).toEqual([]);
  });
});

// ADR-120, la fila de quien actúa: GH figura en el roster. Quien da de baja o anonimiza a alguien
// deja su `id` como actor en lo que escribe (`membership_event`, `audit_log`), y esa clave foránea
// pide la fila de quien actúa. Si esa persona figura antes en el archivo, el roster ya la tiene
// tomada y espera el consultivo de la siguiente: con la fila en `for update` los dos se quedaban
// esperándose, bastaba con que la persona figurara en el archivo.
describe("importar el roster mientras actúa alguien que figura antes en el archivo", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  const IMPORTING_EMAIL = "prueba.importa@eafit.edu.co";
  const ACTING_EMAIL = "prueba.actua@eafit.edu.co";

  /** Quien importa, quien actúa y la persona sobre la que actúa, en ese orden en el archivo. */
  async function withActingPersonInside(header: string, cell: (email: string) => string) {
    const termId = await seedTerm();
    const importer = { personId: await seedMember(IMPORTING_EMAIL), ip: null };
    const acting = { personId: await seedMember(ACTING_EMAIL), ip: null };
    const leaving = await seedMember(EMAIL);
    await requestDeletionAs({ personId: leaving, ip: null });
    const lines = [IMPORTING_EMAIL, ACTING_EMAIL, EMAIL].map((email) => `${email};${cell(email)}`);
    const bytes = new TextEncoder().encode(`${[header, ...lines].join("\r\n")}\r\n`);
    const { jobId } = await createRosterPreviewAs(importer, {
      filename: "todos.csv",
      contentType: "text/csv",
      bytes,
      termId,
    });
    return { importer, acting, leaving, jobId };
  }

  /**
   * Alguien retiene el consultivo de la persona: detrás hace cola primero el comando de quien actúa
   * y después el roster, que ya pasó por la fila de quien actúa. Al soltarlo entra el comando.
   */
  async function crossed(
    leaving: string,
    command: () => Promise<unknown>,
    jobId: string,
    importer: { personId: string; ip: null },
  ) {
    const held = await holdTransaction((tx) => lockMembershipCycle(tx, leaving));
    try {
      const acting = command();
      await queued(held.pid, 1);
      const importing = applyRosterImportAs(importer, jobId);
      await queued(held.pid, 2);
      held.release();
      return await Promise.allSettled([acting, importing]);
    } finally {
      held.release();
      await held.done;
    }
  }

  it("dar de baja a la persona siguiente no se cruza con la importación: terminan las dos", async () => {
    // Sin ESTADO el roster no le toca el estado a nadie: la baja queda como la dejó el comando.
    const { importer, acting, leaving, jobId } = await withActingPersonInside(
      "CORREO;PREGRADO",
      () => "",
    );

    const results = await crossed(
      leaving,
      () =>
        endMembershipAs(acting, leaving, {
          endReason: "RESIGNATION",
          memorialConsent: false,
          contactConsent: false,
        }),
      jobId,
      importer,
    );

    expect(results.map(outcome)).toEqual(["ok", "ok"]);
    expect(results[1]).toMatchObject({ value: { created: 0, updated: 0, unchanged: 3 } });
    expect(await stateAfter(leaving)).toEqual({ anonymized: false, status: "INACTIVE" });
  });

  it("anonimizar a la persona siguiente no se cruza con la importación: terminan las dos", async () => {
    const { importer, acting, leaving, jobId } = await withActingPersonInside(
      "CORREO;ESTADO",
      (email) => (email === EMAIL ? "Retirado" : "Activo"),
    );

    const results = await crossed(
      leaving,
      () => anonymizePersonAs(acting, leaving),
      jobId,
      importer,
    );

    expect(results.map(outcome)).toEqual(["ok", "ok"]);
    // Entró primero la anonimización: el roster ya no encuentra a nadie con ese correo y, al
    // validar de nuevo con los consultivos tomados, salta esa fila. A las otras dos, que figuran
    // activas, les escribe por primera vez la fila del término.
    expect(results[1]).toMatchObject({
      value: { created: 0, updated: 2, unchanged: 0, skipped: 1 },
    });
    expect(await stateAfter(leaving)).toEqual({ anonymized: true, status: "INACTIVE" });
    expect(await withThatEmail()).toEqual([]);
  });
});
