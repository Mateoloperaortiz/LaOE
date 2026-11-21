import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeReviewMaterials } from "../review/board-materials";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe("acta de revisión de la Junta", () => {
  it("enlaza /admin/avales para la VP Financiera y no rutas de presupuestos reservadas a ADMIN", async () => {
    const dir = await mkdtemp(join(tmpdir(), "oe-board-materials-"));
    tempDirs.push(dir);

    await writeReviewMaterials(
      dir,
      "http://127.0.0.1:3651",
      {
        termCode: "2027-1",
        day: "2027-02-01",
        startDay: "2027-02-02",
        endDay: "2027-02-03",
        pickup: "2027-02-01T15:01:00.000Z",
        returnDay: "2027-02-08",
        slug: "comite-ensayo",
        committeeId: "com-1",
        budgetId: "bud-1",
        extraId: "bud-2",
        eventId: "ev-1",
        approvedEventId: "ev-2",
        loanId: "loan-1",
        cardUid: "CARD-01",
        barcode: "OE-EXT-01",
        accounts: [
          {
            key: "finance",
            label: "VP Financiera",
            id: "p-finance",
            email: "vp.finanzas@oe.test",
            password: "clave",
          },
        ],
      },
      "deadbeef",
    );

    const minutes = await readFile(join(dir, "acta.md"), "utf8");
    expect(minutes).toContain("(http://127.0.0.1:3651/admin/avales)");
    expect(minutes).not.toContain("/admin/presupuestos/");
    expect(minutes).toContain("(http://127.0.0.1:3651/admin/comites/comite-ensayo?area=finanzas)");
    expect(minutes).toContain("la reserva se podrá hacer 15 días antes");
    expect(minutes).toContain("VP Administrativa");
  });
});
