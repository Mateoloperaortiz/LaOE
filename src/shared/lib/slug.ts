/** La forma del identificador que va en la URL de una página, un evento, una edición o un formulario. */
export const SLUG = /^[a-z0-9-]{2,60}$/;

/** Descarta antes de ir a la base lo que no puede ser un slug. */
export const isSlug = (value: string) => SLUG.test(value);
