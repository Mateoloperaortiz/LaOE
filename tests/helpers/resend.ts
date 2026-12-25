import type { CreateEmailResponse, ErrorResponse } from "resend";

/** Lo que responde Resend cuando rechaza un envío. */
export function resendFailure(
  name: ErrorResponse["name"],
  headers: Record<string, string> = {},
): CreateEmailResponse {
  return { data: null, error: { name, message: "error de prueba", statusCode: 429 }, headers };
}
