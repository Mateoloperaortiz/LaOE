import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { workGroup } from "@/modules/permanence/schema";
import { term } from "@/modules/terms/schema";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { seedCheckIn, seedOccasion } from "../factories";
import { seedBetInPlay } from "../factories/predictions";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { E2E_TERM } from "./calendar";
import { test } from "./fixtures";
import { E2E_CLOSING_TERM, memberPerson, termByCode, workCommitteeId } from "./identities";
import { openAs } from "./sessions";

// Cierre de puntos como ADMIN (ADR-035) sobre el término de pruebas que siembra el global-setup;
// nunca sobre el término actual.
test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("GH ve las asambleas del término y cierra los puntos con el standing congelado", async ({
  page,
}) => {
  const { id: termId } = await termByCode(E2E_CLOSING_TERM);
  await page.goto("/admin/asambleas");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    t("T-637", { término: E2E_TERM.code }),
  );
  await expect(page.getByRole("link", { name: tList("T-639")[1], exact: true })).toBeVisible();
  await expectNoViolations(page);

  await page.goto(`/admin/cierre?termId=${termId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    t("T-644", { término: E2E_CLOSING_TERM }),
  );
  await page.getByRole("link", { name: t("T-647") }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText(copyPattern("T-163", { término: "2019-2" }))).toBeVisible();
  await panel.getByRole("button", { name: t("T-647") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  await expect(page.getByText(copyPattern("T-648"))).toBeVisible();
  await expect(page.getByRole("heading", { name: tList("T-649")[0] })).toBeVisible();
  await expectNoViolations(page);

  // Los exportes de participación salen en CSV; los personales quedan auditados con el step-up del ingreso.
  const occasions = await page.request.get("/api/export/ocasiones");
  expect(occasions.status()).toBe(200);
  expect(occasions.headers()["content-type"]).toContain("text/csv");
  expect(await occasions.text()).toContain("titulo");
  for (const kind of ["check-ins", "ledger", "rankings", "asambleas"]) {
    const response = await page.request.get(`/api/export/${kind}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toContain(`${kind}-`);
  }
  await page.goto("/admin/sistema/alias");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(tList("T-658")[0]);
});

/** El miembro de pruebas apostó 5 GH Points en un partido de hace años que nadie resolvió. */
async function seedUnresolvedMatch(
  termId: string,
  personId: string,
  status: "CLOSED" | "CANCELLED" = "CLOSED",
) {
  const match = {
    title: "e2e-Final de voleibol",
    category: "ATHLETIC_MATCH",
    status,
    startsAt: new Date("2019-10-10T20:00:00Z"),
  } as const;
  const { id: occasionId } = await seedOccasion(termId, match);
  await seedCheckIn(occasionId, personId, "APPROVED");
  await seedBetInPlay({ occasionId, personId, termId, stake: 5 }, ["Gana la OE", "Pierde la OE"]);
  return match;
}

async function leadAthletic(personId: string) {
  await getDb()
    .update(workGroup)
    .set({ leaderPersonId: personId })
    .where(eq(workGroup.id, await workCommitteeId("ATHLETIC")));
}

test("un pronóstico en juego detiene el cierre hasta que quien lidera el Athletic lo resuelve", async ({
  page,
  browser,
}) => {
  const { id: termId } = await termByCode(E2E_CLOSING_TERM);
  const member = await memberPerson();
  await leadAthletic(member.id);
  const closing = page.getByRole("dialog").getByRole("button", { name: t("T-647") });

  // La apuesta entra con el panel de cerrar ya abierto: el cierre la ve igual.
  await page.goto(`/admin/cierre?termId=${termId}&accion=cerrar`);
  await expect(closing).toBeVisible();
  const match = await seedUnresolvedMatch(termId, member.id);
  await closing.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(t("T-6059", { n: 1, m: 5 }));
  expect((await termByCode(E2E_CLOSING_TERM)).pointsClosedAt).toBeNull();

  // ADMIN ve qué partido falta y a quién pedírselo; el panel no sale ni por la dirección.
  await page.goto(`/admin/cierre?termId=${termId}&accion=cerrar`);
  await expect(page.getByText(t("T-6059", { n: 1, m: 5 }))).toBeVisible();
  const place = { partido: match.title, fecha: formatDateTime(match.startsAt), n: 1 };
  await expect(page.getByRole("listitem").getByText(t("T-6061", place))).toBeVisible();
  await expect(page.getByRole("link", { name: t("T-647") })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectNoViolations(page);
  await page.getByRole("link", { name: tList("T-6060")[1] }).click();
  await expect(page.getByRole("row", { name: /Athletic/ })).toContainText("Miembro");

  // Quien lidera el Athletic llega por la página de su comité, y el partido le sale aunque sea viejo.
  const leader = await openAs(browser, "member");
  await leader.goto("/admin");
  await leader.getByRole("link", { name: tList("T-5146")[0] }).click();
  const section = leader.getByRole("region", { name: match.title });
  const [, , , , , , result, resolve] = tList("T-5147");
  await section.getByRole("combobox", { name: result }).selectOption({ label: "Gana la OE" });
  await section.getByRole("button", { name: resolve, exact: true }).click();
  await expect(leader.getByText(tList("T-4302")[0], { exact: true })).toBeVisible();
  await expect(section).toHaveCount(0);

  await page.goto(`/admin/cierre?termId=${termId}`);
  await page.getByRole("link", { name: t("T-647") }).click();
  await closing.click();
  await expect(page.getByText(copyPattern("T-648"))).toBeVisible();
});

test("sin semestre vigente, el cierre dice que primero hay que crearlo", async ({ page }) => {
  const { id: termId } = await termByCode(E2E_CLOSING_TERM);
  await seedUnresolvedMatch(termId, (await memberPerson()).id);
  await getDb()
    .update(term)
    .set({ startsOn: "2018-01-15", endsOn: "2018-05-30" })
    .where(eq(term.code, E2E_TERM.code));

  await page.goto(`/admin/cierre?termId=${termId}`);
  const [notice, toTerms] = tList("T-6062");
  await expect(page.getByText(notice)).toBeVisible();
  await expect(page.getByRole("link", { name: tList("T-6060")[1] })).toHaveCount(0);
  await page.getByRole("link", { name: toTerms }).click();
  await expect(page).toHaveURL(/\/admin\/terminos$/);
});

test("de un partido cancelado sin devolver, quien lidera el Athletic solo puede cancelar el pronóstico", async ({
  browser,
}) => {
  const { id: termId } = await termByCode(E2E_CLOSING_TERM);
  const member = await memberPerson();
  await leadAthletic(member.id);
  const match = await seedUnresolvedMatch(termId, member.id, "CANCELLED");

  const leader = await openAs(browser, "member");
  await leader.goto("/admin/pronosticos");
  const section = leader.getByRole("region", { name: match.title });
  await expect(section.getByText(tList("T-568")[3], { exact: true })).toBeVisible();
  await expect(section.getByRole("button")).toHaveText([tList("T-5147")[5]]);
  await expectNoViolations(leader);
  await section.getByRole("button").click();
  await expect(leader.getByText(tList("T-4302")[0], { exact: true })).toBeVisible();
  await expect(section).toHaveCount(0);
});
