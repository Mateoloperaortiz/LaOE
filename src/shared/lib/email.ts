import { z } from "zod";

/** El correo identifica a la persona: quien lo recibe lo normaliza siempre igual. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email())
  .pipe(z.string().max(254));
