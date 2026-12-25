import { vi } from "vitest";
import { captureLogs, type LoggedLine } from "./logs";

// El arnés de las dos rutas que emiten el carnet de Wallet. `@/env` se enchufa a este archivo; los mocks
// de los módulos nombran en cada prueba lo que reemplazan, que es lo que lee
// `module-public-interface.test.ts`.
export { ForbiddenError } from "@/modules/identity/domain/errors";

export const getEnv = () => ({ APP_URL: "https://oe-sintetica.example" });
export const getActor = vi.fn();
export const walletAvailability = vi.fn();
/** Lo que emite el carnet de la plataforma: el pase de Apple o el enlace de Google. */
export const issuePass = vi.fn();

/** Las dos plataformas prendidas y un miembro con sesión. */
export function resetWallet(): void {
  vi.resetAllMocks();
  walletAvailability.mockReturnValue({ apple: true, google: true });
  getActor.mockResolvedValue({ personId: "persona-sintetica", access: "MEMBER" });
}

/** La emisión falla con `error`: la respuesta de la ruta y lo que dejó en el registro. */
export async function failing(
  route: () => Promise<Response>,
  error: unknown,
): Promise<{ response: Response; lines: LoggedLine[] }> {
  issuePass.mockRejectedValue(error);
  const { result: response, lines } = await captureLogs(route);
  return { response, lines };
}
