import { type WalletPlatform, walletFailure } from "@/modules/wallet";
import { logger } from "@/shared/log";

/**
 * La respuesta es una redirección bien formada, así que Next no registra nada (ADR-120). Escribe
 * solo lo que `walletFailure` da por seguro, nunca el mensaje. Quien no tiene carnet sale en
 * `info`, porque no es un fallo; un carnet que cambió mientras se emitía, en `warn`, porque basta
 * con reintentar.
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
