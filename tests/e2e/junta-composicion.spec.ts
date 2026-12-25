import { expect } from "@playwright/test";
import { APPOINTMENT_KINDS } from "@/modules/people";
import { tLabels, tList } from "@/shared/copy";
import { seedPermission } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { memberPerson } from "./identities";

// La junta del semestre y sus comités de trabajo (ADR-194): ADMIN ve los seis cargos de los
// Estatutos con su comité de trabajo; quien solo tiene BOARD sigue viendo el panel de agregados y
// no entra acá, porque esta vista lleva nombres (ADR-036).

const [title] = tList("T-5078");
const SEATS = [
  "PRESIDENT",
  "VP_ADMIN",
  "VP_FINANCE",
  "VP_PUBLIC_RELATIONS",
  "VP_COMMUNICATIONS",
  "VP_GH",
] as const;

test.describe("como ADMIN", () => {
  test.use({ storageState: "tests/e2e/.auth/admin.json" });

  test("muestra los seis cargos de la junta con su comité de trabajo", async ({ page }) => {
    await page.goto("/admin/junta/composicion");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const table = page.getByRole("region", { name: title });
    const kinds = tLabels("T-444", APPOINTMENT_KINDS);
    await expect(table.getByRole("rowheader")).toHaveText(SEATS.map((kind) => kinds[kind]));
    const ccm = table.getByRole("row", { name: new RegExp(kinds.VP_COMMUNICATIONS) });
    await expect(ccm).toContainText("(CCM)");
    await expect(
      table.getByRole("row", { name: new RegExp(kinds.VP_PUBLIC_RELATIONS) }),
    ).toContainText("(CAE)");
    await expectNoViolations(page);
  });
});

test.describe("con BOARD y sin ADMIN", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("no entra a la vista con nombres", async ({ page }) => {
    const member = await memberPerson();
    await seedPermission(member.id, "BOARD");
    await page.goto("/admin/junta/composicion");
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: title })).toHaveCount(0);
  });
});
