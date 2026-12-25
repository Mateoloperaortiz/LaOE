import { logger } from "@/shared/log";

/**
 * Deja en el registro la excepción que una ruta pública convierte en 503 (ADR-118): la respuesta sale
 * bien formada y Next no registra nada. Solo lleva la ruta y el error: nunca el cuerpo del pedido, que
 * en la entrada al hub trae el código del equipo, ni la cookie.
 */
export function logUnavailable(route: string, error: unknown): void {
  logger.error({ err: error, route }, "API pública no disponible");
}
