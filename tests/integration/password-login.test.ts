import { count, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { getEnv } from "@/env";
import { findPasswordHash, signInWithPassword } from "@/modules/identity/domain/password";
import {
  emailLogDigest,
  LOGIN_MAX_PER_EMAIL,
  LOGIN_MAX_PER_IP,
} from "@/modules/identity/domain/pure";
import { resolveActor } from "@/modules/identity/domain/session";
import { loginAttempt } from "@/modules/identity/schema";
import { seedCredential } from "../factories";
import { seedAccount } from "../helpers/accounts";
import { captureLogs, expectNoEmail, recordsOf } from "../helpers/logs";
import { db, truncateAll } from "./db";

// Ingreso con la contraseña propia (ADR-051): la respuesta no distingue quién está en el roster.

const PASSWORD = "trapecio verde 41";
const IP = "10.0.0.7";

async function withPassword(email: string, status?: "ACTIVE" | "INACTIVE"): Promise<string> {
  const personId = await seedAccount(email, status);
  await seedCredential(personId, PASSWORD);
  return personId;
}

async function failuresFor(email: string): Promise<number> {
  const [row] = await db()
    .select({ n: count() })
    .from(loginAttempt)
    .where(eq(loginAttempt.email, email));
  return row?.n ?? 0;
}

const signIn = (email: string, password: string, ip: string | null = IP) =>
  signInWithPassword({ email, password, ip, userAgent: "vitest", remember: false });

describe("signInWithPassword", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("abre sesión con la contraseña correcta y registra el intento como exitoso", async () => {
    const personId = await withPassword("entra@eafit.edu.co");

    const result = await signIn("Entra@EAFIT.edu.co", PASSWORD);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.personId).toBe(personId);
    const actor = await resolveActor(result.token);
    expect(actor?.personId).toBe(personId);
    const [attempt] = await db().select().from(loginAttempt);
    expect(attempt?.succeeded).toBe(true);
    expect(attempt?.email).toBe("entra@eafit.edu.co");
  });

  it("responde igual y deja el mismo rastro con contraseña mala, sin credencial y sin persona", async () => {
    await withPassword("con-clave@eafit.edu.co");
    await seedAccount("sin-clave@eafit.edu.co");

    const bad = await signIn("con-clave@eafit.edu.co", "otra cosa larga");
    const withoutCredential = await signIn("sin-clave@eafit.edu.co", PASSWORD);
    const nonexistent = await signIn("nadie@eafit.edu.co", PASSWORD);

    for (const result of [bad, withoutCredential, nonexistent]) {
      expect(result).toEqual({ ok: false, reason: "INVALID" });
    }
    expect(await failuresFor("con-clave@eafit.edu.co")).toBe(1);
    expect(await failuresFor("sin-clave@eafit.edu.co")).toBe(1);
    expect(await failuresFor("nadie@eafit.edu.co")).toBe(1);
  });

  it("no deja entrar a quien no está elegible, aunque tenga contraseña", async () => {
    await withPassword("retirada@eafit.edu.co", "INACTIVE");

    expect(await signIn("retirada@eafit.edu.co", PASSWORD)).toEqual({
      ok: false,
      reason: "INVALID",
    });
  });

  it("bloquea por correo y deja de registrar intentos mientras dura el bloqueo", async () => {
    await withPassword("bloqueo@eafit.edu.co");
    for (let i = 0; i < LOGIN_MAX_PER_EMAIL; i += 1) {
      await signIn("bloqueo@eafit.edu.co", `mala ${i} larga`);
    }

    const blocked = await signIn("bloqueo@eafit.edu.co", PASSWORD);

    expect(blocked).toEqual({ ok: false, reason: "LOCKED" });
    // Insistir no alarga el bloqueo: si lo hiciera, cualquiera dejaría a otra persona afuera.
    expect(await failuresFor("bloqueo@eafit.edu.co")).toBe(LOGIN_MAX_PER_EMAIL);
  });

  it("bloquea por IP aunque los correos sean distintos", async () => {
    for (let i = 0; i < LOGIN_MAX_PER_IP; i += 1) {
      await signIn(`quemando-${i}@eafit.edu.co`, "una clave larga mala");
    }
    const personId = await withPassword("victima@eafit.edu.co");

    expect(await signIn("victima@eafit.edu.co", PASSWORD)).toEqual({ ok: false, reason: "LOCKED" });
    // La misma persona entra desde otra IP: el bloqueo es de la red, no de la cuenta.
    const otherIp = await signIn("victima@eafit.edu.co", PASSWORD, "10.0.0.8");
    expect(otherIp.ok).toBe(true);
    if (otherIp.ok) expect(otherIp.personId).toBe(personId);
  });

  it("un ingreso exitoso no cuenta para el límite", async () => {
    await withPassword("limpia@eafit.edu.co");
    for (let i = 0; i < LOGIN_MAX_PER_EMAIL + 2; i += 1) {
      const result = await signIn("limpia@eafit.edu.co", PASSWORD);
      expect(result.ok).toBe(true);
    }
  });

  it("findPasswordHash devuelve null cuando la persona todavía no eligió contraseña", async () => {
    const personId = await seedAccount("nueva@eafit.edu.co");

    expect(await findPasswordHash(personId)).toBeNull();
  });
});

// Lo que alguien teclea sin sesión no queda en los registros (ADR-114): se miran las líneas tal
// como salen del proceso.
describe("registros del ingreso por contraseña", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  const digest = (email: string) => emailLogDigest(getEnv().SESSION_SECRET, email);

  it("un ingreso fallido deja el resumen del correo y nunca el correo, exista o no la persona", async () => {
    await withPassword("clave.k7q2@eafit.edu.co");
    await seedAccount("sinclave.m3x8@eafit.edu.co");

    for (const [email, hadCredential] of [
      ["clave.k7q2@eafit.edu.co", true],
      ["sinclave.m3x8@eafit.edu.co", false],
      ["afuera.z9w4@correo.example", false],
    ] as const) {
      const { result, lines } = await captureLogs(() => signIn(email, "otra cosa larga"));

      expect(result).toEqual({ ok: false, reason: "INVALID" });
      expectNoEmail(lines, email);
      expect(recordsOf(lines, "ingreso: credenciales incorrectas")).toEqual([
        expect.objectContaining({ emailDigest: digest(email), hadCredential }),
      ]);
    }
  });

  it("el mismo correo deja el mismo resumen aunque se escriba distinto, y otro correo deja otro", async () => {
    const first = await captureLogs(() => signIn("afuera.z9w4@correo.example", "una clave mala"));
    const second = await captureLogs(() =>
      signIn("  Afuera.Z9W4@Correo.Example ", "otra clave mala"),
    );
    const other = await captureLogs(() => signIn("vecina.p5r1@correo.example", "una clave mala"));

    const [a, b, c] = [first, second, other].map(
      ({ lines }) => recordsOf(lines, "ingreso: credenciales incorrectas")[0]?.emailDigest,
    );
    expect(a).toBe(digest("afuera.z9w4@correo.example"));
    expect(b).toBe(a);
    expect(c).toBe(digest("vecina.p5r1@correo.example"));
    expect(c).not.toBe(a);
    expectNoEmail(second.lines, "afuera.z9w4@correo.example");
  });

  it("saltar el límite por correo deja el resumen y nunca el correo", async () => {
    const email = "bloqueada.t6h3@eafit.edu.co";
    await withPassword(email);
    for (let i = 0; i < LOGIN_MAX_PER_EMAIL; i += 1) {
      await signIn(email, "una clave larga mala");
    }

    const { result, lines } = await captureLogs(() => signIn(email, PASSWORD));

    expect(result).toEqual({ ok: false, reason: "LOCKED" });
    expectNoEmail(lines, email);
    expect(recordsOf(lines, "ingreso: límite por correo")).toEqual([
      expect.objectContaining({ emailDigest: digest(email) }),
    ]);
  });
});
