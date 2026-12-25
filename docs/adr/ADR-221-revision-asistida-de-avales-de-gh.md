# ADR-221: Revisión asistida de avales de GH

- Estado: Propuesta
- Fecha: 2026-12-16
- Relacionadas: [ADR-195](ADR-195-los-avales-de-la-junta.md), [ADR-196](ADR-196-las-faltas-pasan-por-la-vp-de-gestion-humana.md), [ADR-198](ADR-198-el-aval-de-postulacion-a-una-mesa.md), [ADR-209](ADR-209-reportar-como-activo-no-exime-del-aval.md).

## Contexto

La propuesta de la Vicepresidencia de Gestión Humana para 2027, página 11, pide una segunda lectura de los avales en Claude. Mateo confirmó que GH ingresa su rúbrica y toma la decisión final. La OE aún debe aportar los criterios y acordar los plazos. No se presume un compromiso de respuesta en un día hábil.

## Decisión

1. En **Operación → Avales**, la revisión está disponible en el detalle de una falta o una postulación pendiente para quien decide por la VP de GH. La autorización se comprueba en el servidor por cargo vigente, incluida la suplencia de Presidencia. El permiso técnico ADMIN por sí solo no permite leer ni editar la rúbrica.
2. GH escribe reglas generales que se puedan compartir, una por línea. La tabla `gh_review_rubric` de `people` mantiene una rúbrica independiente por tipo de aval, sin valores iniciales. La edición controla la revisión para evitar sobrescrituras concurrentes. La auditoría transaccional registra el tipo, la autoridad, la versión y la cantidad de criterios. Los textos de la rúbrica quedan fuera del registro de auditoría.
3. La lista de comprobación se puede usar sin IA. GH indica el respaldo de cada criterio. La consulta opcional combina esas selecciones, los criterios y una lista cerrada de campos presentes o ausentes. De la falta se indica si hay comité, causa, fecha y referencia. De la postulación se indica si hay comité, semestre y cargo. No se copian sus valores, personas, identificadores, comentarios, expedientes ni archivos. Se filtran patrones de datos sensibles al guardar la rúbrica. El filtro no reconoce toda información identificable. GH debe revisar la consulta completa y confirmar que puede compartirla antes de usar el botón de copia.
4. La casa no conecta con servicios de IA. GH puede descargar la [skill](../../public/skills/revisar-aval-gh/SKILL.md) o pegar la consulta autónoma en una conversación nueva de Claude según lo que autorice la OE. El asistente externo solo puede razonar sobre lo que recibe. No verifica el contenido del expediente.
5. La respuesta se pega en la misma ficha. Un código aleatorio de un solo borrador evita mezclar consultas, sin acreditar origen ni autenticidad. La interfaz comprueba el formato y muestra el resumen, la recomendación y el fundamento como texto. Si falta respaldo, la skill permite pedir aclaraciones. Al cambiar la evidencia se descarta la respuesta. No se conserva ni se incorpora al motivo, al expediente o al historial.
6. El formulario habitual mantiene la decisión humana y sus controles aunque se omita toda la revisión. La IA no puede elegir, enviar ni bloquear una decisión, ni cambiar los requisitos de postulación o los efectos de una falta.

## Comprobación con datos ficticios

1. Abrir una falta pendiente como VP de GH. Para un ensayo aislado, usar una regla de prueba que pida una referencia. Marcar que falta información y revisar que el paquete solo indica la presencia o ausencia del campo y la regla general.
2. Preparar la consulta y pegarla en una conversación nueva con la skill. Comprobar que si no hay respaldo se pide aclarar. Pegar la respuesta en la ficha y verificar que el motivo siga vacío y la falta pendiente.
3. Cambiar una selección, generar otra consulta y pegar la primera respuesta. Debe pedirse la correspondiente al código actual. Comprobar que la postulación tiene su propia rúbrica y que ADMIN sin cargo no accede a la revisión.
