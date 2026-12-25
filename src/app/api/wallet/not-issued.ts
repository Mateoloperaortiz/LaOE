import { type WalletPlatform, walletFailure } from "@/modules/wallet";
import { logger } from "@/shared/log";

/**
 * Deja en el registro por qué una ruta de billetera no entregó el carnet (ADR-120): la respuesta es
 * una redirección bien formada, así que Next no registra nada. Escribe solo lo que `walletFailure`
 * da por seguro, nunca el mensaje. Quien no tiene carnet sale en `info`, porque no es un fallo, y
 * un carnet que cambió mientras se emitía, en `warn`, porque basta con reintentar.
 */
export function logCarnetNotIssued(platform: WalletPlatform, error: unknown): void {
  const failure = walletFailure(error);
  if (failure.reason === "REFUSED") {
    logger.info(
      { platform, errorType: failure.errorType },
      "carnet no emitido: la persona no tiene carnet vigente",
    );
    return;
  }
  const level = failure.reason === "CHANGED_DURING_ISSUE" ? "warn" : "error";
  logger[level]({ platform, ...failure }, "no se pudo emitir el carnet");
}
