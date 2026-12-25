const SLUG = /^[a-z0-9-]{2,60}$/;

/** Descarta antes de ir a la base lo que no tiene forma de slug. */
export const isSlug = (value: string) => SLUG.test(value);
