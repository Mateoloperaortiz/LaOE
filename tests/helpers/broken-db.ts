import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "@/env";

// Una base que no abre, con los errores de verdad: un puerto cerrado y el PostgreSQL de las pruebas con
// una base y un usuario que no existen.

export const NOBODY = "usuario_sintetico_sin_acceso";
export const NOWHERE = "base_sintetica_ausente";
/** El valor que viaja en la consulta que falla: tampoco puede salir en el registro. */
export const PRIVATE_VALUE = "valor.privado@eafit.edu.co";

function testDatabaseWith(change: (url: URL) => void): string {
  const url = new URL(getEnv().DATABASE_URL);
  change(url);
  return url.toString();
}

export const CLOSED_PORT = `postgres://${NOBODY}:clave-sintetica@127.0.0.1:1/${NOWHERE}`;

/** Cada fallo: su nombre, a dónde se conecta, el código del error y lo que el mensaje deja ver. */
export const UNREACHABLE: [string, () => string, RegExp, string][] = [
  ["el puerto no responde", () => CLOSED_PORT, /^ECONNREFUSED$/, "connect ECONNREFUSED"],
  [
    "la base no existe",
    () =>
      testDatabaseWith((url) => {
        url.pathname = `/${NOWHERE}`;
      }),
    /^3D000$/,
    "does not exist",
  ],
  [
    "el usuario no entra",
    () =>
      testDatabaseWith((url) => {
        url.username = NOBODY;
        url.password = "clave-sintetica";
      }),
    /^28/,
    '"[oculto]"',
  ],
];

/** Dónde guarda `getDb()` la base de la casa: la prueba que la cambia devuelve la que había. */
export const house = globalThis as typeof globalThis & { __casaDigitalDb?: unknown };

/** Corre `run` con el pool de la casa apuntando a `connectionString`, y le devuelve el suyo al terminar. */
export async function withHouseAt<T>(connectionString: string, run: () => Promise<T>): Promise<T> {
  const original = house.__casaDigitalDb;
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5_000 });
  house.__casaDigitalDb = drizzle({ client: pool, casing: "snake_case" });
  try {
    return await run();
  } finally {
    house.__casaDigitalDb = original;
    await pool.end();
  }
}

/** El error con que falla la conexión: suelto en una transacción, envuelto por Drizzle en una consulta. */
export async function connectionFailure(
  db: Pick<NodePgDatabase, "execute" | "transaction">,
  how: "consulta" | "transacción",
): Promise<Error> {
  try {
    if (how === "consulta") {
      await db.execute(sql`select ${PRIVATE_VALUE}::text`);
    } else {
      await db.transaction(async (tx) => {
        await tx.execute(sql`select 1`);
      });
    }
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
  }
  throw new Error("la conexión abrió y no debía");
}

/** Lo mismo por un pool propio contra `connectionString`, que no es el de la casa. */
export async function failureAt(
  connectionString: string,
  how: "consulta" | "transacción",
): Promise<Error> {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5_000 });
  try {
    return await connectionFailure(drizzle({ client: pool }), how);
  } finally {
    await pool.end();
  }
}
