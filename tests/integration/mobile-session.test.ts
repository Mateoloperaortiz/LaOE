import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mobileActor } from "@/app/api/mobile/_lib/access";
import { POST as command } from "@/app/api/mobile/action/route";
import { POST as grantRequest } from "@/app/api/mobile/activation/route";
import { GET as myReturns } from "@/app/api/mobile/inventory/returns/route";
import { DELETE, GET, POST } from "@/app/api/mobile/session/route";
import { closeDb } from "@/db/client";
import { getPreferences } from "@/modules/comms";
import { issueAccessGrantAs } from "@/modules/identity";
import {
  seedConsent,
  seedCredential,
  seedMember,
  seedMembership,
  seedPerson,
  seedTerm,
} from "../factories";
import { truncateAll } from "./db";

// Se sustituye solo la tienda HTTP de Next. El dominio comprueba la contraseña, abre la sesión en
// PostgreSQL, lee la membresía y revoca la misma sesión que usaría un navegador.
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "" }) }));
const jar = vi.hoisted(() => new Map<string, { value: string; expires?: Date }>());
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => jar.get(name),
    set: (cookie: { name: string; value: string; expires?: Date }) => jar.set(cookie.name, cookie),
    delete: (name: string) => jar.delete(name),
  }),
}));

const email = "prueba.nativa@example.org";
const password = "credencial sintética 24";
const url = "http://localhost/api/mobile/session";
function post(body: object, headers: Record<string, string> = {}) {
  return POST(
    new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

describe("sesión del cliente nativo", () => {
  beforeEach(async () => {
    jar.clear();
    await truncateAll();
  });
  afterAll(closeDb);

  it("abre la misma sesión, exige autorización viva y deja de admitirla al salir", async () => {
    const member = await seedMember(email);
    await seedCredential(member, password);
    expect((await GET()).status).toBe(401);
    expect((await myReturns()).status).toBe(401);
    const entered = await post({ method: "password", email, password, remember: true });
    expect(entered.status).toBe(200);
    expect(await entered.json()).toEqual({ ok: true });
    const issued = jar.get("oe_sesion");
    expect(issued?.expires).toBeInstanceOf(Date);
    const session = await GET();
    expect(session.headers.get("cache-control")).toContain("no-store");
    expect(await session.json()).toMatchObject({ email, access: "MEMBER", hasConsent: false });
    expect(await mobileActor("/app")).toHaveProperty("status", 428);
    expect((await myReturns()).status).toBe(428);
    expect(await mobileActor("/autorizacion")).toHaveProperty("personId", member);
    await seedConsent(member);
    expect(await mobileActor("/app")).toHaveProperty("personId", member);
    expect(await (await myReturns()).json()).toEqual({ personId: member, loans: [] });
    const closed = await DELETE(new Request(url, { method: "DELETE" }));
    expect(closed.status).toBe(204);
    expect(jar.has("oe_sesion")).toBe(false);
    if (!issued) throw new Error("La sesión no emitió cookie.");
    jar.set("oe_sesion", issued);
    expect((await GET()).status).toBe(401);
  });

  it("acepta el OTP por una vez y conserva las restricciones de la red de egresados", async () => {
    const alumni = await seedPerson(email, { stage: "ALUMNI" });
    await seedMembership(alumni, await seedTerm(), "INACTIVE", { endReason: "GRADUATION" });
    await seedConsent(alumni);
    expect((await post({ method: "requestCode", email })).status).toBe(202);
    const input = { method: "code", email, code: "123456", remember: false };
    expect((await post(input)).status).toBe(200);
    expect(jar.get("oe_sesion")).not.toHaveProperty("expires");
    expect(await (await GET()).json()).toMatchObject({
      access: "ALUMNI",
      hasConsent: true,
      isAdmin: false,
    });
    expect(await mobileActor("/app/oportunidades")).toHaveProperty("personId", alumni);
    expect(await mobileActor("/app/juegos")).toHaveProperty("status", 403);
    expect((await myReturns()).status).toBe(403);
    expect((await post(input)).status).toBe(401);
  });

  it.each([
    "ACTIVATION",
    "RECOVERY",
  ] as const)("consume el enlace %s una vez y establece la sesión", async (kind) => {
    const issuer = await seedMember("junta.nativa@example.org");
    const person = await seedMember(email);
    const { token } = await issueAccessGrantAs(
      { personId: issuer, ip: null },
      { personId: person, kind },
    );
    const sendGrant = (method: string, extra: Record<string, string> = {}) =>
      grantRequest(
        new Request("http://localhost/api/mobile/activation", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ method, token, ...extra }),
        }),
      );
    const inspection = await sendGrant("inspect");
    expect(inspection.headers.get("cache-control")).toContain("no-store");
    expect(await inspection.json()).toEqual({ kind, name: expect.any(String) });
    expect((await sendGrant("activate", { password, confirmation: "distinta" })).status).toBe(422);
    expect((await sendGrant("activate", { password, confirmation: password })).status).toBe(200);
    expect(jar.get("oe_sesion")?.expires).toBeInstanceOf(Date);
    expect(await (await GET()).json()).toMatchObject({ email, access: "MEMBER" });
    expect((await sendGrant("inspect")).status).toBe(410);
    expect((await sendGrant("activate", { password, confirmation: password })).status).toBe(410);
  });

  it("mantiene el paso de seguridad, las preferencias y la revocación de otras sesiones", async () => {
    const person = await seedMember(email);
    await seedCredential(person, password);
    await seedConsent(person);
    const login = { method: "password", email, password, remember: true };
    await post(login);
    const earlier = jar.get("oe_sesion");
    await post(login);
    const current = jar.get("oe_sesion");
    const apply = (id: string, values: Record<string, string>) =>
      command(
        new Request("http://localhost/api/mobile/action", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id, values }),
        }),
      );
    const choices = {
      pushAnnouncements: "true",
      pushPoints: "false",
      pushReminders: "true",
      emailCampaigns: "false",
      pushWordle: "false",
      pushGamerStreak: "true",
    };
    expect((await apply("settings.preferences", choices)).status).toBe(200);
    expect(await getPreferences(person)).toMatchObject({
      pushPoints: false,
      pushAnnouncements: true,
      pushGamerStreak: true,
      emailCampaigns: false,
    });
    expect((await apply("settings.step.password", { stepUpPassword: "incorrecta" })).status).toBe(
      422,
    );
    expect(
      await (await apply("settings.step.password", { stepUpPassword: password })).json(),
    ).toEqual({ href: "/app/ajustes/privacidad" });
    expect((await apply("settings.sessions.close", {})).status).toBe(200);
    if (!earlier || !current) throw new Error("Las dos sesiones de prueba deben existir.");
    jar.set("oe_sesion", earlier);
    expect((await GET()).status).toBe(401);
    jar.set("oe_sesion", current);
    expect((await GET()).status).toBe(200);
    expect((await apply("wallet.rotate", { confirm: "" })).status).toBe(422);
  });

  it("rechaza escrituras de otros orígenes y formularios de navegador antes de autenticar", async () => {
    const input = { method: "requestCode", email };
    expect((await post(input, { origin: "https://otro.example" })).status).toBe(403);
    expect((await post(input, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(input, { "Content-Type": "text/plain" })).status).toBe(403);
    expect((await post({ method: "code", email, code: "a", remember: false })).status).toBe(400);
  });
});
