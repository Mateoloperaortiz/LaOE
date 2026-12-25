const occasion = /^ocasion-([a-z0-9][a-z0-9-]{0,63})$/;
export function stepReturnKey(value: string | null | undefined) {
  return value === "sesiones" || (value && occasion.test(value)) ? value : "privacidad";
}
export function stepDestination(value?: string) {
  const key = stepReturnKey(value);
  const id = occasion.exec(key)?.[1];
  return id ? `/admin/ocasiones/${id}?accion=cancelar` : `/app/ajustes/${key}`;
}
