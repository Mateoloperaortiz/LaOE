# ADR-209: «Reportar como activo» deja de eximir del aval de postulación

- Estado: Propuesta
- Fecha: 2026-11-20
- Enmienda: [ADR-198](ADR-198-el-aval-de-postulacion-a-una-mesa.md) regla 1 (qué condición de nuevo pide el aval); [ADR-060](ADR-060-alineacion-con-la-normativa-2026.md) regla 11 (un nuevo no recibe cargo de mesa sin el aval de la VP de GH) y, en lo que toca a esa guarda, la marca de la regla 8; [ADR-121](ADR-121-reglas-de-estructura-y-pruebas-del-noveno-ciclo.md) regla 4 (una sola definición de nuevo para la permanencia y para los cargos)
- Relacionadas: ADR-195, ADR-206

## Contexto

El Reglamento, art. 27 par. 1, pide el aval de la Vicepresidencia de Gestión Humana para que alguien que no es activo se postule a la mesa de un comité. [ADR-198](ADR-198-el-aval-de-postulacion-a-una-mesa.md) llevó ese aval a la casa, pero usó la misma condición de nuevo que los nombramientos, que excluye a quien GH reporta como activo (`reportAsVeteran`, ADR-060 regla 8; la mesa de un comité nuevo o reactivado, Est. art. 5 par. 1). [ADR-121](ADR-121-reglas-de-estructura-y-pruebas-del-noveno-ciclo.md) regla 4 había juntado esa condición en una sola función para la permanencia y para la guarda de cargos.

La revisión del 20 de noviembre de 2026 (hallazgo medio 3) mostró que así el aval se evitaba: ADMIN marca «reportar como activo» en Persona 360, con motivo libre, y nombra a una persona nueva sin la VP de Gestión Humana. Lo mismo pasa con una fila del roster que trae la ENTRADA de un semestre anterior para alguien que la casa no conocía.

Mateo decidió el 20 de noviembre de 2026, al responder «sí a todas» a las recomendaciones de la revisión, que «reportar como activo» deja de eximir y que el roster se queda con un aviso. Esta ADR escribe esa decisión con el criterio del plan de correcciones de ese día.

## Decisión

1. **Para un cargo de mesa**, es nuevo quien ingresó a la OE en el semestre o retoma como nuevo, aunque GH lo reporte como activo. Necesita el aval de la VP de Gestión Humana y puede pedirlo desde Comités en Mi OE. Ni ADMIN ni el roster lo nombran sin ese aval, y el motivo de excepción de ADMIN tampoco lo suple, como ya pasaba con cualquier nuevo.
   - Vale igual para quien vuelve de licencia con la condición que tenía al salir: si salió como nuevo, vuelve como nuevo para el cargo aunque esa condición lo reportara como activo.
2. **Para la permanencia**, «reportar como activo» sigue valiendo igual: con esa marca la persona se mide con la condición y el umbral de un activo. La definición de nuevo deja de ser una sola: la de la permanencia excluye a quien GH reporta como activo y la de un cargo de mesa no. Difieren solo en esa marca. `isNewMemberInTerm` sigue siendo la de la permanencia y `isNewForLeadershipInTerm` es la de los cargos, las dos en `people`.
3. **Los cargos que ya se ejercen se conservan.** Editar los cargos de alguien que ya tiene uno de mesa no le pide el aval por ese cargo; solo un nombramiento nuevo lo necesita (ADR-198 regla 3).
4. **Persona 360.** La ayuda de la casilla «se reporta como activo» dice que no exime del aval de la VP de Gestión Humana para un cargo de mesa (T-5219).
5. **Roster.** La regla no cambia: a quien la casa no conocía la fila le da su condición por la ENTRADA. Cuando la fila lo nombra en un cargo de mesa y su ENTRADA es de un semestre anterior, la vista previa avisa, sin bloquear, que si en verdad es nuevo necesita el aval (T-5218). «Que la casa no conocía» es quien no tiene membresía en la casa: no existe todavía o existe sin membresía, como quien llegó por un formulario.

## Consecuencias

- No hay migración: cambian la regla pura (`new-member-pure.ts`), la guarda (`isNewForLeadership`, que también usan la postulación desde Mi OE y `isNewAfterReturn`), la vista previa del roster y la ayuda de Persona 360.
- La mesa de un comité nuevo o reactivado, que GH reporta como activa (Est. art. 5 par. 1), ahora pide el aval de la VP de GH para cada cargo de mesa de quien ingresó en el semestre. Es la consecuencia directa de la decisión.
- Dos pruebas fijaban la conducta vieja y cambiaron: en `tests/integration/inhabilities.test.ts`, la mesa de un comité nuevo reportada como activa ya no se nombra sin aval, y las «seis escenas» de ADR-121 regla 4 afirman ahora por separado lo que lee la permanencia y lo que lee la guarda, que difieren en las dos escenas reportadas como activas. `tests/unit/new-member-pure.test.ts` suma la regla de los cargos.
- **Por confirmar con la VP de Gestión Humana:** el aviso del roster sale solo cuando la ENTRADA de la fila decide la condición. A una persona que la casa ya conocía como miembro no se le avisa, porque su condición sale de su membresía y no de la fila.
- Al aceptar esta ADR, ADR-198, ADR-060 (en su regla 11) y ADR-121 (en su regla 4) pasan a «enmendada por ADR-209»; su texto se conserva.
