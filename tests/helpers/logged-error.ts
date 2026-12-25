import { DrizzleQueryError } from "drizzle-orm/errors";
import { logger } from "@/shared/log";
import { type LoggedLine, written } from "./logs";

/**
 * Las dos líneas de `error`, como lo registran el poller y el programador: suelto y como causa de una
 * consulta que falló.
 */
export async function loggedAloneAndAsCause(error: Error): Promise<[LoggedLine, LoggedLine]> {
  const [alone, asCause, ...rest] = await written(() => {
    logger.error({ err: error }, "el poller falló");
    logger.error(
      { err: new DrizzleQueryError("select 1", [], error), schedule: "permanencia" },
      "no se pudo encolar el programado",
    );
  });
  if (!alone || !asCause || rest.length > 0)
    throw new Error("se esperaban dos líneas del registro");
  return [alone, asCause];
}
