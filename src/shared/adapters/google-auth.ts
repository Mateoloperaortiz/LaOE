import { sign } from "node:crypto";
import { z } from "zod";

// Lo que comparten Wallet, Calendar y FCM: una cuenta de servicio que cambia un JWT firmado por un
// token. Cada adaptador conserva sus errores y decide cuándo olvida el token.

const TOKEN_URL = "https://oauth2.googleapis.com/token";

export type GoogleTransport = (url: string, init: RequestInit) => Promise<Response>;

export function withDeadline(init: RequestInit): RequestInit {
  return { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) };
}

/** La red de verdad, que las pruebas no pueden usar: tienen que poner la suya. */
export function realTransport(service: string): GoogleTransport {
  return (url, init) => {
    if (process.env.NODE_ENV === "test") {
      throw new Error(`Las pruebas de ${service} necesitan un transporte explícito`);
    }
    return fetch(url, init);
  };
}

/** `keyBase64` es la llave PEM en base64. APNs firma igual que Google, con ES256 y el id de la llave. */
export function signJwt(
  alg: "ES256" | "RS256",
  keyBase64: string,
  claims: object,
  kid?: string,
): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const message = `${encode({ alg, typ: "JWT", kid })}.${encode(claims)}`;
  const key = { key: Buffer.from(keyBase64, "base64"), dsaEncoding: "ieee-p1363" } as const;
  return `${message}.${sign("sha256", Buffer.from(message), key).toString("base64url")}`;
}

/** Los pedidos simultáneos comparten el token, que se renueva un minuto antes de vencer. */
export function googleToken(options: {
  scope: string;
  /** Firma con la cuenta de servicio, que va en `iss`. */
  signClaims: (claims: object) => string;
  send: GoogleTransport;
  /** El error del servicio si Google no dio un token que sirva. */
  rejection: (response: Response) => Error;
  /** Los segundos que se le suponen a un token sin `expires_in`; sin esto, se rechaza. */
  assumedLifetime?: number;
}) {
  const seconds = z.number().positive();
  const tokenSchema = z.object({
    access_token: z.string().min(1),
    expires_in: options.assumedLifetime ? seconds.default(options.assumedLifetime) : seconds,
  });
  let cached: { token: string; expiresAt: number } | undefined;
  let pending: Promise<string> | undefined;

  async function request(): Promise<string> {
    const iat = Math.floor(Date.now() / 1000);
    const response = await options.send(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: options.signClaims({
          scope: options.scope,
          aud: TOKEN_URL,
          iat,
          exp: iat + 3600,
        }),
      }),
    });
    const body = tokenSchema.safeParse(response.ok && (await response.json().catch(() => null)));
    if (!body.success) throw options.rejection(response);
    cached = {
      token: body.data.access_token,
      expiresAt: Date.now() + body.data.expires_in * 1000,
    };
    return cached.token;
  }

  return {
    async get(): Promise<string> {
      if (cached && cached.expiresAt - 60_000 > Date.now()) return cached.token;
      pending ??= request().finally(() => {
        pending = undefined;
      });
      return pending;
    },
    forget(): void {
      cached = undefined;
    },
  };
}
