// Aspecto de los controles nativos que las páginas escriben sin pasar por `Field`.

export const controlClass =
  "rounded-xl border-2 border-borde bg-fondo px-3 py-2 text-tinta focus:border-titulo focus:outline-none";

export const inputClass = `w-full ${controlClass}`;

/** El control de los formularios de recurso (`ResourceForm`) y de su selección múltiple. */
export const resourceInputClass =
  "admin-input w-full min-w-0 rounded-xl border border-borde bg-fondo px-3 py-2.5 text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-titulo aria-[invalid=true]:border-oe-orange disabled:opacity-60";
