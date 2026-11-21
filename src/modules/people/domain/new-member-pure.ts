// Quién es nuevo en un término para la permanencia y para un cargo de mesa (sin I/O, ADR-209).

/** Lo que la regla mira: el término de ingreso de la membresía y las dos marcas de la fila general del término. */
export interface NewMemberFacts {
  /** Término en que ingresó a la OE; `null` si no tiene membresía. */
  firstTermId: string | null;
  /** Volvió a la OE y retoma este término como nuevo. */
  resumedNew: boolean;
  /** GH lo reporta como activo aunque sea su primer término: la mesa de un comité nuevo (Est. art. 5 par. 1). */
  reportAsVeteran: boolean;
}

/**
 * Nuevo para un cargo de mesa es quien ingresó en el término o retoma como nuevo, aunque GH lo reporte
 * como activo: un cargo de mesa necesita el aval de la VP de Gestión Humana (ADR-209, que enmienda la
 * regla 11 de ADR-060 y la regla 4 de ADR-121). La lee la guarda de cargos (`isNewForLeadership`), la
 * postulación desde Mi OE y la vista previa del roster.
 */
export function isNewForLeadershipInTerm(
  facts: Pick<NewMemberFacts, "firstTermId" | "resumedNew">,
  termId: string,
): boolean {
  return facts.firstTermId === termId || facts.resumedNew;
}

/**
 * Nuevo en el término para la permanencia es quien ingresó en él o retoma como nuevo, salvo que GH lo
 * reporte como activo (ADR-060 regla 8): con esa condición y su umbral se le mide. La recibe en el roster
 * del término (ADR-121 regla 4). Desde ADR-209 ya no es la misma definición que la de un cargo de mesa,
 * que no mira la marca: difieren solo en ella.
 *
 * La agenda, el check-in «solo nuevos» y el onboarding miran solo el término de ingreso. Es otra
 * definición, y cuál queda es la decisión abierta 56: esta función no las reemplaza.
 */
export function isNewMemberInTerm(facts: NewMemberFacts, termId: string): boolean {
  return isNewForLeadershipInTerm(facts, termId) && !facts.reportAsVeteran;
}
