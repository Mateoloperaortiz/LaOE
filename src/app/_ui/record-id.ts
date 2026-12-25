const ID = /^[a-z0-9]{10,40}$/;
export const RECORD_ID = /^[a-z0-9-]{10,40}$/;

/** Descarta antes de ir a la base lo que no tiene la forma de un id. */
export const isId = (value: string) => ID.test(value);

/** Como `isId`, pero admite guiones. */
export const isRecordId = (value: string) => RECORD_ID.test(value);
