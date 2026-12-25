/**
 * `next/navigation` para llamar una action sin servidor: `vi.mock("next/navigation", () =>
 * import("../helpers/next-navigation"))`. Next también corta la ejecución con una excepción; acá dice
 * a dónde iba.
 */
export function redirect(path: string): never {
  throw new Error(`redirect:${path}`);
}
