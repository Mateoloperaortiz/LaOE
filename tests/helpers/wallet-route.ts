import { beforeEach, describe, expect, it, vi } from "vitest";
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

/** Las dos plataformas prendidas y un miembro con sesión. */
function resetWallet(): void {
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

/**
 * Lo que las dos rutas cumplen igual: apagada, sin sesión, y un fallo que no se filtra. `delivers` es lo
 * que cada una entrega cuando sale bien.
 */
export function describeWalletRoute(
  platform: "apple" | "google",
  GET: () => Promise<Response>,
  delivers: () => Promise<void>,
): void {
  describe(`ruta Wallet ${platform}`, () => {
    beforeEach(resetWallet);

    it("apagada devuelve 404 sin consultar sesión y sin caché", async () => {
      walletAvailability.mockReturnValue({ apple: false, google: false });
      const response = await GET();
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(getActor).not.toHaveBeenCalled();
      expect(issuePass).not.toHaveBeenCalled();
    });
    it("sin sesión manda al ingreso en el origen público y vuelve al carnet con la marca de descarga, sin caché", async () => {
      getActor.mockResolvedValue(null);
      const response = await GET();
      expect(response.status).toBe(302);
      const location = new URL(
        response.headers.get("location") ?? "http://sin-redireccion.invalid",
      );
      expect(`${location.origin}${location.pathname}`).toBe(
        "https://oe-sintetica.example/ingresar",
      );
      const next = location.searchParams.get("next") ?? "";
      expect(next).toBe("/app/carnet?descarga=1");
      // El ingreso filtra su destino con `safeNextPath`: el carnet lo pasa; la ruta del pase no.
      expect(safeNextPath(next)).toBe(next);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(issuePass).not.toHaveBeenCalled();
    });
    it("entrega el resultado solo para la persona autenticada", async () => {
      await delivers();
      expect(issuePass).toHaveBeenCalledWith("persona-sintetica");
    });
    it("el fallo vuelve al carnet sin filtrar el error ni sus secretos al log", async () => {
      const { response, lines } = await failing(GET, new Error("oe2.secreto-de-prueba"));
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(`/app/carnet?error=${platform}`);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(lines).toHaveLength(1);
      expect(lines[0]?.record).toMatchObject({
        level: 50,
        msg: "no se pudo emitir el carnet",
        platform: platform.toUpperCase(),
        reason: "UNEXPECTED",
        errorType: "Error",
      });
      expect(lines[0]?.line).not.toContain("secreto");
      expect(lines[0]?.line).not.toContain("oe2.");
    });
  });
}
