import { getEnv } from "@/env";
import { type GoogleTransport, googleToken, guardedInit, realTransport } from "./google-auth";
import { signJwt } from "./jwt";
import { WalletError } from "./wallet-error";

const API_URL = "https://walletobjects.googleapis.com/walletobjects/v1/";

type GoogleWalletMethod = "GET" | "POST" | "PUT" | "PATCH";
interface GoogleWalletResponse {
  status: number;
  body: unknown;
}

const defaultTransport = realTransport("Google Wallet");
let transport = defaultTransport;

export function isGoogleWalletConfigured(): boolean {
  const env = getEnv();
  return Boolean(
    env.GOOGLE_WALLET_ISSUER_ID && env.GOOGLE_WALLET_SA_EMAIL && env.GOOGLE_WALLET_SA_KEY_BASE64,
  );
}

export function signSaveJwt(claims: Record<string, unknown>): string {
  const key = getEnv().GOOGLE_WALLET_SA_KEY_BASE64;
  if (!isGoogleWalletConfigured() || !key) {
    throw new WalletError("NOT_CONFIGURED", "Google Wallet sin configurar");
  }
  try {
    return signJwt("RS256", key, claims);
  } catch {
    throw new WalletError("SIGNING_FAILED", "No se pudo firmar el token de Google Wallet");
  }
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await transport(url, guardedInit(init));
  } catch {
    // No reenviar mensajes que puedan incluir Authorization, JWT o datos del cuerpo.
    throw new WalletError("PROVIDER_UNREACHABLE", "Google Wallet no respondió dentro del plazo");
  }
}

const accessToken = googleToken({
  scope: "https://www.googleapis.com/auth/wallet_object.issuer",
  signClaims: (claims) => signSaveJwt({ iss: getEnv().GOOGLE_WALLET_SA_EMAIL, ...claims }),
  send,
  rejection: ({ ok, status }) =>
    ok
      ? new WalletError("PROVIDER_AUTH", "Google Wallet: autorización inválida")
      : new WalletError("PROVIDER_AUTH", `Google Wallet: autorización HTTP ${status}`, status),
});

/** HTTP y OAuth únicamente; wallet interpreta 404, idempotencia y reintentos de negocio. */
export async function googleWalletRequest(
  method: GoogleWalletMethod,
  path: string,
  body?: unknown,
): Promise<GoogleWalletResponse> {
  const relativePath = path.replace(/^\//, "");
  if (!/^(genericClass|genericObject)(\/[A-Za-z0-9._-]+)?$/.test(relativePath)) {
    throw new Error("Ruta de Google Wallet inválida");
  }
  const token = await accessToken.get();
  const response = await send(`${API_URL}${relativePath}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    if (response.status === 401) accessToken.forget();
    return { status: response.status, body: null };
  }
  try {
    return {
      status: response.status,
      body: response.status === 204 ? null : await response.json(),
    };
  } catch {
    throw new WalletError("PROVIDER_RESPONSE", "Google Wallet: respuesta inválida");
  }
}

/** Intercepta OAuth y REST: ninguna prueba necesita contactar a Google. */
export function setGoogleWalletTransportForTests(replacement?: GoogleTransport): void {
  if (process.env.NODE_ENV !== "test")
    throw new Error("El transporte de pruebas solo está disponible en test");
  transport = replacement ?? defaultTransport;
  accessToken.forget();
}
