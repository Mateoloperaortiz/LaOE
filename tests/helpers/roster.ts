/** Las columnas del archivo del roster que lee la importación. */
export const ROSTER_HEADER =
  "NOMBRE;APELLIDO;CORREO;CELULAR;PREGRADO;COMITES;ENTRADA A LA OE;ESTADO;CARGO";

/** El archivo como lo guarda Excel: con BOM y saltos de Windows. */
export function rosterCsv(lines: string[], header = ROSTER_HEADER): Uint8Array {
  return new TextEncoder().encode(`\uFEFF${[header, ...lines].join("\r\n")}\r\n`);
}
