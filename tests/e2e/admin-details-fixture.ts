import { randomBytes } from "node:crypto";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { committee } from "@/modules/people/schema";
import {
  seedCall,
  seedCampaign,
  seedCard,
  seedDocument,
  seedEdition,
  seedEmailTemplate,
  seedEvent,
  seedForm,
  seedOccasion,
  seedOrganization,
  seedPipeline,
  seedSegment,
  seedWorkGroup,
} from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { adminPerson, currentTerm } from "./identities";

// Los 16 detalles que completan las rutas estáticas de admin-responsive, compartidos por los
// escenarios de anchos móviles y amplios. Datos independientes de otras suites; no se publican
// documentos, se envían campañas ni se alteran personas existentes.
function first<T>(rows: T[]): T {
  const row = rows[0];
  if (!row) throw new Error("No se creó el dato sintético");
  return row;
}

export interface AdminDetails {
  routes: string[];
  pipelineId: string;
}

export async function seedAdminDetails(): Promise<AdminDetails> {
  const db = getDb();
  const prefix = `e2e-ui-${randomBytes(4).toString("hex")}`;
  const current = await currentTerm();
  const admin = await adminPerson();
  const [pixel] = await db.select().from(committee).where(eq(committee.slug, "pixel"));
  if (!pixel) throw new Error("Faltan las referencias sintéticas del E2E");
  const templateId = await seedEmailTemplate(prefix, {
    name: prefix,
    subject: "Prueba de diseño",
    body: "Texto sintético de la plantilla.",
  });
  const audienceId = await seedSegment(prefix);
  const campaignId = await seedCampaign(prefix, templateId, audienceId);
  const organizationId = await seedOrganization(prefix, "OTHER");
  const flow = await seedPipeline(
    prefix,
    "CUSTOM",
    ["Pendiente de revisar", "En conversación", "Confirmación", "Finalizado"].map((name) => ({
      name,
    })),
  );
  await seedCard(
    flow.id,
    first(flow.stages).id,
    { organizationId },
    { title: "Tarjeta de prueba con un título largo para revisar el ajuste de líneas" },
  );
  const groupId = await seedWorkGroup(current.id, prefix, { kind: "GAP" });
  const callId = await seedCall(current.id, groupId, {
    title: prefix,
    opensAt: new Date(Date.now() - 86_400_000),
    closesAt: new Date(Date.now() + 7 * 86_400_000),
    status: "DRAFT",
  });
  const formId = await seedForm(prefix, {
    title: prefix,
    status: "DRAFT",
    actions: {},
    fields: [
      {
        key: "motivacion",
        type: "TEXT",
        label:
          "Una pregunta con un texto extenso para revisar la disposición de sus acciones en celular",
        required: true,
      },
      { key: "comentario", type: "TEXTAREA", label: "Comentario adicional", required: false },
    ],
  });
  const eventId = await seedEvent(prefix, prefix);
  const editionId = await seedEdition(eventId, prefix, prefix, {
    startsAt: new Date(Date.now() + 86_400_000),
  });
  const activity = await seedOccasion(current.id, {
    publicId: randomBytes(5).toString("hex"),
    title: prefix,
    points: 0,
    startsAt: new Date(),
    checkInOpensAt: new Date(Date.now() - 60_000),
    checkInClosesAt: new Date(Date.now() + 3_600_000),
    status: "OPEN",
  });
  const documentId = await seedDocument(prefix, { version: "Versión de prueba, texto libre" });
  const routes = [
    `/admin/campanas/${campaignId}`,
    `/admin/comites/${pixel.slug}`,
    `/admin/comites/${pixel.slug}/permanencia`,
    `/admin/convocatorias/${callId}`,
    `/admin/documentos/${documentId}`,
    `/admin/eventos/${eventId}/ediciones`,
    `/admin/eventos/${eventId}/ediciones/${editionId}/inscritos`,
    `/admin/formularios/${formId}`,
    `/admin/formularios/${formId}/respuestas`,
    `/admin/ocasiones/${activity.id}`,
    `/admin/ocasiones/${activity.id}/anfitrion`,
    `/admin/organizaciones/${organizationId}`,
    `/admin/permanencia/grupos/${groupId}`,
    `/admin/personas/${admin.id}`,
    `/admin/pipelines/${flow.id}`,
    `/admin/plantillas/${templateId}`,
  ];
  return { routes, pipelineId: flow.id };
}

/** Cada detalle responde, tiene un solo título, no desborda el ancho y pasa axe en ese tema. */
export async function checkAdminDetails(
  page: Page,
  testInfo: TestInfo,
  routes: string[],
  width: number,
  colorScheme: "light" | "dark",
): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme });
  for (const href of routes) {
    await test.step(href, async () => {
      const response = await page.goto(href);
      expect(response?.status()).toBeLessThan(400);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        href,
      ).toBe(true);
      await expectNoViolations(page);
      if (/\/(pipelines|formularios|ocasiones)\/[^/]+$/.test(href)) {
        await page.screenshot({
          path: testInfo.outputPath(`${href.split("/")[2]}-${width}-${colorScheme}.png`),
          fullPage: true,
        });
      }
    });
  }
}
