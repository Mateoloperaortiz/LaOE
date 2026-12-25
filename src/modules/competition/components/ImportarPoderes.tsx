"use client";

import { ImportarHoja, type ImportSheetProps, type ImportSheetState } from "./ImportarHoja";

export type ImportPowersState = ImportSheetState;

/** Carga el reparto de poderes: Equipo, Poder y Jornada (ADR-098). */
export function ImportarPoderes(props: ImportSheetProps) {
  return <ImportarHoja id="poderes" {...props} />;
}
