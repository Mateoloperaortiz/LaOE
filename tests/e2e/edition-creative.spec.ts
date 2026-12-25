import { expect } from "@playwright/test";
import { listCreativeApprovals } from "@/modules/comms";
import { deleteObject } from "@/shared/adapters/storage";
import { t, tList } from "@/shared/copy";
import { prepareBoardScenarios } from "../review/board-scenarios";
import { signIn } from "./board-sign-in";
import { test } from "./fixtures";

test("Mercadeo de INVENTIVA solicita el aval y registra la publicación externa de su edición", async ({
  browser,
}) => {
  test.slow();
  const session = await prepareBoardScenarios();
  const title = "Apertura de inscripciones a INVENTIVA";
  const channel = "Instagram de INVENTIVA";
  const [, titleLabel, , caption, file, send] = tList("T-5178");
  const [, record, recorded] = tList("T-5182");
  const marketing = await signIn(browser, session, "macroMarketing", "/app/macroeventos");
  await marketing.getByRole("link", { name: t("T-5900"), exact: true }).click();
  await expect(marketing).toHaveURL(/\/app\/macroeventos\/[^/]+\/piezas$/);
  const editionId = new URL(marketing.url()).pathname.split("/")[3];
  try {
    await marketing.getByLabel(titleLabel, { exact: true }).fill(title);
    await marketing.getByLabel(tList("T-5181")[2], { exact: true }).fill(channel);
    await marketing.getByLabel(caption, { exact: true }).fill("Ya puedes inscribirte.");
    await marketing.getByLabel(file, { exact: true }).setInputFiles("public/icons/icon-192.png");
    await marketing.getByRole("button", { name: send, exact: true }).click();
    await expect(marketing.getByRole("status")).toContainText(tList("T-5179")[2]);

    const piece = marketing.locator("article").filter({ hasText: title });
    await expect(piece).toContainText(channel);
    const publish = piece.getByRole("button", { name: record, exact: true });
    await expect(publish).toHaveCount(0);

    const download = await piece.locator("a[download]").getAttribute("href");
    if (!download) throw new Error("Falta el enlace al archivo de la edición");
    expect((await marketing.request.get(download, { maxRedirects: 0 })).status()).toBe(302);
    const committee = await signIn(
      browser,
      session,
      "marketing",
      `/admin/comites/${session.slug}?area=comunicacion`,
    );
    await expect(committee.getByText(title, { exact: true })).toHaveCount(0);
    expect((await committee.request.get(download, { maxRedirects: 0 })).status()).toBe(404);

    const vp = await signIn(browser, session, "communications", "/admin/mesa");
    await vp.getByRole("link").filter({ hasText: title }).click();
    const approval = vp
      .getByRole("region", { name: title, exact: true })
      .or(vp.getByRole("dialog", { name: title, exact: true }));
    await expect(approval).toContainText("INVENTIVA de ensayo");
    await approval.getByRole("button", { name: tList("T-5086")[0], exact: true }).click();
    await expect(vp).toHaveURL(/guardado=1/);

    await marketing.reload();
    await publish.click();
    await expect(marketing.getByRole("status")).toContainText(recorded);
    await expect(piece).toContainText(recorded);
    await expect(publish).toHaveCount(0);
  } finally {
    for (const row of await listCreativeApprovals({ pendingOnly: false })) {
      if (row.editionId === editionId && row.title === title)
        await deleteObject(`creatives/files/${row.id}/${row.digest}`);
    }
  }
});
