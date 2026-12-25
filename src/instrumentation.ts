import type { Instrumentation } from "next";

/**
 * El error de consulta que una action, una ruta o un render dejan escapar queda en el registro de
 * la casa (ADR-120). La línea nombra la ruta por su patrón: la dirección pedida puede traer un
 * token, y los encabezados traen la cookie. Qué se hace con los demás errores es la decisión
 * abierta 42; Next los imprime por su cuenta.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME === "edge") {
    return;
  }
  const { carriesQueryError } = await import("@/shared/lib/error-sanitizer");
  const { logger } = await import("@/shared/log");
  if (!carriesQueryError(error)) {
    return;
  }
  logger.error(
    { err: error, route: context.routePath, routeType: context.routeType, method: request.method },
    "error sin capturar en una ruta",
  );
};

export async function register() {
  // Solo en el runtime de Node (no en edge ni en el navegador).
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }
  const { getEnv } = await import("@/env");
  const { logger } = await import("@/shared/log");
  const env = getEnv();
  logger.info(
    { env: env.NODE_ENV, timezone: env.APP_TIMEZONE, jobs: env.JOBS_ENABLED },
    "Casa digital de la OE: arranque",
  );
  if (env.JOBS_ENABLED) {
    const { startJobs } = await import("@/jobs/start");
    startJobs();
  }
}
