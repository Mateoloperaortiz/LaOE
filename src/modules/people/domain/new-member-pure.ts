// Quién es nuevo en un término para la permanencia y para un cargo de mesa (sin I/O, ADR-209).

/** Lo que la regla mira: el término de ingreso de la membresía y las dos marcas de la fila general del término. */
interface NewMemberFacts {
  /** Término en que ingresó a la OE; `null` si no tiene membresía. */
  firstTermId: string | null;
  /** Volvió a la OE y retoma este término como nuevo. */
  resumedNew: boolean;
  /** GH lo reporta como activo aunque sea su primer término: la mesa de un comité nuevo (Est. art. 5 par. 1). */
  reportAsVeteran: boolean;
}

/**
 * Nuevo para un cargo de mesa: ingresó en el término o retoma como nuevo, aunque GH lo reporte como
 * activo. Un cargo de mesa necesita el aval de la VP de Gestión Humana (ADR-209).
 */
export function isNewForLeadershipInTerm(
  facts: Pick<NewMemberFacts, "firstTermId" | "resumedNew">,
  termId: string,
): boolean {
  return facts.firstTermId === termId || facts.resumedNew;
}

/**
 * Nuevo para la permanencia: el mismo, salvo que GH lo reporte como activo. La agenda, el check-in
 * «solo nuevos» y el onboarding miran solo el término de ingreso (decisión abierta 56).
 */
export function isNewMemberInTerm(facts: NewMemberFacts, termId: string): boolean {
  return isNewForLeadershipInTerm(facts, termId) && !facts.reportAsVeteran;
}
