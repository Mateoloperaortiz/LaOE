"use client";

import { ImportarHoja, type ImportSheetProps, type ImportSheetState } from "./ImportarHoja";

export type ImportCaptainsState = ImportSheetState;

/** Carga los capitanes: Equipo, Nombre y Celular (ADR-095). */
export function ImportarCapitanes(props: ImportSheetProps) {
  return <ImportarHoja id="capitanes" {...props} />;
}
