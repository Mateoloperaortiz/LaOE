import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import type { Actor } from "@/modules/identity";
import {
  checkInLink,
  getOccasion,
  rotatingCodeAt,
  secondsUntilRotation,
} from "@/modules/participation";
import {
  currentTermCode,
  seedCheckIn,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedOccasion,
  seedTerm,
} from "../factories";
import { adminActor, memberActor } from "../factories/actor";
import { countQueries } from "../helpers/queries";
import { truncateAll } from "./db";

// El sondeo de la consola en vivo (ADR-035): la ruta que la consola pide cada 4 segundos, con el
// dominio de verdad contra Postgres. Solo se simula quién tiene sesión, que la ruta lee de las
// cookies de la solicitud. Lo que responde se fija primero, y después cuánto lee para responderlo.

let signedIn: Actor | null = null;

vi.mock("next/headers", () => import("../helpers/next"));
vi.mock("next/navigation", () => import("../helpers/next"));
vi.mock("@/modules/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/identity")>()),
  getActor: async () => signedIn,
}));

const { GET } = await import("@/app/api/ocasiones/[id]/live/route");

/** Un sondeo de la consola, como lo manda el navegador. */
function poll(id: string): Promise<Response> {
  return GET(new Request(`http://casa.test/api/ocasiones/${id}/live`), {
    params: Promise.resolve({ id }),
  });
}

describe("sondeo de la consola en vivo: lo que responde la ruta", () => {
  beforeEach(async () => {
    signedIn = null;
    await truncateAll();
  });
  afterAll(closeDb);

  it("sin sesión responde 401 y nada de la ocasión", async () => {
    const termId = await seedTerm(currentTermCode());
    const { id } = await seedOccasion(termId);

    const response = await poll(id);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "sin sesión" });
  });

  it("una ocasión que no existe responde 404", async () => {
    signedIn = adminActor(await seedMember("admin@test.dev"));

    const response = await poll("no-existe");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "no existe" });
  });

  it("a quien no opera la ocasión le responde 403 y nada de la ocasión", async () => {
    const termId = await seedTerm(currentTermCode());
    const { id } = await seedOccasion(termId);
    signedIn = memberActor(await seedMember("socia@test.dev"));

    const response = await poll(id);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "sin permiso" });
  });

  it("a quien la opera por su cargo en el comité de la ocasión le responde el snapshot, y a quien solo es miembro de ese comité, 403", async () => {
    const termId = await seedTerm(currentTermCode());
    const committeeId = await seedCommittee("c1");
    const { id } = await seedOccasion(termId, { committeeId });
    const operator = await seedMember("logistica@test.dev");
    const member = await seedMember("miembro@test.dev");
    // Logística trae la capacidad OCCASIONS (ADR-058); ser miembro del comité no trae ninguna.
    await seedCommitteeMembership(operator, committeeId, termId, "LOGISTICA");
    await seedCommitteeMembership(member, committeeId, termId);

    signedIn = memberActor(operator);
    const allowed = await poll(id);
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("cache-control")).toBe("no-store");
    expect((await allowed.json()).status).toBe((await getOccasion(id))?.status);

    signedIn = memberActor(member);
    const denied = await poll(id);
    expect(denied.status).toBe(403);
    expect(Object.keys(await denied.json())).toEqual(["error"]);
  });

  it("a quien la opera le responde el snapshot sin caché: estado, conteos, últimos registros y el código vigente en el enlace y el QR", async () => {
    const termId = await seedTerm(currentTermCode());
    const secret = "secreto-de-prueba";
    const { id, publicId } = await seedOccasion(termId, {
      requireRotatingCode: true,
      rotatingSecret: secret,
    });
    const ana = await seedMember("ana@test.dev", { firstName: "Ana", lastName: "Uno" });
    const beto = await seedMember("beto@test.dev", { firstName: "Beto", lastName: "Dos" });
    await seedCheckIn(id, ana);
    await seedCheckIn(id, beto, "PENDING");
    signedIn = adminActor(await seedMember("admin@test.dev"));

    const response = await poll(id);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual([
      "code",
      "counts",
      "generatedAt",
      "link",
      "qrSvg",
      "recent",
      "status",
    ]);
    expect(body.status).toBe((await getOccasion(id))?.status);
    expect(body.counts).toEqual({ PENDING: 1, APPROVED: 1, REJECTED: 0, CANCELLED: 0, EXCUSED: 0 });
    expect(
      body.recent
        .map((item: { name: string; status: string; source: string }) => [
          item.name,
          item.status,
          item.source,
        ])
        .sort(),
    ).toEqual([
      ["Ana Uno", "APPROVED", "ADMIN"],
      ["Beto Dos", "PENDING", "ADMIN"],
    ]);
    const at = new Date(body.generatedAt);
    expect(body.code).toEqual({
      value: rotatingCodeAt(secret, id, at),
      secondsLeft: secondsUntilRotation(at),
    });
    expect(body.link).toBe(checkInLink(publicId, body.code.value));
    expect(body.qrSvg.startsWith("<svg")).toBe(true);
  });

  it("sin código rotativo el snapshot no trae código y el enlace va limpio", async () => {
    const termId = await seedTerm(currentTermCode());
    const { id, publicId } = await seedOccasion(termId);
    signedIn = adminActor(await seedMember("admin@test.dev"));

    const body = await (await poll(id)).json();

    expect(body.code).toBeNull();
    expect(body.link).toBe(checkInLink(publicId, null));
    expect(body.recent).toEqual([]);
  });
});

describe("sondeo de la consola en vivo: cuánto lee la ruta (DT-308)", () => {
  beforeEach(async () => {
    signedIn = null;
    await truncateAll();
  });
  afterAll(closeDb);

  it("lee la ocasión una sola vez: la que leyó para decidir el permiso es la que arma el snapshot", async () => {
    const termId = await seedTerm(currentTermCode());
    const { id } = await seedOccasion(termId);
    await seedCheckIn(id, await seedMember("ana@test.dev", { firstName: "Ana", lastName: "Uno" }));
    signedIn = adminActor(await seedMember("admin@test.dev"));

    const { result, queries } = await countQueries(() => poll(id));

    expect(result.status).toBe(200);
    expect(
      queries.map((query) => query.text).filter((text) => text.includes('from "occasion"')),
    ).toHaveLength(1);
    // La ocasión, los conteos por estado, los últimos registros y sus personas. Eran 5.
    expect(queries.length).toBeLessThanOrEqual(4);
  });

  it("a quien la opera por su cargo, y no por ser admin, también le lee la ocasión una sola vez", async () => {
    const termId = await seedTerm(currentTermCode());
    const committeeId = await seedCommittee("c1");
    const { id } = await seedOccasion(termId, { committeeId });
    const operator = await seedMember("logistica@test.dev");
    await seedCommitteeMembership(operator, committeeId, termId, "LOGISTICA");
    signedIn = memberActor(operator);

    const { result, queries } = await countQueries(() => poll(id));

    expect(result.status).toBe(200);
    // Decidir el permiso por el cargo suma sus lecturas de `people`; ninguna vuelve por la ocasión.
    expect(
      queries.map((query) => query.text).filter((text) => text.includes('from "occasion"')),
    ).toHaveLength(1);
  });
});
