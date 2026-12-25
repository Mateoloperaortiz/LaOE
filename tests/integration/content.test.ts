import { count, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import {
  createAnnouncement,
  getPublicAnnouncement,
  listAnnouncements,
  listPublicAnnouncements,
  publishAnnouncement,
  unpublishAnnouncement,
} from "@/modules/content/domain/announcements";
import { createPage, findPublicPage, listPages, updatePage } from "@/modules/content/domain/pages";
import { announcement } from "@/modules/content/schema";
import { auditLog } from "@/modules/system/schema";
import { DomainError } from "@/shared/lib/errors";
import { truncateAll } from "./db";

describe("páginas", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("crea con auditoría, rechaza el identificador repetido y no cambia el slug al editar", async () => {
    const created = await runCommand(SYSTEM_ACTOR, (ctx) =>
      createPage(ctx, {
        slug: "la-oe",
        title: "La OE",
        body: "# Hola",
        status: "DRAFT",
        audience: "PUBLIC",
      }),
    );
    expect(created.id).toBeTruthy();
    await expect(
      runCommand(SYSTEM_ACTOR, (ctx) =>
        createPage(ctx, {
          slug: "la-oe",
          title: "Otra",
          body: "",
          status: "DRAFT",
          audience: "PUBLIC",
        }),
      ),
    ).rejects.toBeInstanceOf(DomainError);

    await runCommand(SYSTEM_ACTOR, (ctx) =>
      updatePage(ctx, created.id, {
        slug: "cambiada",
        title: "La OE",
        body: "## Historia",
        status: "PUBLISHED",
        audience: "PUBLIC",
      }),
    );
    expect(await findPublicPage("cambiada")).toBeNull();
    expect(await findPublicPage("la-oe")).toMatchObject({
      slug: "la-oe",
      status: "PUBLISHED",
      body: "## Historia",
    });
    const [audits] = await getDb().select({ n: count() }).from(auditLog);
    expect(audits?.n).toBe(2);
  });

  it("solo expone al portal las páginas de audiencia pública, publicadas o en borrador", async () => {
    await runCommand(SYSTEM_ACTOR, (ctx) =>
      createPage(ctx, {
        slug: "privacidad",
        title: "Tratamiento de datos personales",
        body: "",
        status: "DRAFT",
        audience: "PUBLIC",
      }),
    );
    await runCommand(SYSTEM_ACTOR, (ctx) =>
      createPage(ctx, {
        slug: "interna",
        title: "Solo miembros",
        body: "Secreto",
        status: "PUBLISHED",
        audience: "MEMBERS",
      }),
    );
    // En borrador el portal muestra el título y "en preparación": la lectura devuelve la fila.
    expect(await findPublicPage("privacidad")).toMatchObject({ status: "DRAFT", body: "" });
    // Lo de audiencia de miembros nunca sale al público, aunque esté publicado.
    expect(await findPublicPage("interna")).toBeNull();
    expect(await findPublicPage("no-existe")).toBeNull();

    const published = await listPages({ q: "", status: "PUBLISHED", page: 1, pageSize: 10 });
    expect(published.total).toBe(1);
    const found = await listPages({ q: "datos", page: 1, pageSize: 10 });
    expect(found.rows.map((row) => row.slug)).toEqual(["privacidad"]);
  });
});

describe("cartelera", () => {
  beforeEach(truncateAll);

  it("publica y despublica con auditoría, y al público salen los publicados con los fijados primero", async () => {
    const create = (title: string, audience: "PUBLIC" | "MEMBERS" = "PUBLIC", pinned = false) =>
      runCommand(SYSTEM_ACTOR, (ctx) =>
        createAnnouncement(ctx, { title, body: `## ${title}\n\nCuerpo.`, audience, pinned }),
      );
    const old = await create("Viejo");
    const pinned = await create("Fijado", "PUBLIC", true);
    const newcomer = await create("Nuevo");
    const internal = await create("Interno", "MEMBERS");
    const draft = await create("Borrador");

    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000);
    const oneHourAgo = new Date(Date.now() - 60 * 60_000);
    await runCommand(SYSTEM_ACTOR, (ctx) => publishAnnouncement(ctx, old.id, twoHoursAgo));
    await runCommand(SYSTEM_ACTOR, (ctx) => publishAnnouncement(ctx, pinned.id, twoHoursAgo));
    await runCommand(SYSTEM_ACTOR, (ctx) => publishAnnouncement(ctx, newcomer.id, oneHourAgo));
    await runCommand(SYSTEM_ACTOR, (ctx) => publishAnnouncement(ctx, internal.id, oneHourAgo));
    // Publicar de nuevo no cambia la fecha ni audita otra vez.
    await runCommand(SYSTEM_ACTOR, (ctx) => publishAnnouncement(ctx, newcomer.id));
    const [row] = await getDb().select().from(announcement).where(eq(announcement.id, newcomer.id));
    expect(row?.publishedAt?.getTime()).toBe(oneHourAgo.getTime());

    const publicOnes = await listPublicAnnouncements();
    expect(publicOnes.map((item) => item.title)).toEqual(["Fijado", "Nuevo", "Viejo"]);
    expect(await getPublicAnnouncement(internal.id)).toBeNull();
    expect(await getPublicAnnouncement(draft.id)).toBeNull();
    expect((await getPublicAnnouncement(pinned.id))?.pinned).toBe(true);

    // Un anuncio programado hacia el futuro todavía no sale.
    const future = await create("Futuro");
    await runCommand(SYSTEM_ACTOR, (ctx) =>
      publishAnnouncement(ctx, future.id, new Date(Date.now() + 60 * 60_000)),
    );
    expect((await listPublicAnnouncements()).map((item) => item.title)).not.toContain("Futuro");

    await runCommand(SYSTEM_ACTOR, (ctx) => unpublishAnnouncement(ctx, newcomer.id));
    expect((await listPublicAnnouncements()).map((item) => item.title)).toEqual([
      "Fijado",
      "Viejo",
    ]);

    const listing = await listAnnouncements({ q: "", publication: "DRAFT", page: 1, pageSize: 10 });
    expect(listing.rows.map((item) => item.title).sort()).toEqual(["Borrador", "Nuevo"]);

    const [audits] = await getDb()
      .select({ n: count() })
      .from(auditLog)
      .where(eq(auditLog.entityType, "announcement"));
    // 6 creados + 5 publicaciones efectivas + 1 despublicación
    expect(audits?.n).toBe(12);
  });
});
