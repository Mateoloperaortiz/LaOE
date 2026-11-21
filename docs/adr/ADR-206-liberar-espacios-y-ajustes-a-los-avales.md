# ADR-206: Liberar espacios y ajustes a los avales A3, A6 y A8

- Estado: Propuesta
- Fecha: 2026-11-20
- Enmienda: [ADR-205](ADR-205-coordinacion-de-cruces-y-espacios.md) regla 3 (liberar un espacio) y reglas 1 y 2 (los cruces que dejan de serlo); [ADR-203](ADR-203-acompanamiento-de-mercadeo.md) regla 2 (cómo se cuentan las tres primeras publicaciones y quién recibe aviso); [ADR-198](ADR-198-el-aval-de-postulacion-a-una-mesa.md) reglas 2 y 3 (la postulación que nadie decidió en su semestre)
- Relacionadas: ADR-195, ADR-197, ADR-202, ADR-204

## Contexto

La revisión del 20 de noviembre de 2026 de los tramos A3 a A9 encontró que un espacio aprobado no se podía liberar (hallazgo medio 4) y una serie de hallazgos bajos en los bordes de las reglas. El plan de correcciones de ese día fija el criterio de cada uno.

La mayoría son defectos y se corrigen sin regla nueva: el aviso del pedido de espacio va a la junta del término vigente, como ya manda la regla 2 de ADR-195; reenviar una reserva cancelada responde que está cancelada; los archivos de un contrato que no se guardó se borran del bucket; el expediente de A3 a A5 enseña quién decidió, como promete la regla 1 de ADR-195; y la vista previa del roster ve la condición con la que vuelve de licencia quien salió en su primer semestre.

Lo que sigue sí cambia o precisa reglas aceptadas.

## Decisión

1. **Liberar un espacio.** Quien pidió el espacio, con su designación de Logística vigente en ese ámbito, puede retirar una solicitud pendiente y cancelar una aprobada mientras la franja no haya terminado. Quien decide por la VP Administrativa (la titular o la Presidencia supliendo, por la regla 2 de ADR-195) puede revocar una aprobada, con motivo obligatorio. ADMIN no retira, no cancela ni revoca por nadie.
   - La franja queda libre para otra aprobación.
   - Se conserva la historia: la decisión que tuviera la solicitud y, aparte, quién la liberó, cómo (retirada, cancelada o revocada), cuándo, el cargo con que se revocó y el motivo.
   - La otra parte recibe aviso: quien decide, si quien pidió retira o cancela; quien pidió, si se revoca.
   - Repetir la acción no cambia nada. Una solicitud retirada ya no se decide.
   - Revocar no exige que la franja siga abierta; el plan no le fija plazo. Queda por confirmar con la VP Administrativa.
2. **Cruces que dejan de serlo.** Si una de las dos actividades se cancela o cambia de hora y ya no se cruzan, el cruce pendiente se cierra solo: sale de la Mesa y avisa a quien lo reportó y a las direcciones de las dos actividades. La casa no cierra un cruce que sigue en pie.
   - Las direcciones de una actividad son los cargos de dirección del comité o la mesa de la edición del macroevento. Una reunión de la Junta no tiene dirección de comité: el aviso va a quien reportó el cruce.
   - Volver a reportar el mismo par de actividades con intervalos distintos reemplaza el pendiente con los intervalos y los intentos nuevos. No nace un duplicado.
   - La resolución avisa a quien reportó y a las direcciones de las dos actividades.
   - Una actividad sin hora de fin se compara con la misma regla del Calendario de la Operación: se cruza con lo que empieza a su misma hora o la contiene, sin importar cuál de las dos no tiene fin.
3. **Las tres primeras publicaciones de Mercadeo.** Se cuentan por persona y por comité en el semestre, no por nombramiento: pasar de titular a codirección en el mismo comité no reinicia la cuenta. Registrar una de esas tres publicaciones avisa al CCM del semestre y a la dirección de Mercadeo responsable. Una observación del CCM avisa a la dirección de Mercadeo y al resto del CCM. Nadie recibe aviso de lo que hizo.
4. **Postulación vencida.** La postulación que nadie decidió antes de terminar su semestre se lee como vencida: Mi OE la muestra así, no aparece en la Mesa y no admite decisión. No hay tarea programada que la cambie; es la lectura con el semestre ya cerrado.

## Consecuencias

- La migración 0090, solo aditiva, agrega a `space_booking` el enum `space_booking_release` y las columnas de la liberación. El estado de la decisión no cambia: una solicitud aprobada y después cancelada sigue diciendo quién la aprobó.
- Las ocasiones vuelven a mirar sus cruces en la misma transacción en que cambian de hora o se cancelan. Las reuniones de la Junta, que viven en `people`, emiten `board-calendar.changed` cuando cambian de hora o se quitan, desde la casa o desde Google, y `participation` vuelve a mirar sus cruces.
- Un cruce cerrado solo queda resuelto sin persona ni cargo: Mi OE lo muestra como cerrado porque las actividades ya no se cruzan.
- Las reglas viejas conservan su texto. Al aceptar esta ADR, ADR-198, ADR-203 y ADR-205 pasan a «enmendada por ADR-206».
