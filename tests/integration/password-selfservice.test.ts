import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { hasRecentStepUp } from "@/modules/identity/domain/guards";
import {
  findPasswordHash,
  setOwnPassword,
  signInWithPassword,
  verifyStepUpPassword,
} from "@/modules/identity/domain/password";
import {
  LOGIN_MAX_PER_EMAIL,
  LOGIN_MAX_PER_IP,
  PERSON_PASSWORD_MAX_FAILED,
  PERSON_PASSWORD_WINDOW_MS,
  personAttemptKey,
  verifyPassword,
} from "@/modules/identity/domain/pure";
import { createSession, resolveActor } from "@/modules/identity/domain/session";
import { loginAttempt, session } from "@/modules/identity/schema";
import { seedCredential } from "../factories";
import { seedAccount } from "../helpers/accounts";
import { warmPool } from "../helpers/pool";
import { db, truncateAll } from "./db";

// Step-up con la contraseña propia y contraseña desde Ajustes (ADR-051).

const PASSWORD = "trapecio verde 41";
const NEW_PASSWORD = "bulevar de tinta 88";
const EMAIL = "propia@eafit.edu.co";

const seedMember = (email: string) => seedAccount(email, "ACTIVE", "Rosa");

async function withPassword(): Promise<string> {
  const personId = await seedMember(EMAIL);
  await seedCredential(personId, PASSWORD);
  return personId;
}

const openSession = (personId: string, now?: Date) =>
  createSession(db(), {
    personId,
    remember: true,
    userAgent: null,
    ip: null,
    ...(now ? { now } : {}),
  });

beforeEach(truncateAll);
afterAll(closeDb);

describe("verifyStepUpPassword", () => {
  it("estampa la marca de step-up con la contraseña correcta", async () => {
    const personId = await withPassword();
    // Una sesión vieja, con la marca fuera de la ventana de 15 minutos.
    const oneHourAgo = new Date(Date.now() - 60 * 60_000);
    const open = await openSession(personId, oneHourAgo);
    const stale = await resolveActor(open.token);
    expect(stale && hasRecentStepUp(stale)).toBe(false);

    const result = await verifyStepUpPassword({
      personId,
      password: PASSWORD,
      sessionId: open.sessionId,
      ip: "10.0.0.4",
    });

    expect(result).toEqual({ ok: true });
    const actor = await resolveActor(open.token);
    expect(actor && hasRecentStepUp(actor)).toBe(true);
  });

  it("no estampa nada con la contraseña equivocada ni sin credencial", async () => {
    const withCredential = await withPassword();
    const withoutCredential = await seedMember("sin-clave@eafit.edu.co");
    const stale = new Date(Date.now() - 60 * 60_000);
    const one = await openSession(withCredential, stale);
    const other = await openSession(withoutCredential, stale);
    const before = await db().select().from(session).orderBy(session.id);

    expect(
      await verifyStepUpPassword({
        personId: withCredential,
        password: "otra clave larga",
        sessionId: one.sessionId,
        ip: null,
      }),
    ).toEqual({ ok: false, reason: "INVALID" });
    expect(
      await verifyStepUpPassword({
        personId: withoutCredential,
        password: PASSWORD,
        sessionId: other.sessionId,
        ip: null,
      }),
    ).toEqual({ ok: false, reason: "INVALID" });
    expect(await db().select().from(loginAttempt)).toHaveLength(2);
    expect(await db().select().from(session).orderBy(session.id)).toEqual(before);
    for (const token of [one.token, other.token]) {
      const actor = await resolveActor(token);
      expect(actor).not.toBeNull();
      expect(actor && hasRecentStepUp(actor)).toBe(false);
    }
  });
});

describe("setOwnPassword", () => {
  it("cambia la contraseña, conserva esta sesión y cierra las demás", async () => {
    const personId = await withPassword();
    const current = await createSession(db(), {
      personId,
      remember: true,
      userAgent: "esta",
      ip: null,
    });
    const other = await createSession(db(), {
      personId,
      remember: true,
      userAgent: "otra",
      ip: null,
    });

    const result = await setOwnPassword({
      personId,
      email: EMAIL,
      names: ["Rosa", "Sintética"],
      current: PASSWORD,
      password: NEW_PASSWORD,
      keepSessionId: current.sessionId,
      ip: null,
    });

    expect(result).toEqual({ ok: true, closed: 1 });
    expect((await resolveActor(current.token))?.personId).toBe(personId);
    expect(await resolveActor(other.token)).toBeNull();
    expect(await db().select().from(session)).toHaveLength(1);
    const saved = (await findPasswordHash(personId)) ?? "";
    expect(await verifyPassword(saved, NEW_PASSWORD)).toBe(true);
    expect(await verifyPassword(saved, PASSWORD)).toBe(false);
  });

  it("exige la contraseña actual cuando ya hay una", async () => {
    const personId = await withPassword();
    const current = await openSession(personId);

    expect(
      await setOwnPassword({
        personId,
        email: EMAIL,
        names: ["Rosa"],
        current: "la equivocada larga",
        password: NEW_PASSWORD,
        keepSessionId: current.sessionId,
        ip: null,
      }),
    ).toEqual({ ok: false, reason: "CURRENT" });
    expect(await verifyPassword((await findPasswordHash(personId)) ?? "", PASSWORD)).toBe(true);
  });

  it("crea la primera sin pedir la actual: quien no tiene ninguna llega con step-up", async () => {
    const personId = await seedMember(EMAIL);
    const current = await openSession(personId);

    const result = await setOwnPassword({
      personId,
      email: EMAIL,
      names: ["Rosa"],
      current: "",
      password: NEW_PASSWORD,
      keepSessionId: current.sessionId,
      ip: null,
    });

    expect(result).toEqual({ ok: true, closed: 0 });
    expect(await verifyPassword((await findPasswordHash(personId)) ?? "", NEW_PASSWORD)).toBe(true);
    // Sin contraseña actual no hay nada que adivinar: no se anota ningún intento.
    expect(await db().select().from(loginAttempt)).toHaveLength(0);
  });

  it("aplica las mismas reglas de contraseña que la activación", async () => {
    const personId = await withPassword();
    const current = await openSession(personId);
    const change = (password: string) =>
      setOwnPassword({
        personId,
        email: EMAIL,
        names: ["Rosa", "Sintética"],
        current: PASSWORD,
        password,
        keepSessionId: current.sessionId,
        ip: null,
      });

    expect(await change("corta")).toEqual({ ok: false, reason: "PASSWORD", problem: "SHORT" });
    expect(await change("qwertyuiop")).toEqual({
      ok: false,
      reason: "PASSWORD",
      problem: "COMMON",
    });
    expect(await change("rosa y su clave")).toEqual({
      ok: false,
      reason: "PASSWORD",
      problem: "PERSONAL",
    });
    expect(await verifyPassword((await findPasswordHash(personId)) ?? "", PASSWORD)).toBe(true);
  });
});

// El contador de quien tiene sesión es de la persona y no del correo (ADR-114).
describe("fallos de contraseña de quien tiene sesión", () => {
  const NETWORK_IP = "203.0.113.20";
  const bad = (i: number) => `mala ${i} bien larga`;

  interface SignedIn {
    personId: string;
    sessionId: string;
  }

  async function withSession(): Promise<SignedIn> {
    const personId = await withPassword();
    const { sessionId } = await openSession(personId);
    return { personId, sessionId };
  }

  const step = (who: SignedIn, password: string, now?: Date) =>
    verifyStepUpPassword({ ...who, password, ip: NETWORK_IP, ...(now ? { now } : {}) });

  const change = (who: SignedIn, current: string, password = NEW_PASSWORD) =>
    setOwnPassword({
      personId: who.personId,
      email: EMAIL,
      names: ["Rosa", "Sintética"],
      current,
      password,
      keepSessionId: who.sessionId,
      ip: NETWORK_IP,
    });

  const signIn = (email: string, password: string) =>
    signInWithPassword({ email, password, ip: NETWORK_IP, userAgent: "vitest", remember: false });

  const failures = () => db().select().from(loginAttempt).where(eq(loginAttempt.succeeded, false));

  it("diez ingresos fallidos sin sesión con su correo no le impiden pasar el paso de seguridad", async () => {
    const who = await withSession();
    for (let i = 0; i < LOGIN_MAX_PER_EMAIL; i += 1) {
      await signIn(EMAIL, bad(i));
    }
    // El ingreso sin sesión conserva su regla: ese correo queda bloqueado desde afuera.
    expect(await signIn(EMAIL, PASSWORD)).toEqual({ ok: false, reason: "LOCKED" });

    expect(await step(who, PASSWORD)).toEqual({ ok: true });
    expect(await change(who, PASSWORD)).toEqual({ ok: true, closed: 0 });
  });

  it("treinta ingresos fallidos sin sesión desde su misma red tampoco", async () => {
    const who = await withSession();
    for (let i = 0; i < LOGIN_MAX_PER_IP; i += 1) {
      await signIn(`quemando-${i}@eafit.edu.co`, "una clave larga mala");
    }
    expect(await signIn(EMAIL, PASSWORD)).toEqual({ ok: false, reason: "LOCKED" });

    expect(await step(who, PASSWORD)).toEqual({ ok: true });
  });

  it("escribir la clave del contador donde va el correo del ingreso no lo mueve", async () => {
    const who = await withSession();
    for (let i = 0; i < LOGIN_MAX_PER_EMAIL; i += 1) {
      await signIn(personAttemptKey(who.personId), bad(i));
    }

    expect(await step(who, PASSWORD)).toEqual({ ok: true });
  });

  it("diez contraseñas equivocadas bloquean el paso de seguridad, e insistir no alarga el bloqueo", async () => {
    const who = await withSession();
    for (let i = 0; i < PERSON_PASSWORD_MAX_FAILED; i += 1) {
      expect(await step(who, bad(i))).toEqual({ ok: false, reason: "INVALID" });
    }

    expect(await step(who, PASSWORD)).toEqual({ ok: false, reason: "LOCKED" });
    expect(await step(who, bad(99))).toEqual({ ok: false, reason: "LOCKED" });
    expect(await failures()).toHaveLength(PERSON_PASSWORD_MAX_FAILED);
  });

  it("los fallos de quien tiene sesión no le cierran el ingreso sin sesión", async () => {
    const who = await withSession();
    for (let i = 0; i < PERSON_PASSWORD_MAX_FAILED; i += 1) {
      await step(who, bad(i));
    }
    expect(await step(who, PASSWORD)).toEqual({ ok: false, reason: "LOCKED" });

    expect((await signIn(EMAIL, PASSWORD)).ok).toBe(true);
  });

  it("a los quince minutos vuelve a dejar probar", async () => {
    const who = await withSession();
    // Un reloj que no es el de la base: la ventana se mide con la hora que entra al comando.
    const start = new Date(Date.now() - 2 * 60 * 60_000);
    for (let i = 0; i < PERSON_PASSWORD_MAX_FAILED; i += 1) {
      await step(who, bad(i), start);
    }
    const before = new Date(start.getTime() + PERSON_PASSWORD_WINDOW_MS - 60_000);
    const after = new Date(start.getTime() + PERSON_PASSWORD_WINDOW_MS + 60_000);

    expect(await step(who, PASSWORD, before)).toEqual({ ok: false, reason: "LOCKED" });
    expect(await step(who, PASSWORD, after)).toEqual({ ok: true });
  });

  it("pasar el paso de seguridad no gasta intentos", async () => {
    const who = await withSession();
    for (let i = 0; i < PERSON_PASSWORD_MAX_FAILED + 2; i += 1) {
      expect(await step(who, PASSWORD)).toEqual({ ok: true });
    }
    expect(await failures()).toHaveLength(0);
  });

  it("con nueve fallos, veinte intentos a la vez prueban una sola contraseña más", async () => {
    const who = await withSession();
    for (let i = 0; i < PERSON_PASSWORD_MAX_FAILED - 1; i += 1) {
      await step(who, bad(i));
    }

    await warmPool(10);
    const together = await Promise.all(
      Array.from({ length: 20 }, (_, i) => step(who, bad(100 + i))),
    );

    expect(together.filter((r) => !r.ok && r.reason === "INVALID")).toHaveLength(1);
    expect(together.filter((r) => !r.ok && r.reason === "LOCKED")).toHaveLength(19);
    expect(await failures()).toHaveLength(PERSON_PASSWORD_MAX_FAILED);
  });

  it("la contraseña actual se puede probar diez veces al cambiarla, y no más", async () => {
    const who = await withSession();
    for (let i = 0; i < PERSON_PASSWORD_MAX_FAILED; i += 1) {
      expect(await change(who, bad(i))).toEqual({ ok: false, reason: "CURRENT" });
    }

    expect(await change(who, PASSWORD)).toEqual({ ok: false, reason: "LOCKED" });
    expect(await verifyPassword((await findPasswordHash(who.personId)) ?? "", PASSWORD)).toBe(true);
    expect(await failures()).toHaveLength(PERSON_PASSWORD_MAX_FAILED);
  });

  it("el cambio de contraseña y el paso de seguridad gastan el mismo contador", async () => {
    const who = await withSession();
    for (let i = 0; i < 6; i += 1) {
      await step(who, bad(i));
    }
    for (let i = 6; i < PERSON_PASSWORD_MAX_FAILED; i += 1) {
      await change(who, bad(i));
    }

    expect(await step(who, PASSWORD)).toEqual({ ok: false, reason: "LOCKED" });
    expect(await change(who, PASSWORD)).toEqual({ ok: false, reason: "LOCKED" });
  });

  it("equivocarse dos veces no estorba, y una contraseña nueva rechazada no cuenta como fallo", async () => {
    const who = await withSession();
    expect(await change(who, bad(1))).toEqual({ ok: false, reason: "CURRENT" });
    expect(await change(who, bad(2))).toEqual({ ok: false, reason: "CURRENT" });
    for (let i = 0; i < PERSON_PASSWORD_MAX_FAILED; i += 1) {
      expect(await change(who, PASSWORD, "corta")).toEqual({
        ok: false,
        reason: "PASSWORD",
        problem: "SHORT",
      });
    }

    expect(await change(who, PASSWORD)).toEqual({ ok: true, closed: 0 });
    expect(await failures()).toHaveLength(2);
  });

  it("con nueve fallos, veinte cambios a la vez prueban la contraseña actual una sola vez", async () => {
    const who = await withSession();
    for (let i = 0; i < PERSON_PASSWORD_MAX_FAILED - 1; i += 1) {
      await change(who, bad(i));
    }

    await warmPool(10);
    const together = await Promise.all(
      Array.from({ length: 20 }, (_, i) => change(who, bad(100 + i))),
    );

    expect(together.filter((r) => !r.ok && r.reason === "CURRENT")).toHaveLength(1);
    expect(together.filter((r) => !r.ok && r.reason === "LOCKED")).toHaveLength(19);
    expect(await failures()).toHaveLength(PERSON_PASSWORD_MAX_FAILED);
  });
});
