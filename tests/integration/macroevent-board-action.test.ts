import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { withQuery } from "@/app/_lib/search";
import { addDirectorAction } from "@/app/admin/eventos/[id]/ediciones/[edicionId]/mesa/actions";
import { macroeventAction } from "@/app/admin/macroeventos/[slug]/actions";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { appointment } from "@/modules/people/schema";
import { t } from "@/shared/copy";
import { seedEdition, seedEvent, seedTerm, seedVeteran } from "../factories";
import { formData, settle } from "../helpers/next";
import { truncateAll } from "./db";

// La mesa de una edición queda en el término que contiene su fecha (ADR-060, ADR-118). Acá van
// enteras, contra la base, las actions de las dos pantallas que la nombran:
// `/admin/eventos/[id]/ediciones/[edicionId]/mesa` y `/admin/macroeventos/[slug]`.

vi.mock("@/app/_lib/actor", () => ({
  requireAdminContext: async () => SYSTEM_ACTOR,
  actorContext: async () => SYSTEM_ACTOR,
}));
vi.mock("@/modules/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/identity")>()),
  requireAdminActor: async () => ({ personId: "admin", membershipStatus: "ACTIVE", isAdmin: true }),
}));

// Una edición del primer semestre de 2031: ningún término la contiene hasta que alguien lo cree.
const STARTS_AT = new Date("2031-03-10T14:00:00Z");

async function edition2031(): Promise<{ eventId: string; editionId: string }> {
  const eventId = await seedEvent("inventiva", "Inventiva", { publicationStatus: "PUBLISHED" });
  return {
    eventId,
    editionId: await seedEdition(eventId, "2031", "2031", { startsAt: STARTS_AT }),
  };
}

function boardForm(ids: { eventId: string; editionId: string }, personId: string): FormData {
  return formData({ ...ids, personId, roleCode: "GENERAL" });
}

describe("mesa directiva desde la edición", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("no nombra la mesa de una edición cuyo semestre todavía no existe ni la deja en el vigente", async () => {
    await seedTerm();
    const ids = await edition2031();
    const personId = await seedVeteran("general.mesa@example.com");

    const destination = await settle(addDirectorAction(boardForm(ids, personId)));

    expect(destination).toBe(
      `redirect:${withQuery(`/admin/eventos/${ids.eventId}/ediciones/${ids.editionId}/mesa`, { error: t("T-3244") })}`,
    );
    expect(await getDb().select().from(appointment)).toEqual([]);
  });

  it("con el semestre de la edición creado, el cargo queda en ese semestre y no en el vigente", async () => {
    await seedTerm();
    const editionTerm = await seedTerm("2031-1");
    const ids = await edition2031();
    const personId = await seedVeteran("general.mesa@example.com");

    const destination = await settle(addDirectorAction(boardForm(ids, personId)));

    expect(destination).toBe(
      `redirect:/admin/eventos/${ids.eventId}/ediciones/${ids.editionId}/mesa?guardado=1`,
    );
    expect(await getDb().select().from(appointment)).toEqual([
      expect.objectContaining({ personId, editionId: ids.editionId, termId: editionTerm }),
    ]);
  });
});

describe("mesa directiva desde el macroevento", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("responde que el semestre de la edición no existe, no el texto del cierre, y no nombra a nadie", async () => {
    const current = await seedTerm();
    const ids = await edition2031();
    const personId = await seedVeteran("general.mesa@example.com");
    const form = boardForm(ids, personId);
    form.set("slug", "inventiva");
    form.set("termId", current);
    form.set("area", "mesa");
    form.set("operation", "add-director");

    const destination = await settle(macroeventAction(form));

    expect(destination).toBe(
      `redirect:${withQuery(`/admin/macroeventos/inventiva?termId=${current}&area=mesa&editionId=${ids.editionId}`, { error: t("T-3244") })}`,
    );
    expect(await getDb().select().from(appointment)).toEqual([]);
  });
});
