import ts from "typescript";
import { describe, expect, it } from "vitest";
import { copyCatalog } from "@/shared/copy/textos.generated";
import { groupBy } from "@/shared/lib/group-by";
import { HAND_WRITTEN, sourceFiles, type TextFile } from "../helpers/ratchet";

// `copy-format.test.ts` comprueba que cada marcador tenga una forma que `fillCopy` reconoce; esta
// prueba mira el otro lado: lee cada llamada `t("T-…", { … })` del código y compara las claves que
// pasa con los marcadores de ese texto. Una clave que el texto no trae (`decision` para
// `{decisión}`) o un marcador que la llamada no pasa dejan el marcador a la vista de quien lee.

const SOURCES = ["src", "scripts"];
/** La misma forma de marcador que reemplaza `fillCopy`. */
const MARKER = /\{([a-zA-Zñáéíóú ]+)\}/g;

/**
 * Las llamadas que piden el texto sin valores porque lo pasan como plantilla, y otro lo llena o lo
 * muestra con sus llaves. Una llamada nueva de esas entra acá; una fila que sobra también cae.
 */
const TEMPLATES: Record<string, readonly string[]> = {
  "T-208": ["src/modules/comms/domain/events.ts", "src/modules/comms/domain/templates.ts"],
  "T-359": [
    "src/app/admin/documentos/page.tsx",
    "src/app/admin/medios/page.tsx",
    "src/app/admin/personas/importar/page.tsx",
    "src/app/app/ajustes/_ui/PersonalData.tsx",
  ],
  "T-754": ["src/app/admin/permanencia/grupos/[id]/page.tsx"],
  "T-845": ["src/app/admin/permanencia/grupos/[id]/page.tsx"],
  "T-1118": ["src/app/admin/plantillas/[id]/page.tsx", "src/modules/comms/admin.ts"],
  "T-2922": [
    "src/app/admin/the-games/[id]/_ui/Extras.tsx",
    "src/app/admin/the-games/[id]/_ui/Powers.tsx",
    "src/app/admin/the-games/[id]/_ui/Rotations.tsx",
    "src/app/admin/the-games/[id]/_ui/Staff.tsx",
    "src/app/admin/the-games/[id]/_ui/Teams.tsx",
  ],
  "T-3595": ["src/modules/crm/jobs.ts"],
  "T-5000": ["src/app/_lib/poll-labels.ts"],
};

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

/**
 * El código y los valores de una llamada `t("T-…", { … })` o `t("T-…")`, o `null` si el nodo no es una
 * o si los valores llegan en una variable.
 */
function copyCall(node: ts.Node): { code: string; values?: ts.ObjectLiteralExpression } | null {
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return null;
  const [code, values] = node.arguments;
  if (node.expression.text !== "t" || !code || !ts.isStringLiteralLike(code)) return null;
  if (!values) return { code: code.text };
  if (!ts.isObjectLiteralExpression(values)) return null;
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

interface Calls {
  /** Cuántas llamadas pasan valores. */
  checked: number;
  /** Las que no calzan con su texto. */
  mismatches: Mismatch[];
  /** Los textos con marcadores que el archivo pide sin valores. */
  templates: { code: string; path: string }[];
}

function callsIn({ path, text }: TextFile): Calls {
  const mismatches: Mismatch[] = [];
  const templates: Calls["templates"] = [];
  let checked = 0;
  if (!text.includes('"T-')) {
    return { checked, mismatches, templates };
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
    if (!call.values) {
      if (markers.size > 0) templates.push({ code: call.code, path });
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
  return { checked, mismatches, templates };
}

describe("las variables que el código le pasa a cada texto", () => {
  it("cada llamada a t() pasa los marcadores de su texto, con el mismo nombre, salvo las que lo piden como plantilla", () => {
    const results = SOURCES.flatMap((dir) => sourceFiles(dir, HAND_WRITTEN)).map(callsIn);
    const checked = results.reduce((sum, result) => sum + result.checked, 0);
    // Si el recorrido deja de encontrar llamadas, la prueba no puede pasar por vacía.
    expect(checked).toBeGreaterThan(200);
    expect(results.flatMap((result) => result.mismatches)).toEqual([]);
    const templates = groupBy(
      results.flatMap((result) => result.templates),
      ({ code }) => code,
      ({ path }) => path,
    );
    expect(Object.fromEntries(templates)).toEqual(TEMPLATES);
  });
});
