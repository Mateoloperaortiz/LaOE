import "server-only";
import { redirect } from "next/navigation";
import { rejectionMessage } from "@/app/_lib/action";

/** Vuelve a `back`, que ya trae parámetros, con el mensaje del rechazo del dominio. */
export function redirectRejected(back: string, error: unknown): never {
  redirect(`${back}&error=${encodeURIComponent(rejectionMessage(error))}`);
}
