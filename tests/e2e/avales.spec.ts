import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { DESK_SECTIONS } from "@/app/admin/_kit/desk-items";
import { getDb } from "@/db/client";
import { requestEventApprovalAs, returnEventApprovalAs } from "@/modules/finance";
import { eventApproval } from "@/modules/finance/schema";
import { recordSanctionAs } from "@/modules/people";
import { sanction } from "@/modules/people/schema";
import { t, tLabels, tList } from "@/shared/copy";
import { seedAppointment, seedCommittee, seedCommitteeMembership, seedMember } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson } from "./identities";

// Los avales de la junta (ADR-195): el aval de evento lo decide la Presidencia por su cargo. El
// miembro de pruebas es Presidencia solo durante la prueba: ve el aval en su Mesa, lo abre y lo
// decide; rechazar exige el motivo. ADMIN ve la lista sin poder decidir. Con la ida y vuelta
// (ADR-197), la Presidencia devuelve con comentarios y cambia el semáforo, el comité envía la
// versión nueva, y el aval se imprime o se guarda en PDF.

const stamp = randomBytes(3).toString("hex");
const inOneMonth = () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
let requestCount = 0;

async function requestedApproval(title: string) {
  const current = await currentTerm();
  const n = ++requestCount;
  const slug = `e2e-avales-${stamp}-${n}`;
  const committee = await seedCommittee(slug, `Comité Avales ${stamp} ${n}`);
  const requester = await seedMember(`e2e-avales-${stamp}-${n}@eafit.edu.co`, {
    firstName: "Dirección",
    lastName: `General ${stamp}`,
    source: "E2E",
  });
  const { id } = await requestEventApprovalAs(
    { personId: requester, ip: null },
    {
      committeeId: committee,
      title,
      eventOn: inOneMonth(),
      riskLevel: "GREEN" as const,
      riskJustification: "Actividad de rutina, sin publicaciones sensibles",
    },
  );
  return { id, termId: current.id, slug };
}

test.describe("la Presidencia", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("ve el aval en su Mesa, lo abre y lo rechaza con su motivo", async ({ page }) => {
    const title = `Feria de talentos ${stamp}`;
    const aval = await requestedApproval(title);
    const member = await memberPerson();
    await seedAppointment(member.id, aval.termId, "PRESIDENT");

    await page.goto("/admin/mesa");
    const toDecide = tLabels("T-5046", DESK_SECTIONS).avales;
    const section = page.getByRole("region", { name: new RegExp(`^${toDecide}`) });
    await section.getByRole("link", { name: new RegExp(title) }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/avales\\?aval=${aval.id}`));
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expectNoViolations(page);

    const [, reject, reason] = tList("T-5086");
    await page.getByRole("button", { name: reject, exact: true }).click();
    await expect(page.getByRole("main").getByText(t("T-5087"))).toBeVisible();

    await page.getByLabel(reason, { exact: true }).fill("Se cruza con la asamblea");
    await page.getByRole("button", { name: reject, exact: true }).click();
    await expect(page.getByRole("main").getByText(t("T-4302"))).toBeVisible();
    const [decided] = await getDb()
      .select()
      .from(eventApproval)
      .where(eq(eventApproval.id, aval.id));
    expect(decided).toMatchObject({
      status: "REJECTED",
      decidedById: member.id,
      decisionNote: "Se cruza con la asamblea",
    });
  });
});

test.describe("la Presidencia, con la ida y vuelta", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("devuelve el aval con comentarios, lo sube a rojo y lo abre para imprimir", async ({
    page,
  }) => {
    const title = `Concierto al aire libre ${stamp}`;
    const aval = await requestedApproval(title);
    const member = await memberPerson();
    await seedAppointment(member.id, aval.termId, "PRESIDENT");

    await page.goto(`/admin/avales?aval=${aval.id}`);
    const [sendBack, comments] = tList("T-5106");
    await page.getByLabel(comments, { exact: true }).fill("Falta el plan de la tarima");
    await page.getByRole("button", { name: sendBack, exact: true }).click();
    await expect(page.getByRole("main").getByText(t("T-4302"))).toBeVisible();

    const [, level, why, change] = tList("T-5107");
    await page.getByLabel(level, { exact: true }).selectOption("RED");
    await page.getByLabel(why, { exact: true }).fill("Se publica en redes con un tema sensible");
    await page.getByRole("button", { name: change, exact: true }).click();
    await expect(page.getByRole("main").getByText(t("T-4302"))).toBeVisible();
    const [redRisk] = tList("T-5105");
    await expect(page.getByText(redRisk, { exact: true })).toBeVisible();
    await expectNoViolations(page);

    const [returned] = await getDb()
      .select()
      .from(eventApproval)
      .where(eq(eventApproval.id, aval.id));
    expect(returned).toMatchObject({ status: "RETURNED", riskLevel: "RED", decidedAt: null });

    const [print] = tList("T-5114");
    await page.getByRole("link", { name: print, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/avales/${aval.id}/imprimir$`));
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText("Falta el plan de la tarima")).toBeVisible();
    await expectNoViolations(page);
  });
});

test.describe("ADMIN", () => {
  test.use({ storageState: "tests/e2e/.auth/admin.json" });

  test("corrige desde el comité un aval devuelto y envía la versión nueva", async ({ page }) => {
    const title = `Cine foro ${stamp}`;
    const aval = await requestedApproval(title);
    const member = await memberPerson();
    await seedAppointment(member.id, aval.termId, "PRESIDENT");
    await returnEventApprovalAs({ personId: member.id, ip: null }, aval.id, {
      note: "Cambien la fecha: se cruza con parciales",
    });

    await page.goto(`/admin/comites/${aval.slug}?area=finanzas`);
    const item = page.getByRole("listitem").filter({ hasText: title });
    await expect(item.getByText("Cambien la fecha: se cruza con parciales")).toBeVisible();
    const [, send, sentLabel, correct] = tList("T-5109");
    await item.getByText(correct, { exact: true }).click();
    const [, eventLabel] = tList("T-2299");
    await item.getByLabel(eventLabel, { exact: true }).fill(`${title} (corregido)`);
    const [risk, why] = tList("T-5103");
    await item.getByLabel(risk, { exact: true }).selectOption("YELLOW");
    await item.getByLabel(why, { exact: true }).fill("Se proyecta una película con público");
    await expectNoViolations(page);
    await item.getByRole("button", { name: send, exact: true }).click();
    await expect(page.getByText(sentLabel, { exact: true })).toBeVisible();

    const [newcomer] = await getDb()
      .select()
      .from(eventApproval)
      .where(eq(eventApproval.id, aval.id));
    expect(newcomer).toMatchObject({
      status: "PENDING",
      version: 2,
      title: `${title} (corregido)`,
      riskLevel: "YELLOW",
    });
  });

  test("ve los avales pendientes, pero no los decide: los decide la Presidencia", async ({
    page,
  }) => {
    const title = `Torneo de debate ${stamp}`;
    const aval = await requestedApproval(title);

    await page.goto(`/admin/avales?aval=${aval.id}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    const [approve, , , decidedBy] = tList("T-5086");
    await expect(page.getByRole("button", { name: approve, exact: true })).toHaveCount(0);
    await expect(
      page.getByText(decidedBy.replace("{cargo}", "Presidencia"), { exact: true }),
    ).toBeVisible();
  });
});

test.describe("la VP de Gestión Humana", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("ve en su Mesa la falta que anotó un comité y la avala", async ({ page }) => {
    const current = await currentTerm();
    const member = await memberPerson();
    const committee = await seedCommittee(`e2e-faltas-gh-${stamp}`, `Comité Faltas GH ${stamp}`);
    const direction = await seedMember(`e2e-direccion-gh-${stamp}@eafit.edu.co`, { source: "E2E" });
    const recorded = await seedMember(`e2e-anotada-${stamp}@eafit.edu.co`, {
      firstName: "Persona",
      lastName: `Anotada ${stamp}`,
      source: "E2E",
    });
    await seedCommitteeMembership(recorded, committee, current.id);
    await seedAppointment(member.id, current.id, "VP_GH");
    const { id } = await recordSanctionAs(
      { personId: direction, ip: null },
      recorded,
      {
        termId: current.id,
        kind: "WARNING",
        cause: "Faltó a la reunión sin excusa; en descargos reconoció la falta",
        occurredOn: new Date().toISOString().slice(0, 10),
      },
      { by: "COMMITTEE", committeeId: committee, termId: current.id },
    );

    await page.goto("/admin/mesa");
    const section = page.getByRole("region", {
      name: new RegExp(`^${tLabels("T-5046", DESK_SECTIONS).avales}`),
    });
    await section.getByRole("link", { name: new RegExp(`Persona Anotada ${stamp}`) }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/avales\\?falta=${id}`));
    await expectNoViolations(page);
    const [approve] = tList("T-5086");
    await page.getByRole("button", { name: approve, exact: true }).click();
    await expect(page.getByRole("main").getByText(t("T-4302"))).toBeVisible();

    const [endorsed] = await getDb().select().from(sanction).where(eq(sanction.id, id));
    expect(endorsed).toMatchObject({ status: "APPROVED", decidedById: member.id });
  });
});
