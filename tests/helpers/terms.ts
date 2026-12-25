/** Lo que manda el formulario de un término, con los nominales de siempre. */
export const termInput = (code: string, startsOn: string, endsOn: string) => ({
  code,
  startsOn,
  endsOn,
  requiredOrdinaryAssemblies: 1,
  permanenceGeneralNominal: 50,
  permanenceCommitteeNominal: 60,
});
