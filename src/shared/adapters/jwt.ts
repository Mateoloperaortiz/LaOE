import { sign } from "node:crypto";

/** Firma los `claims` con la llave PEM, que llega en base64. */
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
