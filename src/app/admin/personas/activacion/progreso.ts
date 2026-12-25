// Avance de la campaña de activación (ADR-051). Vive en src/app porque compone el roster de `people` con
// las credenciales de `identity`.

interface FilaRoster {
  personId: string;
  committeeId: string;
  /** Con fecha, la persona ya salió de ese comité en el término. */
  leftAt: Date | null;
}

export interface AvanceComite {
  activadas: number;
  total: number;
}

interface Avance {
  /** Personas distintas del término: quien está en tres comités cuenta una vez. */
  personas: number;
  activadas: number;
  porComite: Map<string, AvanceComite>;
}

/**
 * El total general sale de `elegibles`, quien puede entrar hoy: un honorario o alguien en licencia puede
 * no tener comité. `filas` trae también las pertenencias cerradas; cada comité cuenta solo las vigentes
 * de quien puede entrar, que son las que muestra su lista.
 */
export function calcularAvance(
  elegibles: readonly string[],
  filas: readonly FilaRoster[],
  conClave: ReadonlySet<string>,
): Avance {
  const personas = new Set(elegibles);
  let activadas = 0;
  for (const personId of personas) {
    if (conClave.has(personId)) {
      activadas += 1;
    }
  }
  const porComite = new Map<string, AvanceComite>();
  for (const fila of filas) {
    if (fila.leftAt !== null || !personas.has(fila.personId)) {
      continue;
    }
    const actual = porComite.get(fila.committeeId) ?? { activadas: 0, total: 0 };
    porComite.set(fila.committeeId, {
      activadas: actual.activadas + (conClave.has(fila.personId) ? 1 : 0),
      total: actual.total + 1,
    });
  }
  return { personas: personas.size, activadas, porComite };
}
