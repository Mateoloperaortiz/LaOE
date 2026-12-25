/** A dónde manda la respuesta. Sin `location` da un destino que ninguna comparación acepta. */
export function redirectTarget(response: Response): URL {
  return new URL(response.headers.get("location") ?? "http://sin-redireccion.invalid");
}
