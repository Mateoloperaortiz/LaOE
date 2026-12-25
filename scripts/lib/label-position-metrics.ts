import ts from "typescript";
import { lineOf, parse, type TextFile } from "./test-suite-metrics";

// Las lecturas por posición de una lista del catálogo de textos (spec #242, ADR-126): la etiqueta
// de un valor de un enum se lee con `tLabels(código, ENUM)[valor]`, y esto encuentra las formas
// viejas, que emparejan dos secuencias por su posición. Lo comparten la prueba
// `tests/unit/label-positions.test.ts`, que las compara con su lista de excepciones, y la fila de
// `npm run audit:metrics`. Solo lee texto, archivo por archivo y sin tipos: quien llama decide qué
// archivos le pasa.
//
// Qué es una lista del catálogo, para lo que sigue: una llamada a `tList(…)`, se importe con el nombre
// que se importe; lo que sale de ella con un método que devuelve otra lista (`map`, `slice`, `filter`,
// `concat`, `toSorted`, `toReversed`, `sort`, `reverse`), con `[...lista]` o con `Array.from(lista)`;
// una variable del archivo que guarda una de esas, al nacer o después; o la propiedad de un objeto
// literal del archivo que la guarda, leída con punto o desestructurada. Una lista que llega por
// parámetro o por props no se sigue, ni un `tList` envuelto en una función propia: de la primera no
// se sabe si es del catálogo, y por eso su recorrido tiene forma y cuenta propias (`paramTraversal`).

/**
 * - `indexOf`: el subíndice trae un `indexOf` o un `findIndex` (`lista[ENUM.indexOf(valor)]`).
 * - `traversal`: el subíndice es el índice de un recorrido (`ENUM.map((valor, index) => lista[index])`).
 * - `storedIndex`: el subíndice sale de una constante o de una función que guarda el `indexOf`.
 * - `zip`: una función recibe la lista junto con otro argumento y la empareja ella.
 * - `positionConstant`: el subíndice sale de una constante que guarda a mano la posición de cada valor.
 * - `computedIndex`: cualquier otro subíndice que no sea un número escrito, sobre una lista del catálogo.
 * - `recordByNumber`: un número escrito de subíndice de un `Record` de `tLabels`, que da `undefined`.
 * - `paramTraversal`: en un `.tsx`, el índice de un recorrido lee una lista que llega por parámetro o
 *   por props mientras recorre otra secuencia (ADR-128). Sin tipos no se sabe si es una lista
 *   de textos: por eso no suma a `traversal`, que es solo de listas del catálogo.
 */
export const POSITIONAL_FORMS = [
  "indexOf",
  "traversal",
  "storedIndex",
  "zip",
  "positionConstant",
  "computedIndex",
  "recordByNumber",
  "paramTraversal",
] as const;
export type PositionalForm = (typeof POSITIONAL_FORMS)[number];

export interface PositionalRead {
  path: string;
  line: number;
  form: PositionalForm;
  /** La expresión, sin espacios ni comas finales: es lo que nombra una excepción. */
  read: string;
}

const SEARCHES = new Set(["indexOf", "lastIndexOf", "findIndex", "findLastIndex"]);
const ITERATIONS = new Set([
  "map",
  "flatMap",
  "forEach",
  "filter",
  "some",
  "every",
  "find",
  "findLast",
]);
const FOLDS = new Set(["reduce", "reduceRight"]);
const LIST_METHODS = new Set([
  "map",
  "slice",
  "filter",
  "concat",
  "toSorted",
  "toReversed",
  "sort",
  "reverse",
]);
/** Las funciones del catálogo: reciben una lista o un código y no emparejan por su cuenta. */
const CATALOG = new Set(["t", "tList", "tLabels", "pairCopyLabels", "labelsFromProps"]);
const RECORDS = new Set(["tLabels", "labelsFromProps"]);
/** Hasta dónde se sigue una variable que guarda otra. */
const DEPTH = 4;

type Origin = "literal" | "search" | "stored" | "traversal" | "positions" | "param" | "other";

interface Trace {
  origins: Set<Origin>;
  /** De qué lista se buscó la posición, por cada `indexOf` que se pudo seguir. */
  receivers: string[];
  params: ts.ParameterDeclaration[];
  /** Lo que recorre cada índice de recorrido que se pudo seguir. */
  traversed: ts.Expression[];
}

function compact(text: string): string {
  return text.replace(/\s+/g, "").replace(/,([)\]}])/g, "$1");
}

function isSource(file: TextFile): boolean {
  return /\.tsx?$/.test(file.path) && !file.path.endsWith(".generated.ts");
}

/** Lo primero que `find` encuentre en la lista. */
function firstFound<T>(items: Iterable<T>, find: (item: T) => ts.Node | undefined) {
  for (const item of items) {
    const found = find(item);
    if (found) {
      return found;
    }
  }
  return undefined;
}

const ALIASES = new WeakMap<ts.SourceFile, Map<string, string>>();

/**
 * Cómo se llama afuera lo que el archivo importa con otro nombre (`import { tList as lista }`): así
 * una función del catálogo no deja de verse por llegar renombrada.
 */
function importedName(identifier: ts.Identifier): string {
  const source = identifier.getSourceFile();
  let aliases = ALIASES.get(source);
  if (!aliases) {
    aliases = new Map();
    for (const statement of source.statements) {
      const bindings = ts.isImportDeclaration(statement)
        ? statement.importClause?.namedBindings
        : undefined;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          if (element.propertyName) {
            aliases.set(element.name.text, element.propertyName.text);
          }
        }
      }
    }
    ALIASES.set(source, aliases);
  }
  return aliases.get(identifier.text) ?? identifier.text;
}

function unwrap(node: ts.Expression): ts.Expression {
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

function isFunction(node: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

/** El nodo que declara `name` dentro de un patrón: el dueño si es el nombre a secas, o su pieza. */
function bound(pattern: ts.BindingName, name: string, owner: ts.Node): ts.Node | undefined {
  if (ts.isIdentifier(pattern)) {
    return pattern.text === name ? owner : undefined;
  }
  return firstFound<ts.ArrayBindingElement>(pattern.elements, (element) =>
    ts.isBindingElement(element) ? bound(element.name, name, element) : undefined,
  );
}

function declaredIn(list: ts.VariableDeclarationList, name: string): ts.Node | undefined {
  return firstFound(list.declarations, (declaration) => bound(declaration.name, name, declaration));
}

function importedAs(statement: ts.ImportDeclaration, name: string): ts.Node | undefined {
  const clause = statement.importClause;
  if (clause?.name?.text === name) {
    return clause;
  }
  const bindings = clause?.namedBindings;
  if (bindings && ts.isNamedImports(bindings)) {
    return bindings.elements.find((element) => element.name.text === name);
  }
  return bindings && bindings.name.text === name ? bindings : undefined;
}

function declaredBy(statement: ts.Statement, name: string): ts.Node | undefined {
  if (ts.isVariableStatement(statement)) {
    return declaredIn(statement.declarationList, name);
  }
  if (ts.isFunctionDeclaration(statement)) {
    return statement.name?.text === name ? statement : undefined;
  }
  return ts.isImportDeclaration(statement) ? importedAs(statement, name) : undefined;
}

/** Lo que un ámbito declara con ese nombre, sin mirar los de afuera. */
function declaredInScope(scope: ts.Node, name: string): ts.Node | undefined {
  if (ts.isFunctionLike(scope)) {
    return firstFound(scope.parameters, (parameter) => bound(parameter.name, name, parameter));
  }
  if (ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) {
    const { initializer } = scope;
    return initializer && ts.isVariableDeclarationList(initializer)
      ? declaredIn(initializer, name)
      : undefined;
  }
  return ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isCaseOrDefaultClause(scope)
    ? firstFound<ts.Statement>(scope.statements, (statement) => declaredBy(statement, name))
    : undefined;
}

/**
 * Dónde se declara un nombre, subiendo por los ámbitos que lo encierran: un parámetro, una variable,
 * una función o un import. Sin tipos: lo que no se declara en el archivo no se encuentra.
 */
function declarationOf(identifier: ts.Identifier): ts.Node | undefined {
  for (let scope: ts.Node | undefined = identifier.parent; scope; scope = scope.parent) {
    const found = declaredInScope(scope, identifier.text);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** Un recorrido por índice; `sequence` es lo que recorre, que de un contador de `for` no se sabe. */
interface Traversal {
  sequence?: ts.Expression;
}

/** El recorrido de una iteración (`lista.map`, `lista.reduce`, `Array.from(lista, …)`) por su índice. */
function callbackTraversal(index: ts.ParameterDeclaration): Traversal | undefined {
  const callback = index.parent;
  const call = callback.parent;
  if (
    !isFunction(callback) ||
    !ts.isCallExpression(call) ||
    !ts.isPropertyAccessExpression(call.expression)
  ) {
    return undefined;
  }
  const position = callback.parameters.indexOf(index);
  const method = call.expression.name.text;
  const [first, second] = call.arguments;
  if (method === "from") {
    return first && second === callback && position === 1 ? { sequence: first } : undefined;
  }
  const passesIndex =
    (ITERATIONS.has(method) && position === 1) || (FOLDS.has(method) && position === 2);
  return first === callback && passesIndex ? { sequence: call.expression.expression } : undefined;
}

/** El recorrido de `for (const [index, …] of lista.entries())` por su índice. */
function entriesTraversal(index: ts.BindingElement): Traversal | undefined {
  const pattern = index.parent;
  const loop = pattern.parent.parent.parent;
  return ts.isArrayBindingPattern(pattern) &&
    pattern.elements[0] === index &&
    ts.isForOfStatement(loop) &&
    ts.isCallExpression(loop.expression) &&
    ts.isPropertyAccessExpression(loop.expression.expression) &&
    loop.expression.expression.name.text === "entries"
    ? { sequence: loop.expression.expression.expression }
    : undefined;
}

/** El recorrido del que un nombre es el índice o el contador, si lo es de alguno. */
function traversalOf(declaration: ts.Node): Traversal | undefined {
  if (ts.isParameter(declaration)) {
    return callbackTraversal(declaration);
  }
  if (ts.isVariableDeclaration(declaration)) {
    return ts.isForStatement(declaration.parent.parent) ? {} : undefined;
  }
  return ts.isBindingElement(declaration) ? entriesTraversal(declaration) : undefined;
}

/**
 * Los valores de una variable: el que recibió al nacer y los que el archivo le asigna después, y si
 * además la hace avanzar (`+=`, `++`). A una constante no se le buscan asignaciones.
 */
function valuesOf(declaration: ts.VariableDeclaration): {
  values: ts.Expression[];
  stepped: boolean;
} {
  const values = declaration.initializer ? [declaration.initializer] : [];
  let stepped = false;
  if (
    !ts.isVariableDeclarationList(declaration.parent) ||
    (declaration.parent.flags & ts.NodeFlags.Const) !== 0
  ) {
    return { values, stepped };
  }
  const targets = (expression: ts.Expression) => {
    const target = unwrap(expression);
    return ts.isIdentifier(target) && declarationOf(target) === declaration;
  };
  const visit = (node: ts.Node) => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
      targets(node.left)
    ) {
      if (node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        values.push(node.right);
      } else {
        stepped = true;
      }
    } else if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken) &&
      targets(node.operand)
    ) {
      stepped = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(declaration.getSourceFile());
  return { values, stepped };
}

function functionOf(
  declaration: ts.Node | undefined,
): ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | undefined {
  if (!declaration) {
    return undefined;
  }
  if (ts.isFunctionDeclaration(declaration)) {
    return declaration;
  }
  if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
    const initializer = unwrap(declaration.initializer);
    return isFunction(initializer) ? initializer : undefined;
  }
  return undefined;
}

/** Lo que devuelve una función: su cuerpo si es una expresión, o lo que sigue a cada `return`. */
function returnsOf(fn: ts.FunctionLikeDeclaration): ts.Expression[] {
  if (!fn.body) {
    return [];
  }
  if (!ts.isBlock(fn.body)) {
    return [fn.body];
  }
  const found: ts.Expression[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isFunctionLike(node)) {
      return;
    }
    if (ts.isReturnStatement(node) && node.expression) {
      found.push(node.expression);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(fn.body, visit);
  return found;
}

/** Una constante que guarda a mano la posición de cada valor: un objeto literal de números. */
function keepsPositions(expression: ts.Expression): boolean {
  const target = unwrap(expression);
  if (!ts.isIdentifier(target)) {
    return false;
  }
  const declaration = declarationOf(target);
  if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer) {
    return false;
  }
  const initializer = unwrap(declaration.initializer);
  return (
    ts.isObjectLiteralExpression(initializer) &&
    initializer.properties.length > 0 &&
    initializer.properties.every(
      (property) => ts.isPropertyAssignment(property) && ts.isNumericLiteral(property.initializer),
    )
  );
}

/** Un rastro con un solo origen. */
function traced(origin: Origin, found: Partial<Omit<Trace, "origins">> = {}): Trace {
  return { origins: new Set([origin]), receivers: [], params: [], traversed: [], ...found };
}

function merged(traces: Trace[]): Trace {
  return {
    origins: new Set(traces.flatMap(({ origins }) => [...origins])),
    receivers: traces.flatMap(({ receivers }) => receivers),
    params: traces.flatMap(({ params }) => params),
    traversed: traces.flatMap(({ traversed }) => traversed),
  };
}

function searches({ origins }: Trace): boolean {
  return origins.has("search") || origins.has("stored");
}

/** De dónde sale un subíndice. Un número escrito, o una condición que elige entre números, es `literal`. */
function originsOf(expression: ts.Expression, depth = 0): Trace {
  const node = unwrap(expression);
  const either = (...parts: ts.Expression[]) => merged(parts.map((part) => originsOf(part, depth)));
  if (ts.isNumericLiteral(node)) {
    return traced("literal");
  }
  if (ts.isPrefixUnaryExpression(node)) {
    return either(node.operand);
  }
  if (ts.isConditionalExpression(node)) {
    return either(node.whenTrue, node.whenFalse);
  }
  if (ts.isBinaryExpression(node)) {
    return either(node.left, node.right);
  }
  if (ts.isCallExpression(node)) {
    return callOrigins(node, depth);
  }
  if (ts.isElementAccessExpression(node)) {
    return traced(keepsPositions(node.expression) ? "positions" : "other");
  }
  return ts.isIdentifier(node) ? nameOrigins(node, depth) : traced("other");
}

function callOrigins(call: ts.CallExpression, depth: number): Trace {
  const callee = call.expression;
  if (ts.isPropertyAccessExpression(callee) && SEARCHES.has(callee.name.text)) {
    return traced("search", { receivers: [compact(callee.expression.getText())] });
  }
  const fn = ts.isIdentifier(callee) ? functionOf(declarationOf(callee)) : undefined;
  if (fn && depth < DEPTH && returnsOf(fn).some((value) => searches(originsOf(value, depth + 1)))) {
    return traced("stored", { receivers: ["?"] });
  }
  // Una búsqueda envuelta en otra llamada (`Math.max(0, ORDER.indexOf(valor))`) sigue siendo la
  // posición de un valor: cuenta como si estuviera sola en el subíndice.
  const searched = call.arguments.map((argument) => originsOf(argument, depth)).filter(searches);
  return searched.length === 0
    ? traced("other")
    : merged(
        searched.map(({ origins, receivers }) =>
          traced(origins.has("search") ? "search" : "stored", { receivers }),
        ),
      );
}

function nameOrigins(name: ts.Identifier, depth: number): Trace {
  const declaration = declarationOf(name);
  const traversal = declaration && traversalOf(declaration);
  if (traversal) {
    return traced("traversal", { traversed: traversal.sequence ? [traversal.sequence] : [] });
  }
  if (declaration && ts.isParameter(declaration)) {
    return traced("param", { params: [declaration] });
  }
  if (
    !declaration ||
    !ts.isVariableDeclaration(declaration) ||
    functionOf(declaration) ||
    depth >= DEPTH
  ) {
    return traced("other");
  }
  // Un `let index = -1` que más abajo recibe un `indexOf` guarda esa búsqueda igual que una constante.
  const { values, stepped } = valuesOf(declaration);
  const traces = values.map((value) => {
    const inner = originsOf(value, depth + 1);
    return searches(inner) ? traced("stored", { receivers: inner.receivers }) : inner;
  });
  return merged(values.length === 0 || stepped ? [traced("other"), ...traces] : traces);
}

function called(expression: ts.Expression, names: ReadonlySet<string>): boolean {
  const node = unwrap(expression);
  return (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    names.has(importedName(node.expression))
  );
}

function isArrayFrom(callee: ts.Expression): boolean {
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === "Array" &&
    callee.name.text === "from"
  );
}

/** Si `holder` es un objeto literal, o la variable del archivo que lo guarda, con una lista en `key`. */
function holdsLabelList(holder: ts.Expression, key: string, depth: number): boolean {
  let literal = unwrap(holder);
  if (ts.isIdentifier(literal)) {
    const declaration = declarationOf(literal);
    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer) {
      literal = unwrap(declaration.initializer);
    }
  }
  return (
    ts.isObjectLiteralExpression(literal) &&
    literal.properties.some(
      (property) =>
        ts.isPropertyAssignment(property) &&
        (ts.isIdentifier(property.name) || ts.isStringLiteralLike(property.name)) &&
        property.name.text === key &&
        isLabelList(property.initializer, depth),
    )
  );
}

/** Si la expresión es una lista del catálogo de textos, hasta donde se puede seguir en el archivo. */
function isLabelList(expression: ts.Expression, depth = 0): boolean {
  const node = unwrap(expression);
  if (depth > DEPTH) {
    return false;
  }
  if (ts.isCallExpression(node)) {
    return returnsLabelList(node, depth);
  }
  if (ts.isArrayLiteralExpression(node)) {
    // `[...lista]` sigue siendo la lista, con las piezas en su posición o corridas.
    return node.elements.some(
      (element) => ts.isSpreadElement(element) && isLabelList(element.expression, depth),
    );
  }
  if (ts.isConditionalExpression(node)) {
    return isLabelList(node.whenTrue, depth) || isLabelList(node.whenFalse, depth);
  }
  if (ts.isBinaryExpression(node)) {
    return isLabelList(node.left, depth) || isLabelList(node.right, depth);
  }
  if (ts.isIdentifier(node)) {
    return namesLabelList(node, depth);
  }
  return (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    holdsLabelList(node.expression, node.name.text, depth + 1)
  );
}

function returnsLabelList(
  { expression: callee, arguments: args }: ts.CallExpression,
  depth: number,
) {
  if (ts.isIdentifier(callee)) {
    return importedName(callee) === "tList";
  }
  if (isArrayFrom(callee)) {
    return args[0] !== undefined && isLabelList(args[0], depth);
  }
  return (
    ts.isPropertyAccessExpression(callee) &&
    LIST_METHODS.has(callee.name.text) &&
    isLabelList(callee.expression, depth)
  );
}

function namesLabelList(name: ts.Identifier, depth: number): boolean {
  const declaration = declarationOf(name);
  if (!declaration) {
    return false;
  }
  if (ts.isVariableDeclaration(declaration)) {
    return valuesOf(declaration).values.some((value) => isLabelList(value, depth + 1));
  }
  if (!ts.isBindingElement(declaration) || !ts.isObjectBindingPattern(declaration.parent)) {
    return false;
  }
  // `const { kinds } = { kinds: tList(…) }`: la propiedad de un objeto literal, desestructurada.
  const holder = declaration.parent.parent;
  const key = declaration.propertyName ?? declaration.name;
  return (
    ts.isVariableDeclaration(holder) &&
    !!holder.initializer &&
    (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) &&
    holdsLabelList(holder.initializer, key.text, depth + 1)
  );
}

/** Si la expresión es un `Record` de `tLabels`, o la variable del archivo que lo guarda. */
function isLabelRecord(expression: ts.Expression): boolean {
  const node = unwrap(expression);
  if (called(node, RECORDS)) {
    return true;
  }
  if (!ts.isIdentifier(node)) {
    return false;
  }
  const declaration = declarationOf(node);
  return (
    !!declaration &&
    ts.isVariableDeclaration(declaration) &&
    !!declaration.initializer &&
    called(declaration.initializer, RECORDS)
  );
}

/** La lista de la que sale otra con un método que devuelve otra lista, con `[...x]` o con `Array.from(x)`. */
function listBase(expression: ts.Expression): ts.Expression {
  const node = unwrap(expression);
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    const [copied] = node.arguments;
    if (isArrayFrom(callee) && copied) {
      return listBase(copied);
    }
    if (ts.isPropertyAccessExpression(callee) && LIST_METHODS.has(callee.name.text)) {
      return listBase(callee.expression);
    }
  }
  if (ts.isArrayLiteralExpression(node)) {
    const [only] = node.elements;
    if (only && node.elements.length === 1 && ts.isSpreadElement(only)) {
      return listBase(only.expression);
    }
  }
  return node;
}

/**
 * Si la expresión sale de un parámetro: el de un componente (sus props), el de una función o el de
 * un callback. Leído con punto, desestructurado en la firma o más abajo, o guardado en una variable
 * del archivo. Lo que pasa por otra función antes de leerse no se sigue.
 */
function arrivesByParameter(expression: ts.Expression, depth = 0): boolean {
  let node = listBase(expression);
  while (ts.isPropertyAccessExpression(node)) {
    node = listBase(node.expression);
  }
  if (!ts.isIdentifier(node) || depth > DEPTH) {
    return false;
  }
  let owner = declarationOf(node);
  while (owner && ts.isBindingElement(owner)) {
    owner = owner.parent.parent;
  }
  if (!owner) {
    return false;
  }
  return (
    ts.isParameter(owner) ||
    (ts.isVariableDeclaration(owner) &&
      !!owner.initializer &&
      arrivesByParameter(owner.initializer, depth + 1))
  );
}

/** La forma de un subíndice que no es un número escrito, por lo más grave que traiga. */
function formOf(origins: ReadonlySet<Origin>): PositionalForm {
  if (origins.has("search")) {
    return "indexOf";
  }
  if (origins.has("stored")) {
    return "storedIndex";
  }
  if (origins.has("positions")) {
    return "positionConstant";
  }
  return origins.has("traversal") ? "traversal" : "computedIndex";
}

function onlyLiteral(origins: ReadonlySet<Origin>): boolean {
  return origins.size === 1 && origins.has("literal");
}

/**
 * Una función que puede emparejar por su cuenta lo que recibe: cualquiera que no sea del catálogo,
 * se llame suelta (`zip(…)`) o como método (`util.zip(…)`). `Array.from(lista, fn)` solo recorre la
 * lista: si su función lee otra secuencia con el índice, cae como recorrido.
 */
function pairsByItself(callee: ts.Expression): boolean {
  if (ts.isIdentifier(callee)) {
    return !CATALOG.has(importedName(callee));
  }
  return ts.isPropertyAccessExpression(callee) && !isArrayFrom(callee);
}

/** Cómo se llama en el archivo la función de un parámetro; nada si sale exportada o no tiene nombre. */
function privateHelper(helper: ts.SignatureDeclaration): ts.Node | undefined {
  let named: ts.Node | undefined;
  let statement: ts.Node | undefined;
  if (ts.isFunctionDeclaration(helper)) {
    named = helper;
    statement = helper;
  } else if (isFunction(helper) && ts.isVariableDeclaration(helper.parent)) {
    named = helper.parent;
    statement = helper.parent.parent.parent;
  }
  const modifiers =
    statement && ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
  return modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ? undefined
    : named;
}

function callsIn(source: ts.SourceFile): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];
  const collect = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      calls.push(node);
    }
    ts.forEachChild(node, collect);
  };
  collect(source);
  return calls;
}

type FoundRead = [node: ts.Node, form: PositionalForm];

/**
 * Un ayudante que recibe la posición por parámetro (`const label = (index: number) => lista[index]`)
 * no empareja nada mientras sus llamadas le pasen un número escrito. Se mira cada llamada: la que le
 * pasa otra cosa cae ahí, con su forma. Si no se puede seguir (sale del archivo, no tiene nombre),
 * cae la lectura.
 */
function readsThroughHelper(
  access: ts.Expression,
  parameter: ts.ParameterDeclaration,
): FoundRead[] {
  const named = privateHelper(parameter.parent);
  if (!named) {
    return [[access, "computedIndex"]];
  }
  const position = parameter.parent.parameters.indexOf(parameter);
  return callsIn(access.getSourceFile()).flatMap((call): FoundRead[] => {
    const argument = call.arguments[position];
    if (
      !argument ||
      !ts.isIdentifier(call.expression) ||
      declarationOf(call.expression) !== named
    ) {
      return [];
    }
    const { origins } = originsOf(argument);
    return onlyLiteral(origins) ? [] : [[call, formOf(origins)]];
  });
}

/** Si leer `target` con el índice con que se recorre `traversed` empareja dos secuencias. */
function traversalForm(target: ts.Expression, traversed: ts.Expression[]): PositionalForm | null {
  // El recorrido inverso: recorre las etiquetas y lee con su índice el orden, que no es del catálogo.
  if (traversed.some((sequence) => isLabelList(sequence))) {
    return "traversal";
  }
  if (!target.getSourceFile().fileName.endsWith(".tsx") || !arrivesByParameter(target)) {
    return null;
  }
  // DT-375: en un componente, una lista que llega por parámetro o por props se lee con el índice con
  // que se recorre otra secuencia. Recorrer la lista y leerla con su propio índice no empareja nada,
  // y de un contador de `for` no se sabe qué recorre: ninguno de los dos cuenta.
  const base = (list: ts.Expression) => compact(listBase(list).getText());
  return traversed.some((sequence) => base(sequence) !== base(target)) ? "paramTraversal" : null;
}

/** Una lectura de `target` en la posición `subscript`: `target[subscript]` o `target.at(subscript)`. */
function readAt(node: ts.Expression, target: ts.Expression, subscript: ts.Expression): FoundRead[] {
  const { origins, receivers, params, traversed } = originsOf(subscript);
  if (onlyLiteral(origins)) {
    return ts.isElementAccessExpression(node) && isLabelRecord(target)
      ? [[node, "recordByNumber"]]
      : [];
  }
  const form = formOf(origins);
  if (form === "indexOf" || form === "storedIndex") {
    // Buscar una posición en una lista y leer esa misma lista no empareja dos secuencias.
    const name = compact(target.getText());
    return receivers.every((receiver) => receiver === name) ? [] : [[node, form]];
  }
  if (form === "positionConstant") {
    return [[node, form]];
  }
  if (isLabelList(target)) {
    return form === "computedIndex" && params.length > 0
      ? params.flatMap((parameter) => readsThroughHelper(node, parameter))
      : [[node, form]];
  }
  const paired = form === "traversal" ? traversalForm(target, traversed) : null;
  return paired ? [[node, paired]] : [];
}

/** Lo que un nodo lee por posición, sin entrar a los que tiene adentro. */
function readsAtNode(node: ts.Node): FoundRead[] {
  if (ts.isElementAccessExpression(node)) {
    return readAt(node, node.expression, node.argumentExpression);
  }
  if (!ts.isCallExpression(node)) {
    return [];
  }
  const { expression: callee, arguments: args } = node;
  const [first] = args;
  if (
    first &&
    args.length === 1 &&
    ts.isPropertyAccessExpression(callee) &&
    callee.name.text === "at"
  ) {
    return readAt(node, callee.expression, first);
  }
  const pairs =
    args.length > 1 && pairsByItself(callee) && args.some((argument) => isLabelList(argument));
  return pairs ? [[node, "zip"]] : [];
}

function readsIn(file: TextFile): PositionalRead[] {
  const found: PositionalRead[] = [];
  const visit = (node: ts.Node) => {
    ts.forEachChild(node, visit);
    for (const [read, form] of readsAtNode(node)) {
      found.push({ path: file.path, line: lineOf(read), form, read: compact(read.getText()) });
    }
  };
  visit(parse(file));
  return found.sort((a, b) => a.line - b.line);
}

/** Cada lectura por posición de los archivos, con su forma y su línea. Los generados no se leen. */
export function positionalLabelReads(files: TextFile[]): PositionalRead[] {
  return files.filter(isSource).flatMap(readsIn);
}

/** Cuántas hay de cada forma: la fila de `npm run audit:metrics`. */
export function positionalLabelCounts(files: TextFile[]): Record<PositionalForm, number> {
  const counts = Object.fromEntries(POSITIONAL_FORMS.map((form) => [form, 0])) as Record<
    PositionalForm,
    number
  >;
  for (const read of positionalLabelReads(files)) {
    counts[read.form] += 1;
  }
  return counts;
}

export interface LabelCall {
  path: string;
  line: number;
  /** El código de la lista, si está escrito en la llamada. */
  code: string | null;
  /** Cómo nombra la llamada su orden, sin espacios. */
  order: string;
  /** Los valores del orden, cuando están escritos en el archivo; si se importa, no se saben. */
  values: string[] | null;
}

/** Los valores de un arreglo literal de textos, o de la variable del archivo que lo guarda. */
function writtenValues(expression: ts.Expression, depth = 0): string[] | null {
  const node = unwrap(expression);
  if (ts.isArrayLiteralExpression(node)) {
    const values: string[] = [];
    for (const element of node.elements) {
      if (!ts.isStringLiteralLike(element)) {
        return null;
      }
      values.push(element.text);
    }
    return values;
  }
  if (!ts.isIdentifier(node) || depth > DEPTH) {
    return null;
  }
  const declaration = declarationOf(node);
  return declaration && ts.isVariableDeclaration(declaration) && declaration.initializer
    ? writtenValues(declaration.initializer, depth + 1)
    : null;
}

/**
 * Cómo se llama el orden donde se declaró: el nombre de afuera si el import lo renombra, o el de la
 * tupla que una constante del archivo solo guarda. Así un orden no pasa por otro con llamarse igual.
 */
function declaredOrder(expression: ts.Expression, depth = 0): string {
  const node = unwrap(expression);
  if (ts.isIdentifier(node) && depth <= DEPTH) {
    const declaration = declarationOf(node);
    if (declaration && ts.isImportSpecifier(declaration) && declaration.propertyName) {
      return declaration.propertyName.text;
    }
    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer) {
      const initializer = unwrap(declaration.initializer);
      if (ts.isIdentifier(initializer) || ts.isPropertyAccessExpression(initializer)) {
        return declaredOrder(initializer, depth + 1);
      }
    }
  }
  return compact(node.getText());
}

/**
 * Cada llamada a `tLabels` de los archivos: qué lista lee y con qué orden. `tLabels` compara largos,
 * no pares: con otra lista del mismo largo compila igual. Quien llama compara esto con la tabla de
 * pares (`tests/unit/enum-label-pairs.table.ts`).
 */
export function labelCalls(files: TextFile[]): LabelCall[] {
  return files.filter(isSource).flatMap((file) => {
    const found: LabelCall[] = [];
    const visit = (node: ts.Node) => {
      ts.forEachChild(node, visit);
      if (
        !ts.isCallExpression(node) ||
        !ts.isIdentifier(node.expression) ||
        importedName(node.expression) !== "tLabels"
      ) {
        return;
      }
      const [code, order] = node.arguments;
      if (order) {
        found.push({
          path: file.path,
          line: lineOf(node),
          code: code && ts.isStringLiteralLike(code) ? code.text : null,
          order: declaredOrder(order),
          values: writtenValues(order),
        });
      }
    };
    visit(parse(file));
    return found;
  });
}

/**
 * - `raw`: cae al valor con el que se leyó (`etiquetas[valor] ?? valor`).
 * - `empty`: cae a una cadena vacía (`?? ""`).
 * - `other`: cae a otra cosa (la primera etiqueta, un texto del catálogo).
 * - `none`: no tiene respaldo.
 */
export const FALLBACK_SHAPES = ["raw", "empty", "other", "none"] as const;
type FallbackShape = (typeof FALLBACK_SHAPES)[number];

export interface LabelFallback {
  path: string;
  line: number;
  shape: FallbackShape;
  /** La lectura, sin espacios. */
  read: string;
}

/**
 * El respaldo de cada lectura por valor de un `Record` de `tLabels` o de `labelsFromProps`: lo que
 * el sitio muestra cuando el valor no tiene etiqueta. La migración de la spec #242 no cambió
 * ninguno y qué se muestra ahí espera una decisión: quien llama los compara con su cuenta por
 * archivo. Como lo demás, lee sin tipos: ve el `Record` leído en la llamada o en la variable del
 * archivo que lo guarda, no el que llega por parámetro, por props o en la propiedad de un objeto.
 */
export function labelFallbacks(files: TextFile[]): LabelFallback[] {
  return files.filter(isSource).flatMap((file) => {
    const found: LabelFallback[] = [];
    const visit = (node: ts.Node) => {
      ts.forEachChild(node, visit);
      if (!ts.isElementAccessExpression(node) || !isLabelRecord(node.expression)) {
        return;
      }
      let outer: ts.Node = node;
      while (
        ts.isParenthesizedExpression(outer.parent) ||
        ts.isNonNullExpression(outer.parent) ||
        ts.isAsExpression(outer.parent)
      ) {
        outer = outer.parent;
      }
      const parent = outer.parent;
      const fallback =
        ts.isBinaryExpression(parent) &&
        parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
        parent.left === outer
          ? unwrap(parent.right)
          : undefined;
      const key = compact(unwrap(node.argumentExpression).getText());
      let shape: FallbackShape = "other";
      if (!fallback) {
        shape = "none";
      } else if (ts.isStringLiteralLike(fallback) && fallback.text === "") {
        shape = "empty";
      } else if (compact(fallback.getText()) === key) {
        shape = "raw";
      }
      found.push({
        path: file.path,
        line: lineOf(node),
        shape,
        read: compact(node.getText()),
      });
    };
    visit(parse(file));
    return found;
  });
}
