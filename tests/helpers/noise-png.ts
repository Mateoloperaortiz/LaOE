import { randomBytes } from "node:crypto";
import sharp from "sharp";

/** Un PNG de ruido sin comprimir: pesa lo que mide, así pasa el mínimo de bytes de un medio. */
export function noisePng(width: number, height: number): Promise<Buffer> {
  return sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
    .png({ compressionLevel: 0 })
    .toBuffer();
}
