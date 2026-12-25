const SLUG = /^[a-z0-9-]{2,60}$/;

/** Descarta antes de ir a la base lo que no puede ser el slug de una página, un macroevento o una edición. */
export const isSlug = (value: string) => SLUG.test(value);
