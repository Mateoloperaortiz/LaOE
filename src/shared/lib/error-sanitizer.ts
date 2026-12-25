import pino from "pino";

/**
 * Lo que se le quita a un error antes de escribirlo, en el registro o fuera de él (ADR-129). No
 * conoce el registro ni la casa: `src/shared/log.ts` lo importa, nunca al revés.
 */

/** Lo que sale en lugar de lo que no se escribe: un valor, un destino, lo que no se deja leer. */
export const REDACTED = "[oculto]";

/**
 * `value` como texto: vacío si no hay nada y `[oculto]` si no se deja convertir (ADR-128). No
 * lanza.
 */
export function asText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (value === undefined) {
    return "";
  }
  try {
    return String(value);
  } catch {
    return REDACTED;
  }
}

/** El mensaje o la traza de `error`, como texto. Si leerlo lanza (un getter, un `Proxy`), `[oculto]`. */
export function textOf(error: object, field: "message" | "stack"): string {
  try {
    return asText((error as Record<string, unknown>)[field]);
  } catch {
    return REDACTED;
  }
}

/**
 * El código de un error es un texto o un número (`57P01`, `ECONNRESET`, `-61`); otra cosa no se
 * deja leer (ADR-120).
 */
export function isErrorCode(value: unknown): value is string | number {
  return typeof value === "string" || typeof value === "number";
}

/**
 * Un `Error`, o lo que pino serializa como si lo fuera: un objeto con un texto por `message`, como
 * el error de otro contexto de ejecución, donde `instanceof` no vale. Solo se pregunta donde
 * alguien dijo que eso es un error; en cualquier otra parte, un objeto con `message` es un dato.
 */
export function isErrorLike(value: unknown): value is Error {
  return (
    value instanceof Error ||
    (typeof value === "object" &&
      value !== null &&
      typeof (value as { message?: unknown }).message === "string")
  );
}

/**
 * Cuántas causas miran `causeCode` y `carriesQueryError`. No es un tope del recorte: esos son
 * `CAUSE_CHAIN_LIMIT` y `HANGING_LIMIT`.
 */
const CODE_LOOKUP_DEPTH = 5;

/** El código de la causa más cercana que traiga uno. */
function causeCode(error: Error): string | number | undefined {
  let current: unknown = error.cause;
  for (let depth = 0; depth < CODE_LOOKUP_DEPTH && current instanceof Error; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (isErrorCode(code)) {
      return code;
    }
    current = current.cause;
  }
  return undefined;
}

/** El código de un error, o el de su causa más cercana que traiga uno. No lanza. */
export function errorCode(error: Error): string | number | undefined {
  try {
    const own = (error as { code?: unknown }).code;
    return isErrorCode(own) ? own : causeCode(error);
  } catch {
    return undefined;
  }
}

/**
 * La causa que pino dobla en el mensaje y en la traza; si es una función, la llama, al modo de
 * VError.
 */
function foldedCause(error: Error): unknown {
  const cause: unknown = error.cause;
  return typeof cause === "function" ? (cause.call(error) as unknown) : cause;
}

type QueryError = Error & { query: string; params: unknown[] };

/** Un error de consulta de Drizzle: trae el SQL y, aparte, los valores con que se llamó. */
function isQueryError(error: unknown): error is QueryError {
  const candidate = error as Partial<QueryError> | null;
  return (
    isErrorLike(error) && typeof candidate?.query === "string" && Array.isArray(candidate.params)
  );
}

/**
 * Si el error o alguna de sus primeras causas es un error de consulta. No lanza: el que no se deja
 * leer no cuenta.
 */
export function carriesQueryError(error: unknown): boolean {
  try {
    let current: unknown = error;
    for (let depth = 0; depth < CODE_LOOKUP_DEPTH && current instanceof Error; depth += 1) {
      if (isQueryError(current)) {
        return true;
      }
      current = current.cause;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * SQLSTATE cuyo mensaje cita un valor entre comillas: la clase 22 cita el dato rechazado; la 28, el
 * 3D000 y el 53300, con quién y a dónde iba una conexión que no abrió. El 42501 y el 55000 quedan
 * afuera porque citan también una tabla, que sirve para depurar.
 */
const QUOTES_A_VALUE = /^(?:22|28)[0-9A-Z]{3}$|^3D000$|^53300$/;

/**
 * El mensaje de un error de Postgres sin el valor que cita. Oculta de la primera comilla a la
 * última, porque el valor puede traer comillas y Postgres no las escapa. En los demás códigos lo
 * citado es una restricción o una columna, y se queda.
 */
function withoutQuotedValue(error: Error, message: string): string {
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && QUOTES_A_VALUE.test(code)
    ? message.replace(/"[\s\S]*"/, `"${REDACTED}"`)
    : message;
}

/** El código con que Node rechaza un certificado que no nombra al host al que iba la conexión. */
const CERTIFICATE_MISMATCH = "ERR_TLS_CERT_ALTNAME_INVALID";

interface ConnectionTarget {
  /** Lo que el error escribió en su mensaje, lo más largo primero. */
  written: string[];
  /** Los campos donde Node lo repite, que pino copiaría tal cual a `err`. */
  fields: string[];
}

const NO_TARGET: ConnectionTarget = { written: [], fields: [] };

/** Un código de error de Node (`ECONNRESET`, `ERR_SOCKET_…`), no un SQLSTATE ni el de un proveedor. */
const NODE_CODE = /^E[A-Z0-9_]+$/;

const isWritten = (value: unknown): value is string => typeof value === "string" && value !== "";

/** El host, con su puerto y solo: lo más largo primero. */
function hostTexts(host: unknown, port: unknown): string[] {
  if (!isWritten(host)) {
    return [];
  }
  return typeof port === "number" || isWritten(port) ? [`${host}:${port}`, host] : [host];
}

/** A dónde iba cada fallo al conectar que marcó quien abre las conexiones. */
const failedConnections = new WeakMap<Error, string[]>();

/**
 * Marca `error` como un fallo al conectar con `connectionString` (ADR-123), para que el registro le
 * quite ese host. La marca la pone quien abre la conexión (`src/db/client.ts`): sin ella, un host
 * corto (`db`, `localhost`) se borraría de mensajes que no son de una conexión.
 */
export function markConnectionFailure(error: unknown, connectionString: string): void {
  if (!(error instanceof Error)) {
    return;
  }
  try {
    const url = new URL(connectionString);
    failedConnections.set(error, hostTexts(decodeURIComponent(url.hostname), url.port));
  } catch {
    failedConnections.set(error, []);
  }
}

/** Los campos donde un error de red repite a dónde iba, de cualquiera de las formas de abajo. */
const TARGET_FIELDS = ["address", "port", "hostname", "host", "path", "localAddress"];

/** A dónde iba la conexión, por la forma del error y por el host configurado si está marcado. */
function connectionTarget(error: Error): ConnectionTarget {
  const shaped = targetByShape(error);
  const configured = failedConnections.get(error);
  return configured
    ? { written: [...shaped.written, ...configured], fields: TARGET_FIELDS }
    : shaped;
}

/**
 * A dónde iba la conexión, como lo escribe Node: en un certificado que no nombra al host, en un
 * error de sistema (`connect ECONNREFUSED 10.0.0.5:5432`, `getaddrinfo ENOTFOUND …`) o en uno de
 * socket sin `syscall`, como la conexión TLS que se cae antes del saludo.
 */
function targetByShape(error: Error): ConnectionTarget {
  const { code, syscall, address, port, hostname, host, reason } = error as unknown as Record<
    string,
    unknown
  >;
  if (code === CERTIFICATE_MISMATCH) {
    return { written: [reason, host].filter(isWritten), fields: ["host", "reason", "cert"] };
  }
  if (typeof syscall === "string") {
    const written = [
      ...hostTexts(address, typeof port === "number" ? port : undefined),
      ...hostTexts(hostname, undefined),
    ];
    return written.length > 0 ? { written, fields: ["address", "port", "hostname"] } : NO_TARGET;
  }
  return typeof code === "string" && NODE_CODE.test(code) && isWritten(host)
    ? { written: hostTexts(host, port), fields: ["host", "port", "path", "localAddress"] }
    : NO_TARGET;
}

/** El usuario y la base de `connectionString`, entre comillas: así los cita PostgreSQL. */
function quotedNamesOf(connectionString: string | undefined): string[] {
  if (!connectionString) {
    return [];
  }
  try {
    const url = new URL(connectionString);
    return [url.username, url.pathname.slice(1)]
      .map((name) => decodeURIComponent(name))
      .filter((name) => name !== "")
      .map((name) => `"${name}"`);
  } catch {
    return [];
  }
}

let namesReadFrom: string | undefined;
let namesRead: string[] = [];

/**
 * El usuario y la base de `DATABASE_URL`, como PostgreSQL los cita: se quitan de todo mensaje, sea
 * cual sea su código. Van con comillas para no tocar esa palabra en la ruta de un archivo. No usa
 * `getEnv()`: el registro no puede fallar porque falte otra variable.
 */
function configuredNames(): string[] {
  const connectionString = process.env.DATABASE_URL;
  if (connectionString !== namesReadFrom) {
    namesReadFrom = connectionString;
    namesRead = quotedNamesOf(connectionString);
  }
  return namesRead;
}

/** Tope de una cadena de causas, contando el primer error. Una de verdad tiene dos o tres. */
const CAUSE_CHAIN_LIMIT = 100;

/** Un renglón `at …` de la traza: lo que trae es la ruta de un archivo, no un mensaje. */
const STACK_FRAME = /^\s+at .*(?::\d+:\d+\)?|\(<anonymous>\)|\(native\))$/;

/**
 * Cambia `written` por `replacement`, salvo en los renglones `at …` de la traza: un host corto
 * (`db`, `unit`) es también el nombre de una carpeta.
 */
function replaceOutsideStackFrames(text: string, written: string, replacement: string): string {
  if (!text.includes(written)) {
    return text;
  }
  const lines = text.split("\n");
  const out: string[] = [];
  let message: string[] = [];
  const flush = () => {
    if (message.length > 0) {
      out.push(message.join("\n").split(written).join(replacement));
      message = [];
    }
  };
  for (const line of lines) {
    if (STACK_FRAME.test(line)) {
      flush();
      out.push(line);
    } else {
      message.push(line);
    }
  }
  flush();
  return out.join("\n");
}

/**
 * `text` es el mensaje o la traza de `error`, con sus causas dobladas adentro. Lo devuelve sin los
 * valores de la consulta que falló, sin el valor que cita Postgres y sin los datos de la conexión,
 * quitados por coincidencia exacta con lo que escribió cada error. También lo usa el poller para
 * `outbox.last_error` (ADR-119).
 * No lanza: si el error no se deja leer o la cadena pasa del tope, devuelve `[oculto]`.
 */
export function withoutQueryValues(error: Error, text: string): string {
  try {
    let clean = asText(text);
    const walked = new Set<unknown>();
    let current: unknown = error;
    // El tope cuenta las vueltas y no lo ya recorrido: no depende de que el corte del ciclo esté.
    for (let looked = 0; isErrorLike(current) && !walked.has(current); looked += 1) {
      if (looked >= CAUSE_CHAIN_LIMIT) {
        // La cadena sigue: lo que pino dobló de ahí en adelante no hay con qué recortarlo.
        return REDACTED;
      }
      walked.add(current);
      if (isQueryError(current)) {
        // Lo mismo que escribe Drizzle: `params: ${params}`.
        clean = clean.split(`\nparams: ${current.params.join(",")}`).join("");
      }
      const message = textOf(current, "message");
      const hidden = withoutQuotedValue(current, message);
      if (hidden !== message) {
        clean = clean.split(message).join(hidden);
      }
      for (const target of connectionTarget(current).written) {
        clean = replaceOutsideStackFrames(clean, target, REDACTED);
      }
      current = foldedCause(current);
    }
    for (const quoted of configuredNames()) {
      clean = replaceOutsideStackFrames(clean, quoted, `"${REDACTED}"`);
    }
    return clean;
  } catch {
    return REDACTED;
  }
}

/**
 * `error` como lo serializa pino. Si el `message` no es un texto, pino lo devuelve sin copiar, y
 * con uno congelado o ilegible lanza: en esos casos serializa una vista que hereda todo y fija
 * mensaje y traza, para que después se recorte siempre una copia.
 */
function serializedByPino(error: Error): ReturnType<typeof pino.stdSerializers.err> {
  try {
    const serialized = pino.stdSerializers.err(error);
    if ((serialized as unknown) !== error) {
      return serialized;
    }
  } catch {
    // Pino no pudo con el error tal cual: sigue con la vista.
  }
  return pino.stdSerializers.err(
    Object.create(error, {
      message: { value: textOf(error, "message") },
      stack: { value: textOf(error, "stack") },
    }) as Error,
  );
}

/**
 * Tope de niveles de lo que cuelga de un error, contándolo a él. Está para la estructura que no se
 * acaba.
 */
const HANGING_LIMIT = 100;

/**
 * Lo que pino escribe en su copia y no es un campo del error. También escribe `aggregateErrors`,
 * pero solo si el error trae una lista `errors`.
 */
const WRITTEN_BY_PINO = ["type", "message", "stack"];

/** Lo que escribe en lugar de un ciclo el serializador de pino que no lanza con ellos. */
const CIRCULAR = "[Circular]";

/**
 * Lo que ya se escribió de cada objeto que cuelga de un error. Cada uno se recorre una sola vez:
 * sin esto, objetos que se nombran entre sí (una respuesta con sus sockets) no terminarían.
 */
type Trimmed = Map<object, unknown>;

/**
 * `value`, que cuelga de un error, con cada error que traiga recortado (ADR-129). `above` es el
 * camino desde ese error; lo que pasa de `HANGING_LIMIT` sale `[oculto]`.
 * De una lista o un objeto sale siempre una copia, nunca el original; solo lo que tiene `toJSON`
 * (una fecha, un `Buffer`) vuelve tal cual.
 */
function trimmedHanging(value: unknown, above: readonly object[], done: Trimmed): unknown {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (above.length >= HANGING_LIMIT) {
    return REDACTED;
  }
  if (done.has(value)) {
    return done.get(value);
  }
  if (above.includes(value)) {
    // De lo que está más arriba, lo único sin copia todavía es el error que se está escribiendo.
    return CIRCULAR;
  }
  if (isErrorLike(value)) {
    const trimmed = trimmedError(value, above, done);
    done.set(value, trimmed);
    return trimmed;
  }
  if (typeof (value as { toJSON?: unknown }).toJSON === "function") {
    return value;
  }
  return trimmedCopy(value, above, done);
}

/**
 * La copia de una lista o de un objeto. Entra a `done` antes de bajar: lo que desde adentro vuelva
 * a nombrar a `value` nombra esta copia y el ciclo se conserva.
 */
function trimmedCopy(value: object, above: readonly object[], done: Trimmed): unknown {
  const path = [...above, value];
  if (Array.isArray(value)) {
    return trimmedItems(value, done, (item) => trimmedHanging(item, path, done));
  }
  const copy: Record<string, unknown> = {};
  done.set(value, copy);
  for (const key of Object.keys(value)) {
    // Con `defineProperty`, una clave propia `__proto__` sigue siendo una clave: asignada,
    // cambiaría el prototipo de la copia.
    Object.defineProperty(copy, key, {
      value: trimmedHanging((value as Record<string, unknown>)[key], path, done),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
}

/** La copia de `list`, que entra a `done` antes de recortar sus elementos, cada uno con `trim`. */
function trimmedItems(list: unknown[], done: Trimmed, trim: (item: unknown) => unknown): unknown[] {
  const items: unknown[] = [];
  done.set(list, items);
  for (let index = 0; index < list.length; index += 1) {
    items.push(trim(list[index]));
  }
  return items;
}

/**
 * Un error de la lista `errors`; `listed` es el camino hasta ella. Si no se deja leer sale
 * `[oculto]` él solo, y las copias que dejó a medio armar se olvidan para que nadie las tome por
 * terminadas.
 */
function trimmedListed(inner: Error, listed: readonly object[], done: Trimmed): unknown {
  if (listed.length >= HANGING_LIMIT) {
    return REDACTED;
  }
  if (listed.includes(inner)) {
    return CIRCULAR;
  }
  if (done.has(inner)) {
    return done.get(inner);
  }
  const known = done.size;
  let trimmed: unknown;
  try {
    trimmed = trimmedError(inner, listed, done);
  } catch {
    for (const added of [...done.keys()].slice(known)) {
      done.delete(added);
    }
    trimmed = REDACTED;
  }
  done.set(inner, trimmed);
  return trimmed;
}

/** La lista `errors`: lo que en ella no tiene forma de error se recorta como cualquier dato. */
function trimmedAggregate(list: unknown[], listed: readonly object[], done: Trimmed): unknown {
  return done.has(list)
    ? done.get(list)
    : trimmedItems(list, done, (item) =>
        isErrorLike(item) ? trimmedListed(item, listed, done) : trimmedHanging(item, listed, done),
      );
}

/**
 * La copia de pino, recortada (ADR-118, ADR-129): recupera el código de la causa, que pino pierde
 * al doblarla (el `57P01` de una consulta que falló), y quita los valores de la consulta, el
 * destino de la conexión y lo mismo en todo lo que cuelga. El SQL se queda: es lo que sirve para
 * depurar.
 * Lanza si el error no se deja leer: de eso se ocupa `serializeError`.
 */
function trimmedError(
  error: unknown,
  above: readonly object[] = [],
  done: Trimmed = new Map(),
): unknown {
  // Lo que no tiene forma de error sale como llegó: pino lo devuelve tal cual.
  if (!isErrorLike(error)) {
    return pino.stdSerializers.err(error as Error);
  }
  const serialized = serializedByPino(error);
  if (serialized.code === undefined) {
    const code = causeCode(error);
    if (code !== undefined) {
      serialized.code = code;
    }
  }
  serialized.message = withoutQueryValues(error, serialized.message);
  serialized.stack = withoutQueryValues(error, serialized.stack);
  if (isQueryError(error)) {
    delete serialized.params;
  }
  for (const field of connectionTarget(error).fields) {
    delete serialized[field];
  }
  const path = [...above, error];
  const grouped = (error as { errors?: unknown }).errors;
  const listedByPino = Array.isArray(grouped) && Array.isArray(serialized.aggregateErrors);
  if (listedByPino) {
    serialized.aggregateErrors = trimmedAggregate(grouped, [...path, grouped], done);
    // Pino ya los lista en `aggregateErrors`: esta sería la copia cruda.
    delete serialized.errors;
  }
  for (const key of Object.keys(serialized)) {
    if (WRITTEN_BY_PINO.includes(key) || (listedByPino && key === "aggregateErrors")) {
      continue;
    }
    const hanging = (error as unknown as Record<string, unknown>)[key];
    if (isErrorLike(hanging) && path.includes(hanging)) {
      // Dos errores que se nombran uno al otro: pino no repite el que ya está escribiendo.
      delete serialized[key];
      continue;
    }
    const trimmed = trimmedHanging(hanging, path, done);
    if (trimmed !== hanging) {
      serialized[key] = trimmed;
    }
  }
  return serialized;
}

/** El serializador de `err`. No lanza: del error que no se deja leer sale `[oculto]`. */
export function serializeError(error: unknown): unknown {
  try {
    return trimmedError(error);
  } catch {
    return REDACTED;
  }
}

/**
 * Una copia de `error` para imprimir fuera del registro: nombre, mensaje y traza ya recortados y su
 * código. No lleva nada de lo que trae colgado (`params`, la causa con su `detail`).
 */
export function printableError(error: Error): Error {
  try {
    const serialized = trimmedError(error) as { message: string; stack: string; code?: unknown };
    const copy = new Error(serialized.message);
    copy.name = error.name;
    copy.stack = serialized.stack;
    if (serialized.code !== undefined) {
      Object.assign(copy, { code: serialized.code });
    }
    return copy;
  } catch {
    return new Error(REDACTED);
  }
}
