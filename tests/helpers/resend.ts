import type { CreateEmailResponse, ErrorResponse } from "resend";
import { vi } from "vitest";
import { ResendTransport } from "@/shared/adapters/mail";

export const FROM = "OE <noreply@example.test>";

/** Lo que responde Resend cuando rechaza un envío. */
export function resendFailure(
  name: ErrorResponse["name"],
  headers: Record<string, string> = {},
): CreateEmailResponse {
  return { data: null, error: { name, message: "error de prueba", statusCode: 429 }, headers };
}

/** El transporte con el SDK y la espera de doble: entrega todo, salvo que la prueba diga otra cosa. */
export function resendTransport() {
  const send = vi
    .fn<(_message: unknown, _options?: unknown) => Promise<CreateEmailResponse>>()
    .mockResolvedValue({ data: { id: "email-prueba" }, error: null, headers: null });
  const wait = vi.fn<(_: number) => Promise<void>>().mockResolvedValue(undefined);
  return { send, wait, mail: new ResendTransport("re_prueba", FROM, { send, wait }) };
}
