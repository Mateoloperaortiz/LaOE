import { isValidElement, type ReactElement, type ReactNode } from "react";

export type AnyElement = ReactElement<Record<string, unknown>>;

/** Los elementos del árbol que devuelve un componente, sin ejecutar los que monta. */
export function elements(node: ReactNode): AnyElement[] {
  if (Array.isArray(node)) {
    return node.flatMap(elements);
  }
  if (!isValidElement<Record<string, unknown>>(node)) {
    return [];
  }
  return [node, ...elements(node.props.children as ReactNode)];
}

/** El texto de lo pintado, con el de los elementos que lleva adentro. */
export function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(textOf).join("");
  }
  return isValidElement<{ children?: ReactNode }>(node) ? textOf(node.props.children) : "";
}
