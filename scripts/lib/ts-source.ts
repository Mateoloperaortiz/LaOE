import { posix } from "node:path";
import ts from "typescript";

// Lo que comparten las medidas que leen TypeScript como texto, archivo por archivo y sin tipos.

export interface TextFile {
  path: string;
  text: string;
}

export function parse(file: TextFile): ts.SourceFile {
  return ts.createSourceFile(file.path, file.text, ts.ScriptTarget.ES2022, true);
}

/** La ruta desde la raíz a la que apunta una carga de la casa; nulo si es un paquete o algo de Node. */
export function localTarget(from: string, specifier: string): string | null {
  if (specifier.startsWith("@/")) return `src/${specifier.slice(2)}`;
  if (!specifier.startsWith(".")) return null;
  return posix.join(posix.dirname(from), specifier);
}

/** Un `import("…")` que se ejecuta. */
export function isImportCall(node: ts.Node): node is ts.ImportCall {
  return ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
}

/** El renglón de un nodo, contando desde uno. */
export function lineOf(node: ts.Node): number {
  const source = node.getSourceFile();
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

/** Un nodo y todo lo que tiene adentro, en el orden en que está escrito. */
export function* nodesIn(root: ts.Node): Generator<ts.Node> {
  const pending = [root];
  for (let node = pending.pop(); node; node = pending.pop()) {
    yield node;
    const children: ts.Node[] = [];
    ts.forEachChild(node, (child) => {
      children.push(child);
    });
    pending.push(...children.reverse());
  }
}

/** La expresión sin paréntesis, `as`, `satisfies` ni `!`, que no cambian su valor. */
export function unwrap(node: ts.Expression): ts.Expression {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}
