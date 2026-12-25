import { scheduledJobs } from "croner";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it, vi } from "vitest";
import { startPoller } from "@/jobs/poller";
import { startScheduler } from "@/jobs/scheduler";
import { withoutQueryValues } from "@/shared/lib/error-sanitizer";
import { logger } from "@/shared/log";
import {
  CLOSED_PORT,
  failureAt,
  NOBODY,
  NOWHERE,
  PRIVATE_VALUE,
  UNREACHABLE,
  withHouseAt,
} from "../helpers/broken-db";
import { captureLogs, errOf, type LoggedLine, recordsOf } from "../helpers/logs";

// Un fallo al conectar con la base, como lo registran el poller y el programador (ADR-120), con
// errores de verdad: por una consulta llegan envueltos por Drizzle y por una transacción, crudos.
// Los rechazos de PostgreSQL a una conexión ya autenticada van en
// `log-connection-refusals.test.ts`.

const SQL = "select $1::text";

describe("un fallo al conectar con la base en el registro", () => {
  describe.each(["consulta", "transacción"] as const)("por una %s", (how) => {
    it.each(
      UNREACHABLE,
    )("si %s, la línea no trae usuario, base, host ni puerto, y el código sigue legible", async (_name, connectionString, code, rest) => {
      const error = await failureAt(connectionString(), how);
      const { lines } = await captureLogs(async () => {
        // Las dos líneas, como las escriben `src/jobs/poller.ts` y `src/jobs/scheduler.ts`.
        logger.error({ err: error }, "el poller falló");
        logger.error({ err: error, schedule: "permanencia" }, "no se pudo encolar el programado");
      });
      expect(lines).toHaveLength(2);
      for (const entry of lines) {
        for (const written of [NOBODY, NOWHERE, "127.0.0.1", PRIVATE_VALUE]) {
          expect(entry.line).not.toContain(written);
        }
        const err = errOf(entry);
        expect(String(err.code)).toMatch(code);
        expect(String(err.message)).toContain(rest);
        expect(String(err.stack)).toContain(rest);
        for (const field of ["address", "port", "hostname"]) {
          expect(err).not.toHaveProperty(field);
        }
        if (how === "consulta") {
          // El SQL de la consulta que falló se queda, con sus marcadores.
          expect(err.query).toBe(SQL);
          expect(String(err.message)).toContain(SQL);
        }
      }
      expect(error instanceof DrizzleQueryError).toBe(how === "consulta");
      // Lo que el poller guarda en `outbox.last_error` pasa por el mismo recorte (ADR-119).
      const stored = withoutQueryValues(error, error.message);
      for (const written of [NOBODY, NOWHERE, "127.0.0.1", PRIVATE_VALUE]) {
        expect(stored).not.toContain(written);
      }
    });
  });
});

// Arriba las dos líneas están copiadas del código. Acá corren el poller y el programador de verdad
// contra una base que no abre: si una deja de registrar el error por `err`, se nota.
describe("las líneas del poller y del programador con la base sin abrir", () => {
  function expectNoTarget(failures: LoggedLine[]): void {
    for (const entry of failures) {
      for (const written of [NOBODY, NOWHERE, "127.0.0.1"]) {
        expect(entry.line).not.toContain(written);
      }
      const err = errOf(entry);
      expect(err.code).toBe("ECONNREFUSED");
      expect(String(err.message)).toContain("connect ECONNREFUSED [oculto]");
      for (const field of ["address", "port", "hostname"]) {
        expect(err).not.toHaveProperty(field);
      }
    }
  }

  it("el poller arranca y hace su ronda: sus dos líneas de error salen sin usuario, base, host ni puerto", async () => {
    const { lines } = await captureLogs((written) =>
      withHouseAt(CLOSED_PORT, async () => {
        const poller = startPoller({ intervalMs: 3_600_000, batchSize: 1, handlerTimeoutMs: 0 });
        try {
          await vi.waitFor(() => expect(recordsOf(written, "el poller falló")).toHaveLength(1), {
            timeout: 10_000,
          });
        } finally {
          await poller.stop();
        }
      }),
    );
    const failures = lines.filter((entry) => entry.record.level === 50);
    expect(failures.map((entry) => entry.record.msg)).toEqual([
      "no se pudieron atender los eventos que quedaron tomados",
      "el poller falló",
    ]);
    expectNoTarget(failures);
  });

  it("el programador dispara una entrada: su línea de error sale igual", async () => {
    const entry = { name: "programado-sintetico-c8", cron: "0 0 1 1 *", events: ["test.c8"] };
    const { lines } = await captureLogs(() =>
      withHouseAt(CLOSED_PORT, async () => {
        const scheduler = startScheduler([entry], "America/Bogota");
        try {
          await scheduledJobs.find((job) => job.name === entry.name)?.trigger();
        } finally {
          scheduler.stop();
        }
      }),
    );
    const failures = lines.filter((line) => line.record.level === 50);
    expect(failures.map((line) => line.record)).toMatchObject([
      { msg: "no se pudo encolar el programado", schedule: entry.name },
    ]);
    expectNoTarget(failures);
  });
});
