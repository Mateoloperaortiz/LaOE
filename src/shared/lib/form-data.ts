/** Campo tal como llegó, sin recortar: contraseñas y cualquier valor donde un espacio es parte del dato.
 *  Ausente o archivo cuenta como vacío. */
export function formRaw(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}
