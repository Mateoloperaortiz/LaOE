import { logger } from "@/shared/log";

// Lo que comparten las pruebas que miran por dónde sale al registro el valor de una consulta
// (ADR-129).

/** El valor de una consulta: lo que no debe llegar al registro. */
export const VALUE = "miembro-481516@example.test";
export const QUERY = "select id from person where email = $1";

/** Un error de consulta como lo lanza Drizzle: con el valor en el mensaje y en `params`. */
export const queryError = () =>
  Object.assign(new Error(`Failed query: ${QUERY}\nparams: ${VALUE}`), {
    query: QUERY,
    params: [VALUE],
  });

/**
 * `logger.error` y `logger.info` sin los tipos de pino, que no admiten cualquier cosa por línea. El
 * método se busca en cada llamada: con un `LOG_LEVEL` alto pino deja uno vacío hasta que
 * `redirectLogger` sube el nivel.
 */
export const untyped = {
  error: (...args: unknown[]): void => Reflect.apply(logger.error, logger, args),
  info: (...args: unknown[]): void => Reflect.apply(logger.info, logger, args),
};

export const hostNotFound = (hostname: string) =>
  Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
    errno: -3008,
    code: "ENOTFOUND",
    syscall: "getaddrinfo",
    hostname,
  });

export const withCode = (message: string, code: unknown) =>
  Object.assign(new Error(message), { code });
