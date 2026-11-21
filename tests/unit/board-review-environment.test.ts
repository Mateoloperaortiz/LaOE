import { describe, expect, it } from "vitest";
import {
  assertReviewSessionCurrent,
  readAppliedMigrationsFromClient,
  reviewTarget,
} from "../../scripts/lib/board-review-environment";

describe("sesión local de la Junta", () => {
  const local: NodeJS.ProcessEnv = {
    NODE_ENV: "development",
    DATABASE_URL: "postgresql://localhost/casa_r6_rediseno",
    S3_ENDPOINT: "http://127.0.0.1:3900",
    SESSION_SECRET: "clave-de-desarrollo-sintetica-para-pruebas",
    MAILER: "resend",
  };
  const database = "casa_junta_0123456789abcdef";
  it("reabre la misma sesión y reserva una clave distinta para cada base ficticia", () => {
    const first = reviewTarget(database, 3650, local);
    expect(new URL(first.env.DATABASE_URL).pathname).toBe(`/${database}`);
    expect(new URL(first.adminUrl).pathname).toBe("/postgres");
    expect(first.env.SESSION_SECRET).toBe(reviewTarget(database, 3650, local).env.SESSION_SECRET);
    expect(first.env.SESSION_SECRET).not.toBe(
      reviewTarget("casa_junta_0123456789abcdee", 3651, local).env.SESSION_SECRET,
    );
    expect(first.env).toMatchObject({
      APP_URL: "http://127.0.0.1:3650",
      MAILER: "console",
      INSTITUTIONAL_EMAIL_DOMAINS: "junta.example",
    });
    expect(local.DATABASE_URL).toBe("postgresql://localhost/casa_r6_rediseno");
  });
  it("protege ambas bases de desarrollo y exige servicios locales para la sesión", () => {
    for (const name of ["casa_r6", "casa_r6_rediseno"]) {
      expect(() => reviewTarget(name, 3650, local)).toThrow(
        "Se necesita una sesión de revisión válida y un puerto entre 1024 y 65535.",
      );
    }
    for (const overrides of [
      { DATABASE_URL: "postgresql://fuera.example/casa" },
      { DATABASE_URL: "postgresql://localhost/casa?host=fuera.example" },
      { S3_ENDPOINT: "https://archivos.example" },
    ])
      expect(() => reviewTarget(database, 3650, { ...local, ...overrides })).toThrow(
        "El ensayo necesita PostgreSQL y almacenamiento locales.",
      );
  });

  it("permite abrir la sesión solo si coincide la revisión y no hay migraciones pendientes", () => {
    expect(() =>
      assertReviewSessionCurrent({
        sessionRevision: "a432336a1234",
        currentRevision: "a432336a1234",
        pendingMigrations: [],
      }),
    ).not.toThrow();

    expect(() =>
      assertReviewSessionCurrent({
        sessionRevision: "95cf0803aaaa",
        currentRevision: "a432336abbbb",
        pendingMigrations: [],
      }),
    ).toThrow(/95cf0803aaaa.*a432336abbbb.*no migra.*preparar/);

    expect(() =>
      assertReviewSessionCurrent({
        sessionRevision: "a432336a1234",
        currentRevision: "a432336a1234",
        pendingMigrations: ["0090_space_release", "0091_purchase_cancel"],
      }),
    ).toThrow(/0090_space_release, 0091_purchase_cancel.*no migra.*preparar/);

    expect(() =>
      assertReviewSessionCurrent({
        sessionRevision: "95cf0803aaaa",
        currentRevision: "a432336abbbb",
        pendingMigrations: ["0090_space_release"],
      }),
    ).toThrow(/95cf0803aaaa.*a432336abbbb.*0090_space_release.*preparar/);
  });

  it("lee las migraciones aplicadas sin escribir en la base", async () => {
    const queries: string[] = [];
    const applied = await readAppliedMigrationsFromClient({
      async query(text: string) {
        queries.push(text);
        if (text.includes("pg_tables")) return { rows: [{ ok: 1 }] };
        return { rows: [{ hash: "abc", created_at: "1700000000000" }] };
      },
    });
    expect(applied).toEqual([{ hash: "abc", createdAt: 1700000000000 }]);
    expect(queries.every((statement) => statement.trim().toLowerCase().startsWith("select"))).toBe(
      true,
    );

    const empty = await readAppliedMigrationsFromClient({
      async query() {
        return { rows: [] };
      },
    });
    expect(empty).toEqual([]);
  });
});
