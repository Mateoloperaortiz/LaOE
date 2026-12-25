import "server-only";
import { redirect } from "next/navigation";
import { rejectionMessage } from "@/app/_lib/action";

/** Vuelve a `back` con un mensaje de error. */
export function redirectWithError(back: string, message: string): never {
  const separator = back.includes("?") ? "&" : "?";
  redirect(`${back}${separator}error=${encodeURIComponent(message)}`);
}

/** Vuelve a `back` con el mensaje del rechazo del dominio. */
export function redirectRejected(back: string, error: unknown): never {
  redirectWithError(back, rejectionMessage(error));
}
