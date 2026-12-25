# ADR-208: ADMIN prepara el presupuesto ordinario y la VP Financiera decide

- Estado: Propuesta
- Fecha: 2026-11-20
- Enmienda: [ADR-059](ADR-059-presupuesto-del-comite.md) regla 2 (qué hace ADMIN con los rubros y montos) y la enmienda de [ADR-060](ADR-060-alineacion-con-la-normativa-2026.md) regla 12 en lo que toca a la aprobación de la Vicepresidencia Financiera; [ADR-199](ADR-199-los-avales-de-la-vp-financiera.md) regla 2 (el aval del borrador vale también para el ordinario, y la regla del presupuesto abierto) y regla 3 (lo que registra la decisión favorable)
- Relacionadas: ADR-195, ADR-200, ADR-207

## Contexto

[ADR-199](ADR-199-los-avales-de-la-vp-financiera.md) llevó a la Mesa de la VP Financiera el aval del presupuesto extraordinario y la reasignación. El ordinario quedó como estaba desde [ADR-059](ADR-059-presupuesto-del-comite.md): ADMIN anotaba la fecha de «aprobación de la Vicepresidencia Financiera», sin persona ni cargo, y con el ordinario abierto cambiaba montos, borraba rubros y creaba otros con plata, sin solicitud ni aval. La revisión del 20 de noviembre de 2026 (hallazgo medio 2) lo marcó porque choca con la regla de Mateo de que ADMIN no decide por la junta ([ADR-195](ADR-195-los-avales-de-la-junta.md) regla 2).

Mateo decidió el 20 de noviembre de 2026, al responder «sí a todas» a las recomendaciones de la revisión, que ADMIN prepara el presupuesto ordinario y la VP Financiera decide. Esta ADR escribe esa decisión con el criterio del plan de correcciones de ese día.

## Decisión

1. **Borrador.** ADMIN crea el presupuesto, carga y cambia sus rubros y anota la aprobación de Desarrollo Estudiantil, que es un hecho externo a la casa. Eso sigue igual.
2. **La aprobación de la VP es un aval.** ADMIN deja de registrar la aprobación de la Vicepresidencia Financiera en cualquier presupuesto, ordinario o extraordinario. Para el ordinario en borrador, con fecha de presentación y rubros, se pide el aval con la misma acción que el extraordinario: desde el detalle del presupuesto y desde el área Finanzas del comité. La solicitud guarda lo que se presentó (año, fecha de presentación, notas y rubros con sus montos).
   - Llega a la Mesa de la VP, que aprueba o rechaza con motivo. La aprobación registra la fecha de aprobación financiera del presupuesto y, en el aval, la persona, el cargo y el momento. Rige la suplencia de la Presidencia de ADR-195.
   - Mientras la VP decide, el borrador no cambia. Si el borrador aprobado cambia, hay que pedir el aval de nuevo: es la misma regla del extraordinario (ADR-199 regla 2), así que cuentan los rubros y sus montos y también el comité, el año, el tipo, las notas y la fecha de presentación. Guardar los rubros sin cambios conserva el aval.
   - Abrir el presupuesto sigue exigiendo las dos aprobaciones.
3. **Abierto.** En un presupuesto abierto no se cambia el monto de un rubro, no se borra un rubro y no se crea uno con monto. Sí se puede renombrar, reordenar y crear un rubro en cero, que sirve de destino de una reasignación. El mensaje de rechazo (T-5164) remite a la reasignación avalada o a un presupuesto extraordinario.
   - Es la misma regla para el ordinario y el extraordinario abiertos. Antes, el extraordinario abierto con aval no admitía ningún cambio de rubros, ni siquiera renombrarlos; ahora admite lo mismo que el ordinario. Un rubro con movimientos sigue sin borrarse con su mensaje de siempre (T-2289).
4. **Historia.** Las fechas de aprobación de la VP que ADMIN ya anotó se conservan como registro y siguen valiendo para abrir. No se convierten en avales ni se borran.

## Consecuencias

- La migración 0092 amplía la restricción `budget_approval_kind` para admitir el aval `ORDINARY`. No toca filas: las existentes ya la cumplen.
- `requestExtraordinaryAs` pasa a ser `requestBudgetApprovalAs`, que pide el aval de cualquier borrador. Avales y la Mesa muestran el tipo «Presupuesto ordinario» (T-5084) con el título «Presupuesto ordinario {año}» (T-5216).
- El detalle del presupuesto solo ofrece anotar la aprobación de Desarrollo Estudiantil y explica que la de la VP se pide con el aval (T-5217). Con el presupuesto abierto, muestra la regla de los montos.
- Las pruebas que abrían un ordinario con la aprobación de la VP anotada por ADMIN la escriben ahora como registro (`recordVpFinanceApprovalDate`) o la piden como aval cuando hay VP en la escena.
- **Precisiones que el plan no fijaba:**
  - El plan dice que el aval se pide de nuevo «si el borrador aprobado cambia sus rubros». Como el plan también pide la misma acción que el extraordinario, se aplicó la regla completa del extraordinario: cambiar las notas o la fecha de presentación del borrador aprobado también pide el aval de nuevo, y una fecha anotada por ADMIN antes de esta ADR se pierde igual si el borrador cambia. Queda por confirmar con Mateo.
  - La sanción por presentación tardía (Regl. art. 66) sigue siendo un ajuste porcentual que anota ADMIN, también con el presupuesto abierto. El plan no la nombra y no se tocó.
- Al aceptar esta ADR, ADR-059, ADR-060 (en su regla 12) y ADR-199 pasan a «enmendada por ADR-208»; su texto se conserva.

## Nota de nombre (2026-12-25)

Donde esta ADR dice `requestBudgetApprovalAs` se lee `requestBudgetDraftApprovalAs`. Cambia solo el nombre de la función: sigue pidiendo el aval de cualquier presupuesto en borrador.
