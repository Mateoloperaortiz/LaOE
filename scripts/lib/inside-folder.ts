import { isAbsolute, relative, sep } from "node:path";

/** Si una ruta es esa carpeta o queda adentro; las dos van absolutas y con los enlaces ya resueltos. */
export function isInsideFolder(folder: string, path: string): boolean {
  const location = relative(folder, path);
  return location !== ".." && !location.startsWith(`..${sep}`) && !isAbsolute(location);
}
