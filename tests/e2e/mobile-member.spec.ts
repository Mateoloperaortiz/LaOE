import { type APIRequestContext, expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { issueAccessGrantAs } from "@/modules/identity/domain/access-grant";
import { checkIn } from "@/modules/participation/schema";
import { term } from "@/modules/terms/schema";
import type { MobileScreen } from "@/shared/mobile-screen";
import { seedConsent, seedMembership, seedOccasion, seedPerson } from "../factories";
import { E2E_TERM } from "./calendar";
import { test } from "./fixtures";
import { E2E_EMAIL, E2E_MEMBER_EMAIL, E2E_PASSWORD } from "./global-setup";

test.use({ storageState: { cookies: [], origins: [] } });

async function login(request: APIRequestContext, email: string) {
  const response = await request.post("/api/mobile/session", {
    data: { method: "password", email, password: E2E_PASSWORD, remember: false },
  });
  expect(response.ok()).toBe(true);
}
const read = (request: APIRequestContext, path: string) =>
  request.get("/api/mobile/screen", { params: { path } });

test("la sesión móvil comparte Hoy, agenda y asistencia con la casa y registra una sola vez", async ({
  request,
}) => {
  expect((await read(request, "/app")).status()).toBe(401);
  await login(request, E2E_MEMBER_EMAIL);
  const db = getDb();
  const [current] = await db.select({ id: term.id }).from(term).where(eq(term.code, E2E_TERM.code));
  if (!current) throw new Error("Falta el semestre de prueba");
  const activity = await seedOccasion(current.id, {
    title: "Actividad de la app",
    location: "Bloque 38",
    points: 20,
  });
  const home = await read(request, "/app");
  expect(home.headers()["cache-control"]).toContain("no-store");
  expect(await home.json()).toMatchObject({
    home: { unread: expect.any(Number) },
    sections: expect.any(Array),
  });

  const agenda = await read(request, `/app/agenda?actividad=ocasion-${activity.id}`);
  const agendaScreen: MobileScreen = await agenda.json();
  const attendance = agendaScreen.sections
    .flatMap((section) => section.rows)
    .find((row) => row.primary);
  expect(attendance?.href).toBe(`/a/${activity.publicId}`);
  const scan = await read(request, `/a/${activity.publicId}`);
  const detail: MobileScreen = await scan.json();
  const registration = detail.sections
    .flatMap((section) => section.rows)
    .find((row) => row.action?.id === "checkIn")?.action;
  expect(registration?.values?.publicId).toBe(activity.publicId);
  const data = { id: registration?.id, values: registration?.values };
  const response = await request.post("/api/mobile/action", { data });
  expect(await response.json()).toEqual({ href: `/a/${activity.publicId}?r=puntos` });
  const replay = await request.post("/api/mobile/action", { data });
  expect(await replay.json()).toEqual({ href: `/a/${activity.publicId}?r=repetido` });
  expect(
    await db.select({ id: checkIn.id }).from(checkIn).where(eq(checkIn.occasionId, activity.id)),
  ).toHaveLength(1);
  expect((await request.delete("/api/mobile/session")).status()).toBe(204);
  expect((await read(request, "/app/carnet")).status()).toBe(401);
});

test("los destinos del socio y de operación aplican sus permisos a la misma sesión", async ({
  request,
}) => {
  await login(request, E2E_MEMBER_EMAIL);
  for (const path of [
    "/app/yo",
    "/app/solicitudes",
    "/app/inventario",
    "/app/asistencia",
    "/app/convocatorias",
    "/app/fotos",
    "/app/normativa",
    "/app/juegos",
  ]) {
    const response = await read(request, path);
    expect(response.status(), path).toBe(200);
    expect(await response.json(), path).toMatchObject({
      title: expect.any(String),
      sections: expect.any(Array),
    });
  }
  expect((await read(request, "/admin")).status()).toBe(404);
  expect((await read(request, "/admin/ocasiones/ocasionsinacceso")).status()).toBe(404);
  const game = await request.get("/api/mobile/games/wordle");
  expect(game.ok()).toBe(true);
  expect(game.headers()["cache-control"]).toContain("no-store");
  await request.delete("/api/mobile/session");
  await login(request, E2E_EMAIL);
  const admin = await read(request, "/admin");
  const navigation: MobileScreen = await admin.json();
  expect(
    navigation.sections
      .flatMap((section) => section.rows)
      .some((row) => row.href === "/admin/campo"),
  ).toBe(true);
});

test("una solicitud de licencia creada en el teléfono puede retirarse desde su ficha", async ({
  request,
}) => {
  await login(request, E2E_MEMBER_EMAIL);
  const leave: MobileScreen = await (await read(request, "/app/solicitudes?tipo=licencia")).json();
  const create = leave.sections
    .flatMap((section) => section.rows)
    .find((row) => row.action?.id === "request.create")?.action;
  expect(create?.fields).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: "until", type: "date" })]),
  );
  const reason = "Licencia del escenario móvil de pruebas.";
  const result = await request.post("/api/mobile/action", {
    data: { id: create?.id, values: { ...create?.values, reason, until: E2E_TERM.endsOn } },
  });
  expect(await result.json()).toMatchObject({ href: expect.stringContaining("enviada=1") });
  const history: MobileScreen = await (await read(request, "/app/solicitudes")).json();
  const cancel = history.sections
    .flatMap((section) => section.rows)
    .find((row) => row.detail?.includes(reason))?.action;
  expect(cancel?.id).toBe("request.withdraw");
  const withdrawn = await request.post("/api/mobile/action", {
    data: { id: cancel?.id, values: cancel?.values },
  });
  expect(await withdrawn.json()).toMatchObject({ href: expect.stringContaining("retirada=1") });
  const after: MobileScreen = await (await read(request, "/app/solicitudes")).json();
  const record = after.sections
    .flatMap((section) => section.rows)
    .find((row) => row.detail?.includes(reason));
  expect(record).toBeDefined();
  expect(record?.action).toBeUndefined();
});

test("un egresado puede activar su cuenta y ver su red, y la casa protege la agenda y los juegos", async ({
  request,
}) => {
  const [current] = await getDb()
    .select({ id: term.id })
    .from(term)
    .where(eq(term.code, E2E_TERM.code));
  if (!current) throw new Error("Falta el semestre de prueba");
  const personId = await seedPerson("e2e-alumni-movil@eafit.edu.co", {
    firstName: "Egresada",
    lastName: "Móvil",
    stage: "ALUMNI",
    source: "E2E",
  });
  await seedMembership(personId, current.id, "INACTIVE", { endReason: "GRADUATION" });
  await seedConsent(personId);
  const { token } = await issueAccessGrantAs(SYSTEM_ACTOR, { personId, kind: "ACTIVATION" });
  const activation = await request.post("/api/mobile/activation", {
    data: { method: "activate", token, password: E2E_PASSWORD, confirmation: E2E_PASSWORD },
  });
  expect(activation.ok()).toBe(true);
  expect((await read(request, "/app/egresados")).status()).toBe(200);
  const denied = await read(request, "/app/agenda");
  expect(denied.status()).toBe(403);
  expect(await denied.json()).toMatchObject({ path: "/app/egresados" });
  expect((await request.get("/api/mobile/games/wordle")).status()).toBe(403);
});
