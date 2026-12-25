// Lo que las pruebas reemplazan de Next para llamar una pantalla o una action sin servidor. Cada
// archivo enchufa el módulo que necesite: `vi.mock("next/navigation", () => import("../helpers/next"))`.

/** `next/font/local`: las piezas de marca cargan ahí sus fuentes, y fuera de Next no existe. */
export default function localFont() {
  return { className: "", variable: "" };
}

/** `next/headers`: un request sin cabeceras. */
export async function headers(): Promise<Headers> {
  return new Headers();
}

/** `next/cache`. */
export function revalidatePath(): void {}

/** `next/navigation`: Next también corta la ejecución con una excepción; acá dice a dónde iba. */
export function redirect(path: string): never {
  throw new Error(`redirect:${path}`);
}

export function notFound(): never {
  throw new Error("notFound");
}

/** Lo que devolvió la action, el error con que falló o, si redirige, `redirect:` y el destino. */
export async function settle(action: Promise<unknown>): Promise<unknown> {
  try {
    return await action;
  } catch (error) {
    return error instanceof Error ? error.message : error;
  }
}
