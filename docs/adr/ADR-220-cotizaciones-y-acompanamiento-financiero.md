# ADR-220. Cotizaciones por evento y acompañamiento financiero

- Estado propuesto, 16 de diciembre de 2026.
- Relacionadas con [ADR-059](ADR-059-presupuesto-del-comite.md), [ADR-195](ADR-195-los-avales-de-la-junta.md), [ADR-200](ADR-200-aval-de-cada-compra.md) y [ADR-201](ADR-201-respaldos-y-firma-de-contratos.md).

## Contexto

El plan de trabajo de la VP Financiera para 2027 (páginas 7 a 11) propone guardar en Teams las cotizaciones de cada comité por evento y rubro, repasarlas con su acompañante del CAF y recopilar experiencias con proveedores. Los expedientes de compra y contrato ya tienen responsables y reglas propias.

## Decisión

1. En `/admin/cotizaciones`, Finanzas del comité registra cada propuesta con proveedor, concepto, valor en pesos y enlace al archivo. La capacidad `FINANCE` mantiene el alcance de la dirección, el liderazgo técnico y ADMIN. La solicitud de aval identifica el evento. Puede estar pendiente o devuelta, pues el repaso es previo. Debe corresponder al comité y al año del presupuesto abierto del rubro, coincidir con ese presupuesto si ya trae uno y no estar rechazada. La fecha para el repaso es una sugerencia de 21 días civiles antes del evento.
2. Quien ejerce la VP Financiera, con la suplencia vigente de la ADR-195, asigna una persona del CAF a cada comité por semestre y puede cambiar o retirar la asignación. Solo una pertenencia viva y operativa al CAF del semestre permite ver y revisar las cotizaciones asignadas. La VP tiene acceso transversal. ADMIN por sí solo no puede hacer la revisión del CAF ni la de la VP. Los permisos técnicos se obtienen de la sesión en cada acción. El dominio comprueba los cargos y la pertenencia al CAF al leer y dentro de la transacción al escribir.
3. El CAF asignado y la VP revisan de forma independiente. Cada persona registra un resultado y una observación por versión. Quien envió esa versión no la revisa y una persona no puede ocupar los dos lugares. Una solicitud de ajustes destaca el caso para el comité. La marca de revisión completa requiere dos revisiones sin ajustes. Al corregir, se conserva el historial y la nueva versión vuelve a revisión. Las versiones guardan el título y la fecha del evento del momento del envío.
4. La cotización no reserva saldo, no inicia una compra y no cambia la solicitud de aval del evento. El aval de cada compra, la firma y los requisitos del pago siguen sus propias reglas. La guía de proveedores es orientativa.
5. Los archivos siguen en Teams o SharePoint. La casa acepta enlaces HTTPS de archivo con hosts y rutas delimitados. Los valida al guardar y al mostrar. El navegador los abre en una pestaña aislada, sin indicar la dirección de origen. El servidor no descarga el archivo, no comprueba los permisos de Microsoft ni garantiza que un enlace externo conserve su contenido. Cada comité debe compartirlo solo con las personas autorizadas. La auditoría registra identificadores, versión y resultado, sin duplicar enlaces ni texto libre.
6. El CAF y la VP registran experiencias fechadas de entrega, calidad, atención o relación calidad y precio, también de años anteriores. Se consultan por proveedor y servicio desde la misma pantalla o desde una propuesta concreta. Finanzas de otros comités puede leer la orientación, sin ver la cotización, el soporte privado ni el autor de la nota. La interfaz pide omitir datos personales, montos y enlaces privados. El sistema normaliza espacios, mayúsculas y acentos para buscar. Una coincidencia de nombre no acredita identidad jurídica.

## Consecuencias

Las tablas `finance_companion`, `finance_quote`, `finance_quote_review` y `finance_supplier_note` viven en Finanzas. Este módulo usa la consulta pública de pertenencia al CAF de Permanencia. La migración aditiva deja vacías las tablas y las asignaciones iniciales quedan a cargo de la VP. Las revisiones se consultan dentro de la casa. No se envían mensajes a WhatsApp o Teams, ni se importan archivos o datos históricos desde Microsoft.
