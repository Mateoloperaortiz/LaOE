import { currentTermCode } from "../factories";

/** El código del término anterior a `code`, que es el que contiene hoy si no se da otro. */
export function previousTermCode(code = currentTermCode()): string {
  const year = Number(code.slice(0, 4));
  return code.endsWith("-2") ? `${year}-1` : `${year - 1}-2`;
}

/** Lo que manda el formulario de un término, con los nominales de siempre. */
export const termInput = (code: string, startsOn: string, endsOn: string) => ({
  code,
  startsOn,
  endsOn,
  requiredOrdinaryAssemblies: 1,
  permanenceGeneralNominal: 50,
  permanenceCommitteeNominal: 60,
});
