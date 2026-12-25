import pino from "pino";
import {
  asText,
  isErrorCode,
  isErrorLike,
  REDACTED,
  serializeError,
  textOf,
  withoutQueryValues,
} from "@/shared/lib/error-sanitizer";

const isProduction = process.env.NODE_ENV === "production";
const pretty = !isProduction && !process.env.CI && process.stdout.isTTY;

/** Lo que sale en lugar de una línea que no se pudo revisar, o que no se dejó escribir. */
const UNREVIEWED_LINE = "registro: una línea no se pudo revisar y no se escribió";

/** Las cuatro claves que el registro no escribe, estén donde estén. */
const HIDDEN_KEYS = ["password", "token", "code", "secret"];

/**
 * Las dos cabeceras que llevan la sesión. Solo se ocultan bajo `req.headers` (ADR-127), no en
 * cualquier parte.
 */
const SESSION_HEADERS = ["cookie", "authorization"];

/**
 * Solo se revisa la línea que nombra alguna de las claves o de las cabeceras: JSON no escapa
 * letras.
 */
const NAMES_SOMETHING_TO_REVIEW = new RegExp(
  `"(?:${[...HIDDEN_KEYS, ...SESSION_HEADERS].join("|")})":`,
);

/**
 * Dónde está lo que se recorre: decide qué clave se perdona y cuál se oculta de más. En `error` se
 * deja leer el código (`57P01`, `ECONNRESET`), que es por lo que se busca en un incidente
 * (ADR-118); en `headers` se ocultan además las dos de sesión; en `data`, ni lo uno ni lo otro.
 */
type Place = "line" | "error" | "errors" | "request" | "headers" | "data";

/** Dónde queda lo que cuelga de `key`. */
function placeUnder(place: Place, key: string, inner: unknown): Place {
  if (place === "line" && key === "err") {
    return "error";
  }
  if (place === "line" && key === "req") {
    return "request";
  }
  if (place === "request" && key === "headers") {
    return "headers";
  }
  if (place === "error" && key === "aggregateErrors" && Array.isArray(inner)) {
    return "errors";
  }
  return "data";
}

/**
 * Oculta las claves en `value` y en todo lo que cuelga de él, sin tope de profundidad (ADR-123).
 */
function hideKeys(value: unknown, place: Place): void {
  if (Array.isArray(value)) {
    // Solo la lista de errores agrupados trae errores; cualquier otra, datos.
    for (const item of value) {
      hideKeys(item, place === "errors" ? "error" : "data");
    }
    return;
  }
  if (typeof value !== "object" || value === null) {
    return;
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const inner = record[key];
    if (place === "error" && key === "code" && isErrorCode(inner)) {
      continue;
    }
    if (HIDDEN_KEYS.includes(key) || (place === "headers" && SESSION_HEADERS.includes(key))) {
      record[key] = REDACTED;
    } else {
      hideKeys(inner, placeUnder(place, key, inner));
    }
  }
}

/**
 * La línea con las claves ocultas a cualquier profundidad (ADR-120). Las rutas de pino no lo
 * admiten: con un comodín copian el valor entero, y la copia de un `Buffer` no se deja serializar.
 * Como mira lo ya escrito, cubre lo que fija un logger hijo y lo que sale de un `toJSON`.
 */
function withoutHiddenKeys(line: string): string {
  if (!NAMES_SOMETHING_TO_REVIEW.test(line)) {
    return line;
  }
  try {
    const record = JSON.parse(line) as Record<string, unknown>;
    hideKeys(record, "line");
    return `${JSON.stringify(record)}\n`;
  } catch {
    return `${JSON.stringify({ level: 50, time: Date.now(), msg: UNREVIEWED_LINE })}\n`;
  }
}

/**
 * Lo que se interpola en lugar de un error: con `%s` sale `text` y con `%o`, `%O` o `%j` sale
 * vacío, así que nada de lo que el error trae colgado llega al mensaje.
 */
function sayingOnly(text: string): object {
  return Object.defineProperty({}, "toString", { value: () => text });
}

/** Lo que queda de un error que cuelga de un objeto que se interpola: su código y nada más. */
function hangingError(error: Error): object {
  const code = (error as { code?: unknown }).code;
  return isErrorCode(code) ? { code } : {};
}

/**
 * El error de una línea: ella misma o lo que trae bajo `err`. Si la línea ya trae su `msg` no hay
 * mensaje que falte (ADR-129).
 */
function errorOfLine(line: unknown): Error | undefined {
  if (line instanceof Error) {
    return line;
  }
  if (typeof line !== "object" || line === null) {
    return undefined;
  }
  const { err, msg } = line as { err?: unknown; msg?: unknown };
  return msg === undefined && isErrorLike(err) ? err : undefined;
}

/**
 * Lo que se interpola en el mensaje (`%o`, `%O`, `%j`) queda dentro de `msg`, donde
 * `withoutHiddenKeys` ya no lo puede leer: se revisa antes, con las reglas de una línea. Lo que no
 * se deja copiar (un ciclo, un `bigint`) no se escribe.
 * Un `Error` se cambia siempre por su nombre y su mensaje sin valores, y del que cuelga de un
 * objeto queda solo su código, aunque escriba su propio `toJSON` (ADR-128).
 */
function reviewedForMessage(value: unknown): unknown {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  try {
    if (value instanceof Error) {
      return sayingOnly(withoutQueryValues(value, String(value)));
    }
    let carriesError = false;
    // El reemplazo recibe cada valor después de su `toJSON`; `this[key]` es el de antes. Se miran
    // los dos para que un error no salga por su propio `toJSON` ni por el de otro objeto.
    const written = JSON.stringify(value, function (this: unknown, key: string, inner: unknown) {
      const hanging = (this as Record<string, unknown>)[key];
      const error = hanging instanceof Error ? hanging : inner instanceof Error ? inner : undefined;
      if (error) {
        carriesError = true;
        return hangingError(error);
      }
      return inner;
    }) as string | undefined;
    if (written === undefined || !(carriesError || NAMES_SOMETHING_TO_REVIEW.test(written))) {
      return value;
    }
    const copy = JSON.parse(written) as Record<string, unknown>;
    hideKeys(copy, "line");
    return copy;
  } catch {
    return REDACTED;
  }
}

/**
 * Los argumentos de una línea, con su mensaje como algo que pino sabe escribir: un símbolo dejaría
 * `"msg":undefined`, que no es JSON (ADR-128).
 */
function withWritableMessage(args: unknown[]): unknown[] {
  const at = typeof args[0] === "object" || args[0] === undefined ? 1 : 0;
  return typeof args[at] === "symbol"
    ? args.map((arg, index) => (index === at ? asText(arg) : arg))
    : args;
}

/**
 * Pino llama `bindings.hasOwnProperty(key)` y busca cada clave en objetos llanos: una que se llame
 * como algo de `Object.prototype` lo hace lanzar o escribir una línea que no es JSON.
 */
function namedLikeObjectPrototype(key: string): boolean {
  return key in Object.prototype;
}

/**
 * Lo que un logger hijo va a fijar, como un objeto que pino sabe leer: lo serializa al crear el
 * hijo, fuera de `hooks.logMethod`, y lanzaría con un `Proxy` o con una clave que lanza. La clave
 * ilegible sale `[oculto]`.
 */
function readableBindings(bindings: unknown): Record<string, unknown> {
  const entries: [string, unknown][] = [];
  try {
    for (const key of Object.keys(bindings as object)) {
      if (namedLikeObjectPrototype(key)) {
        continue;
      }
      try {
        entries.push([key, (bindings as Record<string, unknown>)[key]]);
      } catch {
        entries.push([key, REDACTED]);
      }
    }
  } catch {
    // No deja listar sus claves, o no es un objeto: no hay qué fijar.
  }
  return Object.fromEntries(entries);
}

// JSON en producción, CI y archivos; el formateador con worker queda para la terminal local.
export const logger = pino({
  // `||` y no `??`: con la cadena vacía pino lanza y el proceso no arranca (ADR-121).
  level: process.env.LOG_LEVEL || (isProduction ? "info" : "debug"),
  base: null,
  serializers: { err: serializeError },
  hooks: {
    // El primer argumento, si es un objeto, lo revisa `streamWrite`; los demás son el mensaje y lo
    // que se le interpola.
    logMethod(args, method) {
      try {
        const reviewed = withWritableMessage(
          args.map((arg, index) => (index === 0 ? arg : reviewedForMessage(arg))),
        );
        // A la línea sin mensaje pino le pone el de su error tal cual, con sus valores: se le pasa
        // ya recortado.
        const error = reviewed[1] === undefined ? errorOfLine(reviewed[0]) : undefined;
        const line = error
          ? [reviewed[0], withoutQueryValues(error, textOf(error, "message"))]
          : reviewed;
        method.apply(this, line as typeof args);
      } catch {
        // El registro no lanza por lo que le piden anotar: sale este aviso en lugar de la línea. Si
        // el aviso también lanza, falla el destino, y ese fallo sí sale.
        method.call(this, UNREVIEWED_LINE);
      }
    },
    streamWrite: withoutHiddenKeys,
  },
  redact: {
    // Solo las claves sueltas en la línea (ADR-119). Lo que tiene una clave encima es de
    // `withoutHiddenKeys`, que explica por qué acá no hay rutas anidadas.
    paths: [...HIDDEN_KEYS],
    censor: REDACTED,
  },
  ...(pretty
    ? {
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname" },
        },
      }
    : {}),
});

// Se envuelven en el logger que se exporta: pino crea cada hijo con su padre de prototipo, así que
// todos los hijos heredan estas dos funciones.
const pinoChild = logger.child;
logger.child = function child<Levels extends string = never>(
  this: unknown,
  bindings: pino.Bindings,
  options?: pino.ChildLoggerOptions<Levels>,
): pino.Logger<Levels> {
  return Reflect.apply(pinoChild, this, [readableBindings(bindings), options]);
};

const pinoSetBindings = logger.setBindings;
logger.setBindings = function setBindings(this: unknown, bindings: pino.Bindings): void {
  Reflect.apply(pinoSetBindings, this, [readableBindings(bindings)]);
};
