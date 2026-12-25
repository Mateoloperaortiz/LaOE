import { notFound } from "next/navigation";
import { DomainError } from "@/shared/lib/errors";

/** Para el `catch` de una lectura: lo que el dominio niega no se distingue de lo que no existe. */
export function notFoundOnRefusal(error: unknown): never {
  if (error instanceof DomainError) notFound();
  throw error;
}
