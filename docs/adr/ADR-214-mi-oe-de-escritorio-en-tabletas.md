# ADR-214. Mi OE de escritorio en tabletas

- Estado aceptada el 2026-11-22 (enmendada por ADR-216).
- Enmienda la navegación en tabletas de la [ADR-211](ADR-211-mi-oe-en-telefonos-y-tabletas.md).
- Relacionadas con la composición de Mi OE están las ADR-158, 160, 163 y 184.

## Contexto

Mateo pidió que Mi OE en iPad y en tabletas Android se vea como la versión de escritorio de la casa. La web coloca los destinos en una barra superior y centra el contenido. En Asistencia acota el ancho de lectura. En Juegos aprovecha el espacio para el destacado y las tarjetas. Una barra lateral permanente ocupaba parte de ese espacio y cambiaba la posición de los controles.

## Decisión

La ventana de la aplicación adopta la composición de escritorio a partir de 720 puntos de ancho y 500 de alto. La barra superior reúne la marca, los destinos de la cuenta y el cambio de tema. La cuenta de miembro ve Hoy, Agenda, Asistencia, Juegos y Yo. La cuenta de egresado ve Red, Oportunidades, Padrinos y Tú. Operación aparece cuando el servidor confirma que esa cuenta tiene acceso. En una ventana más pequeña, incluso al dividir una tableta, se usa la barra inferior.

El área de contenido tiene un ancho máximo de 1152 puntos. Hoy, Agenda, Juegos, Yo, Asistencia, Carnet, Egresados, Personas y Fotos siguen la composición de sus páginas web. Los directorios distribuyen las fichas según el espacio y muestran los filtros en la página. La galería conserva las proporciones de las fotos y carga las filas del álbum al desplazarse. Los datos salen de las lecturas y comandos móviles de la casa. El cliente dibuja los gráficos, los controles y el código QR con los componentes nativos.

A partir de 1080 puntos de ancho y con la escala de letra hasta 1,35 inclusive se conserva el contexto en tres recorridos. Asistencia acompaña al carnet. Hoy acompaña al pronóstico y al registro de asistencia para mostrar el saldo después de la acción. Las demás fichas ocupan el área principal. La escala de letra mayor reserva todo el ancho para la ficha.

## Comprobación

Las pruebas de `tabletLayout.ts` cubren los límites de ventana, escala de letra y selección de panel. La comparación visual usa cuentas de prueba de miembro y egresado en el escritorio web, el simulador de iPad y el emulador de tableta Android. Incluye la lectura del QR del carnet y la navegación entre pestañas en ambas orientaciones.

## Enmienda del 2026-11-22

La [ADR-216](ADR-216-diseno-exclusivo-de-tableta.md) incorpora el tipo de dispositivo a la condición de entrada a la composición de escritorio.
