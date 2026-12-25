# ADR-224. Un solo lugar para cada cosa: las reglas que deja la limpieza general del código

- Estado: Propuesta
- Fecha: 2026-12-25
- Relacionadas: ADR-080, ADR-082, ADR-083, ADR-109, ADR-125, ADR-126
- Enmienda: ADR-082 (qué hay en el kit de las server actions), ADR-083 (regla 7: dónde vive lo que comparten varias pantallas), ADR-119 (regla 7: las cinco lecturas del día de los juegos toman su disponibilidad de una sola función), ADR-127 (regla 12: `assertLeader` ya no existe), ADR-122 y ADR-184 (nombres de los guards de sesión)

## Contexto

Mateo pidió el 25 de diciembre de 2026 un repaso por toda la aplicación para quitar el código de relleno y refactorizar lo que hiciera falta. Se hizo sobre la rama `feat/rediseno` con lo que tenía sin commitear (ADR-211 a ADR-223 y la app móvil), sin cambiar lo que la aplicación hace.

Medido antes de empezar, en `src`: 377 funciones de más de 80 líneas, 326 con complejidad ciclomática mayor a 15, 94 bloques copiados letra por letra y 800 exportaciones que nadie importaba. En las pruebas había 107 bloques copiados. Un comentario de cada tres contaba de qué decisión o de qué ciclo salió el código.

Tres cosas no se veían leyendo un archivo suelto:

- **El mismo paso estaba escrito en cada pantalla.** Leer un formulario, volver con el error, armar el actor con su IP, encontrar una fila o fallar, contar y paginar, pintar una tabla o un panel: cada `actions.ts` y cada `page.tsx` traía su versión, con diferencias que nadie había decidido.
- **La web y la app móvil calculaban lo mismo dos veces.** Las lecturas que juntan varios módulos (la permanencia, el campo, los pendientes, los puntos) vivían en la carpeta de una pantalla web y la API móvil las repetía o las importaba de ahí.
- **El compilador de React se saltaba en silencio los componentes más pesados.** No sabe compilar un `try` con `finally` y, cuando encuentra uno, deja sin optimizar la función entera. Les pasaba, entre otros, a los cinco juegos, las solicitudes, la consola de entregas y la paleta de comandos.

## Decisión

1. **Cada paso compartido tiene un solo lugar.** La tabla «Dónde va cada pieza compartida» de [docs/01-arquitectura.md](../01-arquitectura.md) dice cuál. Vale también para lo chico: un comando que abre su transacción es `asCommand` (`src/db/tx.ts`), un conteo es `countOf` (`src/db/rows.ts`), y el día de una hora, su último instante y la suma de días salen de `src/shared/lib/dates-pure.ts`. Antes de escribir un ayudante se mira ahí. Lo común no importa de la carpeta de una pantalla: lo impide la regla `lo-comun-no-entra-a-pantallas` de `.dependency-cruiser.cjs`.
2. **Lo que leen la web y la app móvil sale de la misma función.** Si junta varios módulos, vive en `src/app/_reads/`; si es una etiqueta o un cálculo sin JSX, en `src/app/_lib/`. Cada una lo dibuja a su manera. Esto enmienda la regla 7 de la ADR-083, que solo contemplaba `_lib` y `_ui`.
3. **Los guards dicen lo que hacen.** `requireActor`, `requireMemberActor` y `requireAdminActor` exigen la sesión y el papel, o redirigen. `getActor` solo lee. Antes se llamaban `getMemberActor` y `requireAdminForAction`, y el segundo también se usaba en páginas.
4. **Un componente no lleva `try … finally` adentro.** Va en una función o un hook aparte, y así el compilador de React optimiza el componente.
5. **Una función larga se parte por lo que decide, no por líneas.** Una pantalla queda como una lista de secciones y cada sección lee lo suyo. En un comando, lo puro se separa de lo que escribe, y la transacción y los candados se quedan a la vista en su orden. Lo que ya es profundo (permanencia, saneador de errores, importación de fotos) no se parte.
6. **Un archivo se llama como lo que exporta, en inglés.** También los valores internos de los componentes comunes. Los textos, las direcciones, los nombres de los campos de un formulario y las piezas de marca siguen en español.
7. **Un comentario dice lo que el código no puede decir**: una trampa, un invariante, un orden de candados, por qué no se hizo lo obvio. No traduce el nombre de abajo ni cuenta de dónde salió; para eso están el commit y la ADR.
8. **Una prueba tiene que caer cuando se rompe lo que dice cuidar.** Se comprueba dañando el código a propósito. Una espera negativa («no aparece», «no se envió») va con una positiva que demuestre que la prueba llegó hasta ahí.
9. **El linter falla también con avisos.** `biome.json` suma 18 reglas y `npm run lint` corre con `--error-on-warnings`: un aviso que nadie está obligado a mirar termina en cientos.

## Lo que sí cambió, aunque casi nadie lo vea

La limpieza se comprobó comparando la aplicación de antes con la de ahora: las dos versiones contestaron los mismos pedidos sobre la misma base. Fueron 8.820 pedidos de lectura con doce papeles, 23.655 llamadas a las acciones y a la API con lo que cada una escribió, 4.082 estados de los componentes de la app móvil y 1.296 pares de fotos en celular y escritorio, claro y oscuro. También corrieron las pruebas de navegador originales contra el código nuevo: pasan 371 y fallan las mismas 17 que ya fallaban, y lo que escribieron en la base coincide fila por fila, salvo los códigos al azar. De las unitarias y de integración originales pasan 3.745; las demás llaman funciones que cambiaron de nombre o de forma, y su versión al día pasa.

Estos arreglos son a propósito, cada uno en su commit `fix(…)`:

- **App móvil.** El rechazo tardío de una sesión vieja ya no saca a nadie de un juego.
- **Foco del teclado.** Bajo 1.280 px, al cerrar una ficha de Faltas, Avales o Inventario el foco vuelve a la fila que la abrió. Al guardar una celda del admin vuelve al lápiz. En el podio de los comités se ve.
- **Inventario.** Cancelar una reserva desde la web también refresca la mesa de la Operación. La cámara del lector se apaga si se detiene mientras abría. Un día imposible en `/admin/inventario/prestamos?desde=…` empieza en hoy en vez de fallar o correrse.
- **The Games.** Un nombre de equipo con `$` se imprime tal cual en las tarjetas de códigos.
- **Evidencias.** Cada miniatura libera su propia dirección temporal.
- **Preparación de fotos de la galería** (`scripts/`). Si una falla, espera a las que ya empezaron antes de salir, y un bloqueo dañado dice «El bloqueo no es válido».
- **Resultados de una encuesta.** Sobraba un espacio: « 2: 0» ahora es «2: 0».

Y quedaron estas diferencias, todas fuera del uso normal:

- Un egresado que envía a mano una acción del admin va directo a `/app/egresados`; antes pasaba por `/admin`.
- Una casilla del admin cuenta como marcada solo con `on`, que es lo que manda el navegador; antes valía cualquier texto.
- Los textos internos para «la escritura no devolvió su fila», que no se alcanzan, ahora son uno, y los mensajes internos de validación cambian para valores armados a mano.
- Tres tablas de gamificación marcan sus encabezados con `scope="col"`, que ayuda a un lector de pantalla.
- Un espacio en un parámetro de vuelta viaja como `+` y no como `%20`; en dos vueltas `error` va después de `grupo` o `booster`; el ancla del empalme va codificada.
- Un parámetro repetido en la dirección de Avales y Faltas toma el primero, como en el resto de la aplicación.
- Los comandos que piden el actor con contexto leen la IP antes de validar la entrada, y Avales con un tipo desconocido vuelve a la lista sin mirar el id.
- En un reto presencial aprobado de una vez, quién lo decidió y cuándo se guarda al conceder el premio y no al crear la participación, en la misma transacción.
- La vista previa que guarda una importación del roster ya no repite el cargo principal al lado de la lista de cargos. Las que se guardaron antes se siguen leyendo.
- Dos pedidos de credenciales a Google al mismo tiempo comparten una sola consulta.
- La app móvil que manda una invitación de encuesta imposible junto a un código válido recibe «No encontramos esta encuesta» (T-1101).
- Una barra al final de la dirección del sitio (`APP_URL`) ya no se duplica en los enlaces.
- La respuesta de Google al pedir una credencial también valida cuánto dura.
- Un tipo de origen desconocido en una reserva de espacio guardada ya no tumba la página.
- Tres respuestas internas que mandaban un dato que nadie leía (`sent`, `closed` y `at`) ya no lo mandan.
- En Chromium 148 o anterior, cancelar el selector de archivos del importador de miembros borra el error que estaba a la vista.

## Consecuencias

- En `src` quedan 86 funciones de más de 80 líneas, 27 con complejidad mayor a 15, 7 bloques copiados letra por letra y 89 exportaciones sin quien las importe. En las pruebas quedan 3 bloques copiados. La tabla completa está en [la libreta de deuda](../20-deuda-tecnica.md).
- Hay más archivos, de 1.237 a 1.678, y menos código en `src`, de 167.413 a 162.796 líneas sin contar comentarios ni blancos. La app móvil creció de 13.372 a 14.473 líneas al partir sus pantallas.
- Las pruebas que vigilan el código leyendo su texto (`label-fallbacks`, `enum-label-pairs`, `module-public-interface`, `copy-callers` y las demás) apuntan a los archivos nuevos.
- El navegador baja en promedio un 3,4 % más de JavaScript, unos 6 KB comprimidos, por ruta. Con el compilador de React apagado la diferencia es de 2,2 %: el resto es lo que agrega al optimizar 291 funciones, cuando antes eran 118. De lo demás, unos 2 KB son los textos que ahora leen los componentes en vez de recibirlos, y están en todas las rutas. El HTML pesa lo mismo.
- Las ADR anteriores nombran archivos que cambiaron de lugar. No se editan: `git log --follow` lleva del nombre viejo al nuevo.
- Traer esta rama obliga a resolver a mano lo que otra rama haya tocado de los mismos archivos. Conviene mezclarla antes de empezar trabajo nuevo.
