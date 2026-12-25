import { ZodError } from "zod";
import { DomainError } from "@/shared/lib/errors";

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
