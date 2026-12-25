# ADR-216. Diseño exclusivo de iPad y tabletas Android

- Estado aceptada el 2026-11-22 (enmendada por ADR-217).
- Enmienda la condición de entrada al diseño de la [ADR-214](ADR-214-mi-oe-de-escritorio-en-tabletas.md). Aplica también a las pantallas de la [ADR-215](ADR-215-agenda-y-operacion-en-tabletas.md).

## Contexto

En un teléfono, una ventana ancha puede aparecer al girar el dispositivo. El miembro espera seguir usando la navegación inferior y la ficha móvil del partido. En una tableta, cambiar de orientación o dividir la ventana debe adaptar el contenido al espacio que queda.

## Decisión

La app nativa usa el tipo de dispositivo que entrega Expo Device en iOS y Android. Si el sistema lo clasifica como tableta, la ventana puede adoptar la barra superior y las composiciones de escritorio según el ancho, el alto y el tamaño de letra. Agenda conserva la actividad seleccionada incluso en su composición compacta de tableta. En los teléfonos y cuando el tipo de aparato es desconocido se presenta la interfaz móvil.

Las pantallas que tienen una composición específica para tableta se eligen en el cliente. Los formularios, los permisos y los datos de la casa siguen compartidos.

## Consecuencias

La postura del equipo controla cómo cabe el contenido. La clasificación del dispositivo controla qué familia de pantallas se puede mostrar. Las pruebas incluyen un teléfono con dimensiones de ventana iguales a las de una tableta y una tableta con la ventana reducida.

## Enmienda

Desde el 2026-11-22, el diseño de tableta alcanza también las rutas secundarias, las hojas, el acceso y los juegos. Una ventana estrecha en una tableta conserva esa familia de pantallas con una composición compacta. [ADR-217](ADR-217-todas-las-pantallas-de-tableta.md).
