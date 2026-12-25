// La forma del identificador público de una ocasión (ADR-035), sin nada de servidor: también la usa
// el lector de «Asistencia» en el navegador. Acepta cualquier [0-9a-z] de diez para que los
// heredados de GHPOINTS sigan resolviendo.

const PUBLIC_ID = /^[0-9a-z]{10}$/;

export function isPublicId(value: string): boolean {
  return PUBLIC_ID.test(value);
}

/**
 * El camino de registro que trae el QR de una ocasión (`…/a/<id público>`), o `null` si no es de
 * una. Descarta el dominio del QR: el registro se abre en la casa donde se leyó.
 */
export function checkInPathFrom(value: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim(), origin);
  } catch {
    return null;
  }
  const id = /^\/a\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  return id && isPublicId(id) ? `/a/${id}` : null;
}
