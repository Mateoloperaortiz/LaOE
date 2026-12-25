import { createHash } from "node:crypto";

/** El SHA-256 en hexadecimal: de un secreto de un solo uso, la base guarda esto y nunca el secreto. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}
