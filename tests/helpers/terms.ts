import { currentTermCode } from "../factories";

/** El código del término anterior al que contiene hoy. */
export function previousTermCode(): string {
  const code = currentTermCode();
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
