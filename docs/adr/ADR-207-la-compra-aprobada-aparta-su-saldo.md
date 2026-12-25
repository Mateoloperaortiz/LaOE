# ADR-207: La compra aprobada aparta su saldo y se puede anular

- Estado: Propuesta
- Fecha: 2026-11-20
- Enmienda: [ADR-200](ADR-200-aval-de-cada-compra.md) regla 3 (con qué disponible se comprueba la compra y su pago) y [ADR-059](ADR-059-presupuesto-del-comite.md) regla 3 (la fórmula del disponible)
- Relacionadas: ADR-195, ADR-199, ADR-206

## Contexto

Desde [ADR-200](ADR-200-aval-de-cada-compra.md) cada compra pasa por el aval de la VP Financiera antes del pago, y el cargo al rubro se hace una sola vez, cuando el comité registra el pago. El disponible solo descontaba los gastos y los traslados ya registrados. La revisión del 20 de noviembre de 2026 (hallazgo medio 1) mostró lo que eso deja pasar: con $1.000 en un rubro, la VP aprueba dos compras de $600; el comité paga la primera y la segunda rebota cuando la plata ya se gastó con el proveedor. Tampoco había cómo anular una compra aprobada, ni cómo retirar una solicitud pendiente.

Mateo decidió el 20 de noviembre de 2026, al responder «sí a todas» a las recomendaciones de la revisión, que aprobar aparta el saldo hasta el pago y que la compra aprobada se puede anular. Esta ADR escribe esa decisión con el criterio del plan de correcciones de ese día.

## Decisión

1. **Comprometido.** Toda compra aprobada, sin pago y sin anular, aparta su monto en su rubro. El disponible de un rubro es lo asignado (con la sanción de la regla 12 de ADR-060, si la hay), más los traslados recibidos, menos los salientes, menos los gastos y menos lo comprometido. Una solicitud pendiente no aparta nada, igual que la reasignación pendiente ([ADR-199](ADR-199-los-avales-de-la-vp-financiera.md) regla 1).
   - El disponible neto rige al pedir otra compra, al aprobarla, al pedir y al aprobar una reasignación que saca plata de ese rubro, y al registrar un pago.
2. **Al aprobar** una compra se vuelve a comprobar el disponible con lo comprometido, con el presupuesto tomado. Si no alcanza, quien decide no puede aprobarla y el mensaje dice cuánto queda en el rubro (T-2196); sí puede rechazarla con motivo.
3. **Al pagar**, lo que apartó esa misma compra no cuenta contra ella. Lo demás de la regla 3 de ADR-200 no cambia: presupuesto abierto, presolicitud del mes del pago, aval de evento cuando lo hay, un solo cargo por el monto y el concepto aprobados, y la fecha del pago entre el día de la aprobación y el del registro. Al registrarse el pago, la compra deja de estar comprometida y pasa a gastada.
4. **Anular.** La compra se anula de tres maneras, y siempre con motivo:
   - **Retirar.** El comité, con su capacidad de Finanzas ([ADR-058](ADR-058-direccion-del-comite-por-areas.md)), retira una solicitud pendiente. Sale de la Mesa y de Avales, y ya no se decide.
   - **Desistir.** El comité, con la misma capacidad, desiste de una compra aprobada sin pago.
   - **Anular.** Quien decide por la VP Financiera (la titular o la Presidencia supliendo, por la regla 2 de [ADR-195](ADR-195-los-avales-de-la-junta.md)) anula una compra aprobada sin pago desde Avales. ADMIN no anula por la junta: ve la compra y la pantalla le dice que lo decide la VP Financiera.
   - Una compra pagada no se anula. Una compra anulada no se paga.
   - Anular libera lo apartado. La decisión de la VP se conserva tal como quedó y, aparte, se guarda cómo se anuló (retirada, desistida o anulada), quién, cuándo, el cargo con que se anuló cuando lo hizo quien decide, y el motivo. Entra a la auditoría como `budget-approval.cancelled`.
   - La otra parte recibe aviso: quien decide por la VP, si el comité retira o desiste; quien pidió la compra, si la anula quien decide.
   - Repetir la acción no cambia nada: el comité que vuelve a retirar o a desistir, o quien decide que vuelve a anular con el mismo motivo, no escribe otra vez ni avisa otra vez.
5. **Pantallas.** El presupuesto, en su detalle y en Finanzas del comité, muestra por rubro lo comprometido y el disponible ya neto, y lo suma en los totales. El historial de avales financieros enseña la anulación con quién, cargo, fecha y motivo. Finanzas del comité ofrece retirar la solicitud pendiente y desistir de la aprobada sin pago. Avales lista las compras aprobadas sin pago entre las decididas y, a quien decide por la VP, le ofrece anularlas.

## Consecuencias

- La migración 0091, solo aditiva, agrega a `budget_approval` el enum `budget_approval_cancellation` (`WITHDRAWN`, `CANCELLED`, `REVOKED`) y las columnas de la anulación, con restricciones que la atan a una compra sin pago y a su estado: retirada solo si está pendiente, desistida o anulada solo si está aprobada, y el cargo solo en la anulación de quien decide. El estado de la decisión no cambia: una compra aprobada y después anulada sigue diciendo quién la aprobó.
- Las compras ya aprobadas y sin pago pasan a apartar su saldo desde que esta regla corre. Producción no tiene todavía avales financieros.
- `tests/integration/finance.test.ts` fijaba la conducta vieja: las dos compras de $600 se aprobaban y el segundo pago rebotaba. Ahora la segunda aprobación recibe el error con lo que queda ($400) y el pago de la primera entra.
- **Por confirmar con la VP Financiera y Mateo:**
  - ADMIN conserva las capacidades de comité de ADR-058 y, como hoy pide y paga una compra desde Finanzas de cualquier comité, también puede retirarla o desistir de ella ahí. Es un acto del comité, no de la junta, pero si la OE quiere que solo la dirección financiera del comité lo haga, hace falta una regla nueva.
  - Retirar, desistir y anular no exigen que el presupuesto siga abierto ni tienen otro plazo que el pago. El plan no les fijó uno.
- Al aceptar esta ADR, ADR-200 y ADR-059 pasan a «enmendada por ADR-207»; su texto se conserva.
