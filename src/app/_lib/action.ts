import { redirect } from "next/navigation";
import { ZodError, type ZodSafeParseResult } from "zod";
import { withQuery } from "@/app/_lib/search";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

// Cómo responde una server action de formulario (ADR-082): lo que no se pudo vuelve a la pantalla de
// donde salió, `back`, con el mensaje en `error`.

/**
 * El mensaje para la persona cuando el dominio rechaza lo que pidió. Con `invalidInput`, una entrada
 * que no pasa su esquema también es un rechazo. Cualquier otro error se relanza, incluida la
 * redirección de Next, que viaja como excepción.
 */
export function rejectionMessage(error: unknown, invalidInput?: string): string {
  if (error instanceof DomainError) return error.message;
  if (invalidInput !== undefined && error instanceof ZodError) return invalidInput;
  throw error;
}

export function reject(back: string, message = t("T-260")): never {
  redirect(withQuery(back, { error: message }));
}

/** Corre el comando y entrega lo que devuelva; un rechazo (`rejectionMessage`) vuelve a `back`. */
export async function attempt<Result>(
  back: string,
  command: () => Promise<Result>,
  invalidInput?: string,
): Promise<Result> {
  try {
    return await command();
  } catch (error) {
    reject(back, rejectionMessage(error, invalidInput));
  }
}

/** Lo que leyó el esquema; si no pasa, vuelve a `back` con `message` o con el que saque del error. */
export function validInput<Input>(
  back: string,
  parsed: ZodSafeParseResult<Input>,
  message?: string | ((error: ZodError) => string),
): Input {
  if (!parsed.success) {
    reject(back, typeof message === "function" ? message(parsed.error) : message);
  }
  return parsed.data;
}

/** El primer problema de la entrada, para los esquemas que escriben su propio mensaje. */
export function firstIssue(error: ZodError): string {
  return error.issues[0]?.message ?? "";
}
