const ID = /^[a-z0-9]{10,40}$/;

/** Descarta antes de ir a la base lo que no tiene la forma de un id. */
export const isId = (value: string) => ID.test(value);
