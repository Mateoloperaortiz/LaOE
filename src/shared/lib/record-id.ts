import { z } from "zod";

// La forma de un id, que descarta lo que no puede ser uno antes de ir a la base. Los genera la app con
// cuid2, sin guiones; las filas que sembró una migración (los macroeventos, las páginas) llevan un UUID.
const RECORD_ID = /^[a-z0-9-]{10,40}$/;
const GENERATED_ID = /^[a-z0-9]{10,40}$/;

/** El id de cualquier registro. */
export const isRecordId = (value: string) => RECORD_ID.test(value);
export const recordIdSchema = z.string().regex(RECORD_ID);

/** El de una tabla que ninguna migración sembró: archivos, documentos, anuncios, campañas, plantillas,
 *  retos, competencias. */
export const isGeneratedId = (value: string) => GENERATED_ID.test(value);
export const generatedIdSchema = z.string().regex(GENERATED_ID);
