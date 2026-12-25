/**
 * Por qué un adaptador de billetera no pudo firmar o hablar con el proveedor. Los motivos de la
 * emisión los declara el módulo `wallet`, que amplía esta unión (`WalletFailureReason`, ADR-123).
 */
export type WalletAdapterFailureReason =
  /** Faltan las credenciales o los identificadores del emisor. */
  | "NOT_CONFIGURED"
  /** La llave o el certificado no firmaron: la credencial está mal cargada. */
  | "SIGNING_FAILED"
  /** El proveedor no respondió: venció el plazo o falló la red. */
  | "PROVIDER_UNREACHABLE"
  /** El proveedor no dio la autorización: respondió un error, que va en `status`, o algo que no es un token. */
  | "PROVIDER_AUTH"
  /** El proveedor respondió a la operación un estado que no es de éxito; va en `status`. */
  | "PROVIDER_HTTP"
  /** El proveedor respondió con éxito algo que no se pudo leer. */
  | "PROVIDER_RESPONSE";

/**
 * El error de un adaptador de billetera y del dominio que lo usa. El mensaje es para quien depura,
 * sin nada de lo que respondió el proveedor; una ruta registra `reason` y `status` (ADR-120).
 * El módulo `wallet` lanza los suyos por `issueError`, que le nombra a la clase su unión: `shared`
 * no la conoce y no la puede acotar.
 */
export class WalletError<Reason extends string = WalletAdapterFailureReason> extends Error {
  readonly reason: Reason;
  readonly status: number | undefined;

  constructor(reason: NoInfer<Reason>, message: string, status?: number) {
    super(message);
    this.name = "WalletError";
    this.reason = reason;
    this.status = status;
  }
}
