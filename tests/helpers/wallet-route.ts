import { expect, vi } from "vitest";
import { safeNextPath } from "@/modules/identity/domain/pure";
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

type Route = () => Promise<Response>;

/** Las dos plataformas prendidas y un miembro con sesión. */
export function resetWallet(): void {
  vi.resetAllMocks();
  walletAvailability.mockReturnValue({ apple: true, google: true });
  getActor.mockResolvedValue({ personId: "persona-sintetica", access: "MEMBER" });
}

/** Con la plataforma apagada no hay ruta, y ni siquiera se mira quién pregunta. */
export async function expectClosedWhenOff(route: Route): Promise<void> {
  walletAvailability.mockReturnValue({ apple: false, google: false });
  const response = await route();
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(getActor).not.toHaveBeenCalled();
  expect(issuePass).not.toHaveBeenCalled();
}

/** Sin sesión, la ruta manda al ingreso y de ahí se vuelve al carnet, no a la ruta del pase. */
export async function expectSignInThenCard(route: Route): Promise<void> {
  getActor.mockResolvedValue(null);
  const response = await route();
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get("location") ?? "http://sin-redireccion.invalid");
  expect(`${location.origin}${location.pathname}`).toBe("https://oe-sintetica.example/ingresar");
  const next = location.searchParams.get("next") ?? "";
  expect(next).toBe("/app/carnet?descarga=1");
  // El ingreso filtra su destino con `safeNextPath`: el carnet lo pasa; la ruta del pase no.
  expect(safeNextPath(next)).toBe(next);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(issuePass).not.toHaveBeenCalled();
}

/** La emisión falla con `error`: la respuesta de la ruta y lo que dejó en el registro. */
export async function failing(
  route: Route,
  error: unknown,
): Promise<{ response: Response; lines: LoggedLine[] }> {
  issuePass.mockRejectedValue(error);
  const { result: response, lines } = await captureLogs(route);
  return { response, lines };
}
