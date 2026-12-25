const SLUG = /^[a-z0-9-]{2,60}$/;
const COMMITTEE_SLUG = /^[a-z0-9-]{2,40}$/;
const ID = /^[a-z0-9]{10,40}$/;

// Descartan antes de ir a la base lo que no tiene la forma debida.
export const isSlug = (value: string) => SLUG.test(value);
export const isCommitteeSlug = (value: string) => COMMITTEE_SLUG.test(value);
export const isId = (value: string) => ID.test(value);
