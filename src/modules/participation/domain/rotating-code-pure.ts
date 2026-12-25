import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Código rotativo (ADR-035): como un TOTP de 6 dígitos que cambia cada minuto, derivado del secreto
// de la ocasión con HMAC-SHA256 y truncamiento dinámico. Puro: la consola lo muestra y el check-in
// lo verifica con la misma función; se aceptan la ventana actual y la anterior.

const ROTATING_CODE_STEP_SECONDS = 60;
const ROTATING_CODE_DIGITS = 6;
const CODE_PATTERN = /^[0-9]{6}$/;

export function newRotatingSecret(): string {
  return randomBytes(32).toString("base64url");
}

function counterAt(at: Date): number {
  return Math.floor(at.getTime() / 1000 / ROTATING_CODE_STEP_SECONDS);
}

function codeForCounter(secret: string, occasionId: string, counter: number): string {
  const digest = createHmac("sha256", secret).update(`${occasionId}:${counter}`).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** ROTATING_CODE_DIGITS).padStart(ROTATING_CODE_DIGITS, "0");
}

/** El código vigente en un instante. */
export function rotatingCodeAt(secret: string, occasionId: string, at: Date): string {
  return codeForCounter(secret, occasionId, counterAt(at));
}

/** Acepta el código de la ventana actual y el de la anterior, en tiempo constante. */
export function verifyRotatingCode(
  secret: string,
  occasionId: string,
  code: string,
  at: Date,
): boolean {
  const candidate = code.trim();
  if (!CODE_PATTERN.test(candidate)) {
    return false;
  }
  const current = counterAt(at);
  let ok = false;
  for (const counter of [current, current - 1]) {
    const expected = Buffer.from(codeForCounter(secret, occasionId, counter));
    if (timingSafeEqual(expected, Buffer.from(candidate))) {
      ok = true;
    }
  }
  return ok;
}

/** Segundos que faltan para que el código cambie. */
export function secondsUntilRotation(at: Date): number {
  const elapsed = Math.floor(at.getTime() / 1000) % ROTATING_CODE_STEP_SECONDS;
  return ROTATING_CODE_STEP_SECONDS - elapsed;
}
