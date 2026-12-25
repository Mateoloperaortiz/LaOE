import { count, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import {
  grantPermission,
  listPermissions,
  revokePermission,
} from "@/modules/identity/domain/permissions";
import { permission } from "@/modules/identity/schema";
import {
  createCommittee,
  getPublishedCommittee,
  listCommittees,
  listPublishedCommittees,
  searchCommittees,
  updateCommittee,
} from "@/modules/people/domain/committees";
import { searchPeople } from "@/modules/people/domain/people-reads";
import { auditLog } from "@/modules/system/schema";
import { createTerm, findTermContaining, updateTerm } from "@/modules/terms/domain/terms";
import { term } from "@/modules/terms/schema";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { seedMember } from "../factories";
import { termInput } from "../helpers/terms";
import { db, truncateAll } from "./db";

/** Crea un comité activo sin publicar. */
const createDraftCommittee = (slug: string, name: string) =>
  runCommand(SYSTEM_ACTOR, (ctx) =>
    createCommittee(ctx, { slug, name, status: "ACTIVE", publicationStatus: "DRAFT" }),
  );

describe("comités", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("crea, audita, rechaza la sigla repetida y actualiza sin cambiar la sigla", async () => {
    const created = await createDraftCommittee("pixel", "Pixel");
    expect(created.id).toBeTruthy();
    await expect(createDraftCommittee("pixel", "Otro")).rejects.toBeInstanceOf(DomainError);
    await runCommand(SYSTEM_ACTOR, (ctx) =>
      updateCommittee(ctx, created.id, {
        slug: "cambiada",
        name: "Pixel Lab",
        status: "ACTIVE",
        publicationStatus: "PUBLISHED",
      }),
    );
    const { rows, total } = await listCommittees({ q: "lab", page: 1, pageSize: 10 });
    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({
      slug: "pixel",
      name: "Pixel Lab",
      publicationStatus: "PUBLISHED",
    });
    const [audits] = await db().select({ n: count() }).from(auditLog);
    expect(audits?.n).toBe(2);
    expect(await searchCommittees("pixl")).toHaveLength(1);

    // Ficha pública: solo activos y publicados, sin nada del roster.
    await createDraftCommittee("borrador", "En borrador");
    expect((await listPublishedCommittees()).map((item) => item.slug)).toEqual(["pixel"]);
    expect(await getPublishedCommittee("pixel")).toMatchObject({
      name: "Pixel Lab",
      slug: "pixel",
    });
    expect(await getPublishedCommittee("borrador")).toBeNull();
  });
});

describe("términos", () => {
  beforeEach(truncateAll);

  it("deriva el semestre, rechaza el código repetido y encuentra el término de una fecha", async () => {
    const input = termInput("2026-1", "2026-01-20", "2026-06-06");
    const created = await runCommand(SYSTEM_ACTOR, (ctx) => createTerm(ctx, input));
    const [row] = await db().select().from(term).where(eq(term.id, created.id));
    expect(row?.semester).toBe(1);
    await expect(runCommand(SYSTEM_ACTOR, (ctx) => createTerm(ctx, input))).rejects.toBeInstanceOf(
      DomainError,
    );
    await runCommand(SYSTEM_ACTOR, (ctx) =>
      updateTerm(ctx, created.id, {
        ...input,
        startsOn: "2026-01-19",
        requiredOrdinaryAssemblies: 2,
      }),
    );
    expect((await findTermContaining("2026-03-01"))?.code).toBe("2026-1");
    expect(await findTermContaining("2026-07-01")).toBeNull();
  });
});

describe("permisos", () => {
  beforeEach(truncateAll);

  it("otorga por correo del roster, rechaza duplicados y correos ajenos, y protege al último ADMIN", async () => {
    const adminId = await seedMember("admin@eafit.edu.co", { firstName: "Ada", lastName: "Admin" });
    const otherId = await seedMember("otra@eafit.edu.co", {
      firstName: "Otra",
      lastName: "Persona",
    });
    const actor = { personId: adminId, ip: null };
    const first = await runCommand(actor, (ctx) =>
      grantPermission(ctx, { email: "Admin@eafit.edu.co", code: "ADMIN" }),
    );
    await expect(
      runCommand(actor, (ctx) =>
        grantPermission(ctx, { email: "admin@eafit.edu.co", code: "ADMIN" }),
      ),
    ).rejects.toMatchObject({ message: expect.stringContaining(t("T-268")) });
    await expect(
      runCommand(actor, (ctx) =>
        grantPermission(ctx, { email: "nadie@eafit.edu.co", code: "BOARD" }),
      ),
    ).rejects.toMatchObject({ message: expect.stringContaining(t("T-267")) });

    await expect(runCommand(actor, (ctx) => revokePermission(ctx, first.id))).rejects.toMatchObject(
      {
        message: expect.stringContaining(t("T-266")),
      },
    );
    const second = await runCommand(actor, (ctx) =>
      grantPermission(ctx, { email: "otra@eafit.edu.co", code: "ADMIN" }),
    );
    await runCommand(actor, (ctx) => revokePermission(ctx, first.id));
    const [remaining] = await db().select({ n: count() }).from(permission);
    expect(remaining?.n).toBe(1);

    const listed = await listPermissions({ q: "otra", page: 1, pageSize: 10 });
    expect(listed.total).toBe(1);
    expect(listed.rows[0]).toMatchObject({
      id: second.id,
      personId: otherId,
      personEmail: "otra@eafit.edu.co",
      grantedByName: "Ada Admin",
    });
    expect((await listPermissions({ q: "zzz", page: 1, pageSize: 10 })).total).toBe(0);
    expect((await searchPeople("ada")).map((item) => item.email)).toContain("admin@eafit.edu.co");
  });
});
