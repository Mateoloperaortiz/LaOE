import ts from "typescript";
import { describe, expect, it } from "vitest";
import { copyCatalog } from "@/shared/copy/textos.generated";
import { HAND_WRITTEN, sourceFiles, type TextFile } from "../helpers/ratchet";

// DT-122: el push de la respuesta a una solicitud salió con el marcador crudo porque el texto y el
// código que lo usa no nombraban igual la variable. `copy-format.test.ts` comprueba que cada marcador
// tenga una forma que `fillCopy` reconoce; esta prueba mira el otro lado: lee cada llamada `t("T-…",
// { … })` del código y compara las claves que pasa con los marcadores de ese texto. Una clave que el
// texto no trae (`decision` para `{decisión}`) o un marcador que la llamada no pasa dejan el marcador
// a la vista de quien lee.

const SOURCES = ["src", "scripts"];
/** La misma forma de marcador que reemplaza `fillCopy`. */
const MARKER = /\{([a-zA-Zñáéíóú ]+)\}/g;

interface Mismatch {
  where: string;
  code: string;
  /** Marcadores del texto que la llamada no pasa. */
  missing: string[];
  /** Claves que la llamada pasa y el texto no trae. */
  extra: string[];
}

function markersOf(code: string): Set<string> | null {
  const entry = (copyCatalog as Record<string, { text: string } | undefined>)[code];
  if (!entry) {
    return null;
  }
  return new Set([...entry.text.matchAll(MARKER)].map(([, name = ""]) => name.trim()));
}

/** El código y los valores de una llamada `t("T-…", { … })`, o `null` si el nodo no es una. */
function copyCall(node: ts.Node): { code: string; values: ts.ObjectLiteralExpression } | null {
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return null;
  const [code, values] = node.arguments;
  if (node.expression.text !== "t" || !code || !values) return null;
  if (!ts.isStringLiteralLike(code) || !ts.isObjectLiteralExpression(values)) return null;
  return { code: code.text, values };
}

/**
 * Las claves que pasa la llamada. Con un spread o una clave calculada no se sabe qué más pasa
 * (`open`): solo se miran las de más.
 */
function keysOf(values: ts.ObjectLiteralExpression): { keys: Set<string>; open: boolean } {
  const names = values.properties.flatMap((property) => {
    if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property))
      return [];
    const { name } = property;
    return ts.isIdentifier(name) || ts.isStringLiteralLike(name) ? [name.text] : [];
  });
  return { keys: new Set(names), open: names.length < values.properties.length };
}

/** Las llamadas `t("T-…", { … })` del archivo: cuántas hay y cuáles no calzan con su texto. */
function callsIn({ path, text }: TextFile): { checked: number; mismatches: Mismatch[] } {
  const mismatches: Mismatch[] = [];
  let checked = 0;
  if (!text.includes('"T-')) {
    return { checked, mismatches };
  }
  const source = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit);
    const call = copyCall(node);
    const markers = call && markersOf(call.code);
    if (!markers) {
      return;
    }
    checked += 1;
    const { keys, open } = keysOf(call.values);
    const extra = [...keys].filter((key) => !markers.has(key));
    const missing = open ? [] : [...markers].filter((marker) => !keys.has(marker));
    if (extra.length > 0 || missing.length > 0) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart());
      mismatches.push({ where: `${path}:${line + 1}`, code: call.code, missing, extra });
    }
  };
  visit(source);
  return { checked, mismatches };
}

describe("las variables que el código le pasa a cada texto", () => {
  it("cada llamada a t() pasa los marcadores de su texto, con el mismo nombre", () => {
    const results = SOURCES.flatMap((dir) => sourceFiles(dir, HAND_WRITTEN)).map(callsIn);
    const checked = results.reduce((sum, result) => sum + result.checked, 0);
    // Si el recorrido deja de encontrar llamadas, la prueba no puede pasar por vacía.
    expect(checked).toBeGreaterThan(200);
    expect(results.flatMap((result) => result.mismatches)).toEqual([]);
  });
});
