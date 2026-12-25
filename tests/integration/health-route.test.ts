import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { NOBODY, NOWHERE, UNREACHABLE, withHouseAt } from "../helpers/broken-db";
import { captureLogs, type LoggedLine, recordsOf } from "../helpers/logs";

// Lo que `/api/health` le responde a cualquiera con la base sin abrir, y lo que deja en el registro
// (DT-159 inciso c, ADR-121). Los fallos son los de verdad: el pool de la casa contra un puerto
// cerrado y contra el PostgreSQL de las pruebas con una base y un usuario que no existen.

const FIELDS = ["status", "version", "commit", "postgres", "latencyMs", "error", "at"];

interface Answer {
  status: number;
  cacheControl: string | null;
  text: string;
  body: Record<string, unknown>;
  lines: LoggedLine[];
}

async function health(): Promise<Answer> {
  const { result, lines } = await captureLogs(async () => {
    const response = await GET();
    const text = await response.text();
    return {
      status: response.status,
      cacheControl: response.headers.get("cache-control"),
      text,
      body: JSON.parse(text) as Record<string, unknown>,
    };
  });
  return { ...result, lines };
}

describe("GET /api/health", () => {
  it("con la base arriba responde 200, la versión de PostgreSQL y ningún error, sin caché", async () => {
    const answer = await health();
    expect(answer.status).toBe(200);
    expect(answer.cacheControl).toBe("no-store");
    expect(Object.keys(answer.body)).toEqual(FIELDS);
    expect(answer.body.status).toBe("ok");
    expect(String(answer.body.postgres)).toMatch(/^PostgreSQL 18/);
    expect(answer.body.latencyMs).toEqual(expect.any(Number));
    expect(answer.body.error).toBeNull();
    expect(answer.lines).toEqual([]);
  });

  it.each(
    UNREACHABLE,
  )("si %s responde 503 con un valor fijo, y el fallo va al registro sin usuario, base, host ni puerto", async (_name, connectionString, code) => {
    const target = new URL(connectionString());
    const answer = await withHouseAt(target.toString(), health);

    // El estado, los campos y la caché son los de siempre: los leen Railway y el smoke.
    expect(answer.status).toBe(503);
    expect(answer.cacheControl).toBe("no-store");
    expect(Object.keys(answer.body)).toEqual(FIELDS);
    expect(answer.body.status).toBe("error");
    expect(answer.body.postgres).toBeNull();
    expect(answer.body.latencyMs).toBeNull();

    // El cuerpo dice que la base no respondió y nada más: no depende de lo que el error escriba.
    expect(answer.body.error).toBe("database_unavailable");
    for (const written of [NOBODY, NOWHERE, target.hostname, target.host]) {
      expect(answer.text).not.toContain(written);
    }

    // El detalle queda en el registro, con su código y sin los datos de la conexión.
    const failures = recordsOf(answer.lines, "la salud no pudo consultar la base");
    expect(failures).toHaveLength(1);
    expect(String((failures[0]?.err as Record<string, unknown>).code)).toMatch(code);
    for (const { line } of answer.lines) {
      for (const written of [NOBODY, NOWHERE, target.hostname]) {
        expect(line).not.toContain(written);
      }
    }
  });
});
