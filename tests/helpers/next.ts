import type { FormState } from "@/shared/admin-kit/types";

// Lo que `tests/next.ts` pone en lugar de Next para llamar una pantalla o una action sin servidor.
// knip no sigue esa carga: por eso llevan `@public`.

/** `next/font/local`: las piezas de marca cargan ahí sus fuentes, y fuera de Next no existe. */
export default function localFont() {
  return { className: "", variable: "" };
}

/** @public `next/headers`: un request sin cabeceras. */
export async function headers(): Promise<Headers> {
  return new Headers();
}

/** @public `next/cache`. */
export function revalidatePath(): void {}

/** @public `next/navigation`: Next también corta la ejecución con una excepción; acá dice a dónde iba. */
export function redirect(path: string): never {
  throw new Error(`redirect:${path}`);
}

/** @public `next/navigation`. */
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

/** Lo que manda un formulario; un valor en lista va una vez por elemento. */
export function formData(values: Record<string, string | Blob | string[]>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) {
    for (const item of [value].flat()) data.append(name, item);
  }
  return data;
}

/** El estado de un formulario que todavía no se ha enviado. */
export const EMPTY_FORM: FormState = { ok: false, message: null, errors: {}, values: {} };

/** Lo que manda el formulario de un recurso del kit del admin: el recurso, a dónde vuelve y sus campos. */
export function kitForm(resource: string, values: Record<string, string | string[]>): FormData {
  return formData({ __resource: resource, __returnTo: `/admin/${resource}`, ...values });
}
