import pino from "pino";
import { expect } from "vitest";
import { logger } from "@/shared/log";

/** Una línea del registro tal como sale del proceso: el texto y su JSON. */
export interface LoggedLine {
  line: string;
  record: Record<string, unknown>;
}

interface LogDestination {
  write(line: string): void;
}

/**
 * Le manda a `write` lo que escribe el logger de la aplicación, en todos los niveles para no depender
 * del `LOG_LEVEL` del `.env`, hasta que se llame a la función que devuelve.
 */
export function redirectLogger(write: LogDestination["write"]): () => void {
  const target = logger as unknown as Record<symbol, LogDestination | undefined>;
  const original = target[pino.symbols.streamSym];
  if (!original) {
    throw new Error("redirectLogger: el logger no tiene un destino que reemplazar");
  }
  const level = logger.level;
  target[pino.symbols.streamSym] = { write };
  logger.level = "debug";
  return () => {
    logger.level = level;
    target[pino.symbols.streamSym] = original;
  };
}

/**
 * Corre `run` y devuelve lo que el logger escribió mientras tanto: las líneas ya serializadas y
 * redactadas, que es lo que llega a los registros del despliegue. `run` recibe las líneas que van
 * saliendo, por si tiene que esperar a que salga alguna.
 */
export async function captureLogs<T>(
  run: (written: LoggedLine[]) => Promise<T>,
): Promise<{ result: T; lines: LoggedLine[] }> {
  const lines: LoggedLine[] = [];
  const restore = redirectLogger((line) => {
    lines.push({ line, record: JSON.parse(line) as Record<string, unknown> });
  });
  try {
    const result = await run(lines);
    return { result, lines };
  } finally {
    restore();
  }
}

/**
 * El texto de las líneas que deja `run`, para las que pueden no ser JSON: `captureLogs` lanza al
 * leerlas, y el registro escribe su aviso en lugar de la línea.
 */
export function rawLines(run: () => void): string[] {
  const lines: string[] = [];
  const restore = redirectLogger((line) => {
    lines.push(line);
  });
  try {
    run();
  } finally {
    restore();
  }
  return lines;
}

/** Lo que una línea trae bajo `err`, o un objeto vacío si no trae nada. */
export function errOf(entry: LoggedLine | undefined): Record<string, unknown> {
  return (entry?.record.err ?? {}) as Record<string, unknown>;
}

/** Las líneas con ese mensaje, en el orden en que salieron. */
export function recordsOf(lines: LoggedLine[], msg: string): Record<string, unknown>[] {
  return lines.filter((entry) => entry.record.msg === msg).map((entry) => entry.record);
}

/**
 * Ninguna línea trae el correo ni lo que va antes de la arroba, se haya escrito como se haya
 * escrito, y ninguna tiene un campo `email`.
 */
export function expectNoEmail(lines: LoggedLine[], email: string): void {
  const written = email.trim().toLowerCase();
  const [localPart] = written.split("@");
  for (const { line, record } of lines) {
    expect(line.toLowerCase()).not.toContain(written);
    expect(line.toLowerCase()).not.toContain(localPart);
    expect(record).not.toHaveProperty("email");
  }
}

/** Las líneas que deja `run`, que no espera nada. */
export async function written(run: () => void): Promise<LoggedLine[]> {
  const { lines } = await captureLogs(async () => run());
  return lines;
}
