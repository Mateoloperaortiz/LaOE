import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isGeneratedId } from "@/shared/lib/record-id";

// Token del carnet (ADR-034): `oe1.<personId>.<vence en minutos unix>.<HMAC-SHA256 base64url>`
// firmado con SESSION_SECRET y vigente 24 horas.

const CARNET_PREFIX = "oe1";
const CARNET_TTL_MINUTES = 24 * 60;
export const WALLET_CARNET_PREFIX = "oe2";
export const WALLET_CARNET_TOKEN = /^oe2\.[A-Za-z0-9_-]{32,64}$/;

/** Capacidad opaca de 192 bits para el pase persistente; nunca contiene datos de la persona. */
export function createWalletCarnetToken(): string {
  return `${WALLET_CARNET_PREFIX}.${randomBytes(24).toString("base64url")}`;
}

const MINUTES = /^\d{1,12}$/;

function signature(payload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payload).digest();
}

export interface SignedCarnet {
  token: string;
  expiresAt: Date;
}

export function signCarnet(
  personId: string,
  options: { secret: string; now?: Date },
): SignedCarnet {
  if (!isGeneratedId(personId)) {
    throw new Error("personId inválido para el carnet");
  }
  const now = options.now ?? new Date();
  const expMinutes = Math.floor(now.getTime() / 60_000) + CARNET_TTL_MINUTES;
  const payload = `${CARNET_PREFIX}.${personId}.${expMinutes}`;
  const sig = signature(payload, options.secret).toString("base64url");
  return { token: `${payload}.${sig}`, expiresAt: new Date(expMinutes * 60_000) };
}

type CarnetVerification =
  | { ok: true; personId: string; expiresAt: Date }
  | { ok: false; reason: "MALFORMED" | "BAD_SIGNATURE" | "EXPIRED" };

export function verifyCarnet(
  token: string,
  options: { secret: string; now?: Date },
): CarnetVerification {
  const parts = token.split(".");
  const [prefix, personId, minutes, sig] = parts;
  if (
    parts.length !== 4 ||
    prefix !== CARNET_PREFIX ||
    !personId ||
    !minutes ||
    !sig ||
    !isGeneratedId(personId) ||
    !MINUTES.test(minutes)
  ) {
    return { ok: false, reason: "MALFORMED" };
  }
  const expected = signature(`${prefix}.${personId}.${minutes}`, options.secret);
  const actual = Buffer.from(sig, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { ok: false, reason: "BAD_SIGNATURE" };
  }
  const expiresAt = new Date(Number.parseInt(minutes, 10) * 60_000);
  const now = options.now ?? new Date();
  if (expiresAt.getTime() <= now.getTime()) {
    return { ok: false, reason: "EXPIRED" };
  }
  return { ok: true, personId, expiresAt };
}
