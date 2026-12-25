import { createHash } from "node:crypto";

/** El SHA-256 de un texto o de unos bytes, en hexadecimal. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}
