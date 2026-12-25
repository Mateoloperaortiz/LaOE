// El texto de una subida que falló (ADR-118). Solo se muestra el motivo que la casa lanzó a
// propósito: el de un `fetch` que rechaza es del navegador y el de una action que falla, de Next,
// en inglés.

/** Un fallo con un motivo que la persona puede leer: un texto del inventario o lo que respondió la casa. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

/** El motivo si el fallo es de la casa; si no, el texto del inventario que pasa quien llama. */
export function uploadErrorMessage(error: unknown, fallback: string): string {
  return error instanceof UploadError ? error.message : fallback;
}
