import { createId } from "@paralleldrive/cuid2";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { event } from "@/modules/events/schema";
import { addSpaceAs, decideSpaceAs, requestSpaceAs } from "@/modules/inventory";
import { listLogisticsSources } from "@/modules/people";
import { tList } from "@/shared/copy";
import {
  APP_TIME_ZONE,
  addDays,
  atHourIn,
  dateKeyIn,
  utcToZonedInput,
} from "@/shared/lib/dates-pure";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedEdition,
  seedEvent,
  seedMacroeventDirector,
  seedOccasion,
  seedTerm,
} from "../factories";
import { test } from "./fixtures";
import { adminPerson, memberPerson } from "./identities";
import { openAs } from "./sessions";

test.use({ storageState: "tests/e2e/.auth/member.json" });
test("Logística pide un espacio y las direcciones elevan a GH un cruce de macroeventos desde Mi OE", async ({
  page,
  browser,
}) => {
  test.slow();
  const term = await seedTerm();
  const admin = await adminPerson();
  const member = await memberPerson();
  const stamp = Date.now().toString(36);
  const space = `Sala de ensayo ${stamp}`;
  const day = addDays(dateKeyIn(APP_TIME_ZONE, new Date()), 2);
  const start = atHourIn(APP_TIME_ZONE, day, 10);
  const end = atHourIn(APP_TIME_ZONE, day, 11);
  const prompts = tList("T-5195");
  const catalog = tList("T-5196");
  const booking = tList("T-5197");
  const vp = await openAs(browser, "admin");
  await seedAppointment(admin.id, term, "VP_ADMIN");
  const committee = await seedCommittee(`log-espacio-${stamp}`);
  await seedCommitteeMembership(member.id, committee, term, "LOGISTICA");
  await page.goto("/app/yo");
  await page.getByRole("link", { name: prompts[0], exact: true }).click();
  const origin = new URL(page.url()).origin;
  await vp.goto(`${origin}/app/coordinacion`);
  await vp.getByLabel(catalog[1], { exact: true }).fill(space);
  await vp.getByRole("button", { name: catalog[2] }).click();
  await expect(vp.getByText(`${space} · ${catalog[5]}`, { exact: true })).toBeVisible();
  await page.reload();
  const request = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: booking[0], exact: true }) });
  await request
    .getByRole("combobox", { name: booking[1], exact: true })
    .selectOption({ label: space });
  await request.getByLabel(booking[3], { exact: true }).fill(utcToZonedInput(start, APP_TIME_ZONE));
  await request.getByLabel(booking[4], { exact: true }).fill(utcToZonedInput(end, APP_TIME_ZONE));
  await request.getByLabel(booking[5], { exact: true }).fill("Ensayo de coordinación");
  await request.getByRole("button", { name: booking[6] }).click();
  await expect(
    page.getByRole("heading", { name: `${space} · ${tList("T-5157")[0]}` }),
  ).toBeVisible();
  await vp.reload();
  await vp
    .locator("article")
    .filter({ hasText: space })
    .getByRole("button", { name: booking[10] })
    .click();
  await expect(vp.getByRole("heading", { name: `${space} · ${tList("T-5157")[1]}` })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: `${space} · ${tList("T-5157")[1]}` }),
  ).toBeVisible();
  await seedAppointment(admin.id, term, "VP_GH");
  for (const slug of ["inventiva", "dias-eafit"]) {
    const [known] = await getDb().select({ id: event.id }).from(event).where(eq(event.slug, slug));
    const editionId = await seedEdition(
      known?.id ?? (await seedEvent(slug, slug)),
      `${slug}-${stamp}`,
      `Edición ${stamp}`,
    );
    await seedOccasion(term, {
      title: `${slug} ${stamp}`,
      kind: "EDITION_SESSION",
      editionId: editionId,
      status: "DRAFT",
      startsAt: start,
      endsAt: end,
    });
    if (slug === "inventiva")
      await seedMacroeventDirector(member.id, term, editionId, "GESTION_HUMANA");
  }
  await page.goto(`/app/coordinacion?fecha=${day}`);
  const pair = page
    .locator("form")
    .filter({ hasText: `inventiva ${stamp}` })
    .filter({ hasText: `dias-eafit ${stamp}` });
  await pair.getByLabel(prompts[4]).fill("Las dos direcciones siguieron sin acordar una hora");
  await pair.getByRole("button", { name: prompts[5] }).click();
  const caseTitle = `dias-eafit ${stamp}`;
  const decision = "DÍAS cambia el ensayo a las once";
  await expect(page.locator("article").filter({ hasText: caseTitle })).toContainText(prompts[9]);
  await vp.goto(`${origin}/app/coordinacion?fecha=${day}`);
  const reported = vp
    .locator("article")
    .filter({ hasText: caseTitle })
    .filter({ hasText: `inventiva ${stamp}` });
  await reported.getByLabel(prompts[7], { exact: true }).fill(decision);
  await reported.getByRole("button", { name: prompts[8] }).click();
  await expect(reported).toContainText(decision);
  await page.reload();
  await expect(page.locator("article").filter({ hasText: caseTitle })).toContainText(decision);
});

test("Logística cancela un espacio aprobado y la VP revoca otro con motivo desde Mi OE", async ({
  page,
  browser,
}) => {
  const term = await seedTerm();
  const admin = await adminPerson();
  const member = await memberPerson();
  const stamp = Date.now().toString(36);
  const day = addDays(dateKeyIn(APP_TIME_ZONE, new Date()), 3);
  const start = atHourIn(APP_TIME_ZONE, day, 14);
  const end = atHourIn(APP_TIME_ZONE, day, 15);
  const [, cancelled, revoked] = tList("T-5206");
  const [, cancel, revoke, revokeNote] = tList("T-5207");
  await seedAppointment(admin.id, term, "VP_ADMIN");
  const committee = await seedCommittee(`log-libera-${stamp}`);
  await seedCommitteeMembership(member.id, committee, term, "LOGISTICA");
  const [source] = await listLogisticsSources(member.id);
  if (!source) throw new Error("Falta Logística");
  const vpActor = { personId: admin.id, ip: null };
  const toCancel = `Sala cancelada ${stamp}`;
  const toRevoke = `Sala revocada ${stamp}`;
  for (const name of [toCancel, toRevoke]) {
    const spaceId = await addSpaceAs(vpActor, name);
    const id = await requestSpaceAs(
      { personId: member.id, ip: null },
      {
        id: createId(),
        spaceId,
        sourceKind: source.kind,
        sourceId: source.id,
        startsAt: start,
        endsAt: end,
        purpose: "Ensayo de liberación",
      },
    );
    await decideSpaceAs(vpActor, id, { decision: "APPROVED" });
  }
  await page.goto("/app/coordinacion");
  await page
    .locator("article")
    .filter({ hasText: toCancel })
    .getByRole("button", { name: cancel, exact: true })
    .click();
  await expect(page.getByRole("heading", { name: `${toCancel} · ${cancelled}` })).toBeVisible();
  const vp = await openAs(browser, "admin");
  await vp.goto(new URL("/app/coordinacion", page.url()).href);
  await expect(vp.getByRole("heading", { name: `${toCancel} · ${cancelled}` })).toBeVisible();
  const approved = vp.locator("article").filter({ hasText: toRevoke });
  await approved.getByLabel(revokeNote, { exact: true }).fill("La sala entra a mantenimiento");
  await approved.getByRole("button", { name: revoke, exact: true }).click();
  await expect(vp.getByRole("heading", { name: `${toRevoke} · ${revoked}` })).toBeVisible();
  await page.reload();
  const mine = page.locator("article").filter({ hasText: toRevoke });
  await expect(page.getByRole("heading", { name: `${toRevoke} · ${revoked}` })).toBeVisible();
  await expect(mine).toContainText("La sala entra a mantenimiento");
  await expect(mine.getByRole("button", { name: cancel, exact: true })).toHaveCount(0);
});
