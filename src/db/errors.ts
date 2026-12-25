import { DomainError } from "@/shared/lib/errors";

// Traduce los errores de PostgreSQL que el dominio necesita distinguir.

const FOREIGN_KEY_VIOLATION = "23503";
const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";

interface PgErrorShape {
  code?: string;
  constraint?: string;
}

function findPgError(error: unknown): PgErrorShape | null {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current !== null && typeof current === "object"; depth += 1) {
    const candidate = current as PgErrorShape & { cause?: unknown };
    if (typeof candidate.code === "string" && /^[0-9A-Z]{5}$/.test(candidate.code)) {
      return candidate;
    }
    current = candidate.cause;
  }
  return null;
}

/** Si el error es `code`; con `constraint`, solo si lo causó esa restricción. */
function isViolation(error: unknown, code: string, constraint: string | undefined): boolean {
  const pgError = findPgError(error);
  return pgError?.code === code && (constraint === undefined || pgError.constraint === constraint);
}

export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  return isViolation(error, UNIQUE_VIOLATION, constraint);
}

/**
 * Lo que lanza el `catch` de una escritura: el rechazo con `message` si chocó con el índice único
 * `constraint`, o el mismo error si fue otra cosa.
 */
export function duplicateError(
  error: unknown,
  constraint: string,
  message: string,
  field?: string,
): unknown {
  return isUniqueViolation(error, constraint) ? new DomainError(message, field) : error;
}

/** El `catch` de una escritura que puede chocar con el índice único `constraint` (`duplicateError`). */
export function onDuplicate(constraint: string, message: string, field?: string) {
  return (error: unknown): never => {
    throw duplicateError(error, constraint, message, field);
  };
}

export function isForeignKeyViolation(error: unknown, constraint?: string): boolean {
  return isViolation(error, FOREIGN_KEY_VIOLATION, constraint);
}

export function isCheckViolation(error: unknown, constraint?: string): boolean {
  return isViolation(error, CHECK_VIOLATION, constraint);
}
