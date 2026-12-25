# Marca: la línea gráfica de la OE en la web

Fuente: **Manual de marca de la Organización Estudiantil, versión Canva** (`Línea Gráfica OE.pdf`, 19 páginas, 10 secciones: nuestra historia, identidad, tono de voz, usos del logotipo, paleta de colores, tipografías, elementos gráficos y texturas, uso de imágenes, inspo y orden del feed). El manual está pensado para redes sociales y piezas impresas; este documento lo traduce a reglas para la interfaz. Donde la web necesita algo que el manual no cubre (botones, formularios, tablas, modo oscuro) se dice que es una **extensión** y se diseña para no contradecirlo.

## 1. Identidad y voz

- Historia desde **1987**; el grupo estudiantil más grande de EAFIT; áreas de mercadeo, gestión humana, finanzas, logística y publicidad; macroeventos **Días EAFIT, Inventiva, EnFemenino y Subsidios-OE**.
- Misión: impulsar el liderazgo y la formación integral de la comunidad estudiantil a través de la organización y ejecución de eventos. Visión: ser el grupo estudiantil más destacado por formar líderes íntegros y transformar la experiencia universitaria.
- **Tono:** "en la OE lo hacemos por vos" (cita del manual; el eslogan se conserva tal cual). Cercano y "parchado", lenguaje cotidiano y relajado. En la interfaz: tuteo paisa sutil siempre ("Entra a Mi OE", "Registra tu asistencia", "¿Quieres unirte?"), frases cortas, cero jerga administrativa en lo que ve un miembro. Desde [ADR-086](adr/ADR-086-copy-paisa-y-parchado.md), con un toque paisa sutil en saludos, éxitos y estados vacíos ("¡De una!", "Listo pues", "Qué nota"); desde [ADR-138](adr/ADR-138-tu-paisa-sutil-sin-acentuacion-argentina.md) el trato es «tú» colombiano y lo paisa va en ese léxico, sin acentuación rioplatense («entrá», «tenés», «inscribite»); nada de groserías, y los mensajes sensibles siguen serios.
- **Personalidad:** serviciales, fraternales, versátiles. El manual las muestra como barras de color escalonadas; en la web ese recurso se usa para listas destacadas.
- **Expresión de marca: ¡OE OE OE!** El manual la escribe en amarillo pálido, gigante, con efecto de volumen. En la web cierra confirmaciones, pantallas de éxito (puntos acreditados, alta completada) y estados vacíos; nunca en mensajes de error.
- Recurso del manual: **palabras clave resaltadas en color** dentro de un párrafo (naranja para fechas y nombres, amarillo para verbos, azul para áreas). Se usa en textos institucionales (La OE, cartelera), no en texto funcional ni en formularios.

## 2. Logotipo

El logotipo es un conjunto fijo: isotipo "OE" dentro de un doble anillo + "Organización Estudiantil" en dos líneas + regla horizontal + "UNIVERSIDAD EAFIT" en versalitas espaciadas. Se usa como unidad; no se recompone.

| Variante del manual | Cuándo | Dónde en la web |
| --- | --- | --- |
| Principal a color, vertical | Piezas donde el logo es protagonista | Pie de página, cabecera de La OE, carnet, PDF de exportes |
| Principal a color, horizontal | "Menos utilizado" según el manual | Barra de navegación en escritorio cuando el fondo es claro y neutro |
| Azul oscuro (vertical y horizontal) | Fondos claros | Navegación y pie en tema claro sobre paper, cream, sky |
| Blanco (vertical y horizontal) | Fondos oscuros | Navegación y pie en tema oscuro; carteles navy, azul y naranja |

Reglas del manual:

- Espacio libre alrededor del logo, a criterio del diseñador. En la web: mínimo la altura del isotipo por cada lado; nada lo toca ni lo cruza.
- No usar colores brillantes fuera de la gama neutra e institucional; no aplicar texturas al logo; no combinar colores dentro del logo. El logo principal a color conserva sus azules propios: no se recolorea con la paleta.
- No recomponer: el manual marca como incorrectos el isotipo con "Organización Estudiantil" sin "Universidad EAFIT", el nombre sin isotipo, el isotipo con solo "Universidad EAFIT" y cualquier apilado distinto.
- **Isotipo solo: uso condicionado.** No representa a la OE en una pieza, pero puede usarse como **elemento decorativo**; el propio manual lo pone gigante y a baja opacidad de fondo en la portada y en "Nuestra historia". En la web: fondos de carteles y cabeceras al 10–15 % de opacidad, tono sobre tono. Favicon e ícono de PWA usan el isotipo: aprobado el 2026-09-02 dentro del uso condicionado que permite el manual.

Archivos disponibles hoy en `LaOE/public/logos` (pasan al repositorio en la fase 0): `oe.svg` es el conjunto vertical completo como máscara monocroma (565 × 770), así que las variantes navy y blanca se obtienen pintándolo con el color del tema; los 27 logos de comités en `committees/` también son SVG monocromos (negro y blanco, sin texto ni imágenes incrustadas, 544 KB en total), listos para tintarse con la paleta. Un comité sin logo no inventa uno: usa el cartel tipográfico. Faltan el logo horizontal y el principal a color en SVG (ver [11-contenido-pendiente.md](11-contenido-pendiente.md)).

**Extensión para billeteras (2026-09-06, [ADR-040](adr/ADR-040-carnet-en-billeteras-fase-8.md)).** El isotipo paper se permite como `icon` y `logo` de Apple y como logo público de Google en `/wallet/google-logo.png` (1024 × 1024, isotipo al 70 % sobre navy), acompañado del nombre completo Organización Estudiantil EAFIT. Los fondos planos y las tipografías del sistema que impone cada billetera son excepciones de su formato; la web conserva sus reglas. Apple usa iconos 29/58/87 y logos 50/100/150 px desde el SVG versionado. Badges oficiales en español, sin redibujar, recolorear ni deformar; el `alt` coincide con el texto del arte.

## 3. Color

Significado según el manual: **amarillo = diversidad** de voces y perspectivas; **naranja = fraternidad**, energía y vitalidad; **azul = servicio** y colaboración.

Principales:

| Token | HEX | Nombre | Uso en la web |
| --- | --- | --- | --- |
| `--oe-navy` | `#001F3E` | Azul oscuro | Títulos, texto sobre colores cálidos, fondo del tema oscuro, logo navy |
| `--oe-blue` | `#94B6F0` | Azul | Acento principal, barras tras títulos, carteles, enlaces sobre navy |
| `--oe-sky` | `#D4DFF0` | Azul claro | Fondo de tarjetas, barras suaves, filas alternas |
| `--oe-yellow` | `#FFD84B` | Amarillo | Acento cálido, insignias, carteles, resaltados, títulos sobre navy |
| `--oe-orange` | `#FF881B` | Naranja | Llamados a la acción, barras de énfasis, carteles |
| `--oe-paper` | `#F6F6F6` | Blanco suave | Fondo base del tema claro |

Complementarios:

| Token | HEX | Nombre | Uso en la web |
| --- | --- | --- | --- |
| `--oe-yellow-soft` | `#FFE279` | Amarillo suave | Fondos de aviso, barras secundarias, "¡OE OE OE!" |
| `--oe-orange-soft` | `#EBA15E` | Naranja suave | Hover del naranja, franjas, contornos de recortes |
| `--oe-blue-soft` | `#B2C6E8` | Azul suave | Bordes, elementos decorativos, barras |
| `--oe-cream` | `#F6F8ED` | Crema | Fondo alterno de secciones |
| `--oe-ink` | `#212121` | Gris oscuro | Texto de párrafo |

**Tintes.** El manual muestra cada color con dos tintes más claros (y un azul pizarra derivado del navy para barras). En la web los tintes se obtienen con opacidad del token (`70 %` y `40 %`) sobre el fondo, no con HEX nuevos; así la paleta sigue siendo de once colores.

**Combinaciones de texto permitidas** (el manual prohíbe explícitamente blanco sobre amarillo y amarillo sobre blanco por legibilidad):

| Fondo | Texto de párrafo | Texto grande y títulos |
| --- | --- | --- |
| paper, cream, sky | ink, navy | navy, orange, blue |
| yellow, yellow-soft | navy, ink | navy |
| orange | navy | navy; paper solo en display grande, como hace el manual |
| blue | navy | navy; paper y yellow solo en display grande |
| navy | paper | paper, yellow, blue |

Prohibido: paper sobre yellow; yellow sobre paper; texto de párrafo en paper sobre orange o blue (no alcanza contraste AA). Los acentos suaves nunca llevan texto pequeño.

**Tema oscuro (extensión).** Fondo navy con textura, texto paper, títulos paper o yellow, acentos blue y yellow; el naranja se reserva para llamados a la acción. Los carteles no cambian con el tema.

**Rotación de carteles.** Portadas sin foto y tarjetas de la cartelera rotan **azul, amarillo, naranja y navy** siguiendo el orden del feed (sección 8); dos tarjetas vecinas nunca comparten color.

> **Enmienda ([ADR-158](adr/ADR-158-la-marca-en-dos-capas.md)).** La capa funcional suma neutros y colores de estado: ver [Dos capas](#dos-capas-2026-11-08-adr-158).

## 4. Tipografía

| Rol | Familia del manual | Pesos del manual | Sustituto libre si no hay licencia |
| --- | --- | --- | --- |
| Títulos | **TT Bluescreens** (condensada, mayúsculas) | Black, Extrabold, Bold, Demibold | **Sofia Sans Extra Condensed** (OFL, variable de 100 a 900): pesos 700, 800 y 900 |
| Contenido | **NouvelR** (geométrica) | Bold, Semibold, Regular, Book, Light | **Plus Jakarta Sans** (OFL, variable de 200 a 800): pesos 400, 500, 600 y 700 |

Cómo las usa el manual y cómo se traslada:

- Títulos siempre en mayúsculas, condensados, muy grandes, a veces partidos en dos líneas con una palabra por línea ("USOS / DEL LOGO"). En la web: `h1` y `h2` en la familia de títulos, mayúsculas, interlineado 0,9 a 1,0; `h3` en adelante en la familia de contenido, semibold.
- Los números de sección ("01", "02") van en un peso ligero y muy grande de la familia de títulos. En la web se reutilizan como numerales de fase, de ranking y de pasos de un formulario.
- Etiquetas pequeñas en mayúsculas con espaciado amplio ("ORGANIZACIÓN ESTUDIANTIL · VERSIÓN CANVA"). En la web: `letter-spacing` de 0,12 em para eyebrows, chips y cabeceras de tabla.
- Cuerpo con interlineado amplio (1,5) y párrafos cortos; el manual no usa cursivas.
- Escala propuesta (extensión): display 64/56/40, títulos 32/24/20, cuerpo 16, notas 14, mínimo 12 solo en tablas.
- La OE no tiene licencia de TT Bluescreens ni de NouvelR (confirmado el 2026-09-02), así que la web usa los sustitutos. Se eligieron comparando ocho candidatas libres por rol contra los especímenes del manual: [fuentes-titulos.png](assets/fuentes-titulos.png) y [fuentes-contenido.png](assets/fuentes-contenido.png). Sofia Sans Extra Condensed es la única tan estrecha como TT Bluescreens que además trae minúsculas y toda la gama de pesos (Antonio se queda corto en peso, Oswald y Barlow son más anchas, Bebas Neue y Anton tienen un solo peso). Plus Jakarta Sans reproduce el ancho generoso y las formas redondas de NouvelR mejor que Manrope, Figtree o Sora.
- Las fuentes se sirven desde el mismo origen (`next/font` con archivos locales), nunca desde un CDN de terceros.
- Las imágenes para compartir (`opengraph-image`, [ADR-033](adr/ADR-033-contenido-y-medios-fase-1.md)) se generan con `next/og`, que solo acepta TTF, OTF o WOFF estáticos y no interpreta ejes variables. Por eso `src/shared/brand/fonts/og/` guarda dos instancias estáticas subseteadas a latín, Sofia Sans Extra Condensed 900 y Plus Jakarta Sans 600 (misma licencia OFL), generadas desde los WOFF2 del repositorio con `uv run --with fonttools --with brotli scripts/og-fonts.py`. Ese cartel replica el `Cartel` de la web con estilos en línea: fondo de la paleta con textura, título condensado en mayúsculas, eyebrow y el isotipo decorativo a baja opacidad.

> **Enmienda ([ADR-158](adr/ADR-158-la-marca-en-dos-capas.md)).** En la capa funcional, los títulos van en Plus Jakarta Sans y en tipo oración; la familia de títulos en mayúsculas queda para la capa de marca. Ver [Dos capas](#dos-capas-2026-11-08-adr-158).

## 5. Elementos gráficos

Propósito según el manual: **generar impacto y llamar la atención**. Catálogo que muestra el manual (colores siempre de la paleta):

| Elemento | Forma | Uso típico |
| --- | --- | --- |
| Estrella de diez puntas | Ráfaga irregular | Detrás de un recorte fotográfico o de una cifra |
| Destello de cuatro puntas | Estrella fina | Acento junto a un título o una insignia |
| Asterisco de ocho pétalos | Flor sólida en navy | Viñeta grande, separador |
| Barras diagonales | Dos paralelogramos | Énfasis en esquinas de carteles |
| Escalera de cuadros | Bloques ascendentes | Progreso, fondos de sección |
| Bloque de franjas | Rayas horizontales | Textura de acento, separador |
| Bucle simple y bucle doble | Trazo curvo con lazo | Detrás de títulos y fotos (ejemplo "Assessment") |
| Garabato en espiral | Trazo suelto | Portadas de sección |

Reglas: máximo uno o dos elementos por composición; nunca encima del logo ni del texto funcional; siempre en un color de la paleta; en la web se implementan como componentes SVG en línea con relleno por token, no como imágenes. Para el equipo de diseño, el manual da los códigos de búsqueda en Canva: `set:nAE-JpRjyM4`, `set:nAFoCtwGVOs` y el creador `Agensia`. Los elementos se redibujan en el repositorio como componentes SVG (son formas geométricas simples); no dependen de exportar nada desde Canva.

## 6. Texturas

El manual ordena **no usar fondos planos** y muestra dos texturas: **granito** (grano fino uniforme) y **papel** (superficie arrugada), "entre otras".

- Toda superficie grande (hero, carteles, fondos de sección, tema oscuro) lleva textura; los controles pequeños (botones, campos, chips) no.
- Granito en la web: ruido SVG (`feTurbulence`) al 6–10 % de opacidad mezclado con `mix-blend-mode`, sin imágenes pesadas.
- Papel en la web: una imagen de papel arrugado, en escala de grises, de menos de 80 KB, repetida y mezclada con el color del fondo; una sola para todo el sitio.
- La textura no cambia el contraste medido del texto: se valida el contraste sobre el color base.

## 7. Composición e imágenes

Lo que muestran los ejemplos del manual (Tote Bag, Assessment) y su panel de inspiración:

- **La misma pieza en cuatro fondos:** paper, azul, naranja y navy. Los textos cambian de color para mantener legibilidad. En la web, el `Cartel` implementa exactamente esas cuatro variantes.
- **Fotografías recortadas en blanco y negro** con un **contorno de color** (amarillo o naranja) y un elemento (estrella o bucle) detrás. Solo con fotos autorizadas; nunca fotos de miembros sin consentimiento.
- **Título gigante en la familia de títulos**, a veces con letras alternando dos colores de la paleta dentro de la misma palabra ("TO" en un color, "TE" en otro). Es un recurso de cartel, no de interfaz: se permite en portadas y OG images, no en encabezados de página.
- **Frase corta de apoyo** ("¡Aquí te explicamos!") y **logo horizontal pequeño** en una esquina.
- **Barras de color detrás de los títulos** que salen del borde de la página, **numerales de sección** enormes y **diseños partidos** (mitad navy, mitad color).
- Inspiración: carteles editoriales con tipografía condensada protagonista, duotonos azul y amarillo, collage y recortes, texturas de papel y grano.

## 8. Orden del feed

El manual propone cuatro patrones para distribuir los colores entre publicaciones vecinas, pensados para una cuadrícula fija de tres columnas. En la web la cuadrícula cambia de columnas según el ancho (una, dos o tres), así que la cartelera, las tarjetas de eventos y las portadas generadas usan una rotación determinista de cuatro colores por posición (azul, amarillo, naranja, navy; `feedVariant` en `src/shared/brand/feed.ts`): con ella dos tarjetas contiguas nunca repiten color en ninguno de los tres anchos. El patrón 1 queda como referencia para piezas de tres columnas fijas.

```text
Patrón 1          Patrón 2          Patrón 3          Patrón 4
AM  AZ  AM        AZ  AZ  BL        AZ  AO  BL        AM  AO  AM
AZ  AO  AZ        BL  NA  NA        AM  AZ  AO        AO  AM  AO
AM  AZ  AM        AO  AO  AM        NA  AM  AZ        NA  BL  NA
AZ  BL  AZ        AM  AZ  AZ        BL  NA  AM        BL  NA  BL
AM  AZ  AM        NA  NA  BL        AO  BL  NA        AM  AZ  AM
AZ  NA  AZ        BL  AO  AO        AZ  AO  BL        AZ  AM  AZ
AM  AZ  AM        AZ  AZ  AM        AM  AZ  AO        NA  AO  NA
AZ  AO  AZ        AM  AM  NA        NA  AM  AZ        AO  NA  AO
```

AM amarillo `#FFD84B` · AZ azul `#94B6F0` · AO azul oscuro `#001F3E` · NA naranja `#FF881B` · BL blanco suave `#F6F6F6`. El manual aclara que son posibilidades, no estructuras obligatorias.

## 9. Aplicación en la interfaz (extensión)

| Pieza | Regla |
| --- | --- |
| Fondo de página | Tema claro: paper con textura de granito; secciones alternas en cream o sky. Tema oscuro: navy con textura |
| Navegación | Logo horizontal navy sobre paper o blanco sobre navy; enlaces en la familia de contenido, semibold; el activo con barra azul debajo |
| Botón primario | Fondo navy, texto paper; hover con tinte del 85 % |
| Botón de acción cálida | Fondo naranja, texto navy; solo una por pantalla (check-in, dar de alta, publicar) |
| Botón secundario | Borde navy, texto navy, fondo transparente |
| Insignias y chips | Fondo de un color de la paleta con texto navy o paper según la tabla de combinaciones |
| Tarjetas | Fondo paper o sky, borde blue-soft, título en familia de títulos; portada con `Cartel` si no hay imagen |
| Tablas | Cabecera en versalitas espaciadas, filas alternas en sky al 40 % |
| Formularios | Campos con borde blue-soft, foco navy, error en naranja con texto navy; nunca amarillo para error |
| Estados vacíos y éxito | Ilustración con un elemento gráfico y cierre "¡OE OE OE!" |
| Numerales | Fase, puesto en ranking y pasos en el peso ligero de la familia de títulos |

Componentes de marca en `src/shared/brand/`:

| Componente | Qué hace |
| --- | --- |
| `Cartel` | Portada tipográfica en cuatro variantes (paper, azul, naranja, navy) con textura, título en familia de títulos, subtítulo opcional, logo de comité opcional e isotipo decorativo a baja opacidad |
| `Textura` | Capa de granito o papel con intensidad por tema |
| `BarraTitulo` | Barra de color detrás de un título, que sale del borde |
| `Numeral` | Número grande en el peso ligero de títulos |
| `Elemento` | Estrella, destello, asterisco, barras, escalera, franjas, bucle y espiral como SVG con relleno por token |
| `SelloOE` | Cierre "¡OE OE OE!" en amarillo suave con volumen |
| `Insignia` | Etiqueta pequeña con fondo de la paleta y texto legible |
| `Recorte` | Foto en blanco y negro con contorno de color, solo con consentimiento |

> **Enmienda ([ADR-158](adr/ADR-158-la-marca-en-dos-capas.md)).** En la capa funcional, los fondos y las acciones siguen [Dos capas](#dos-capas-2026-11-08-adr-158).

## 10. Accesibilidad y movimiento

- Contraste mínimo AA en todo texto; validado sobre el color base, no sobre la textura.
- Revisión de cada fase en 360, 768 y 1280 px, claro y oscuro, navegación por teclado y lector de pantalla básico.
- `prefers-reduced-motion` desactiva animaciones de carteles, confeti de puntos y el volumen animado de "¡OE OE OE!".
- Iconos con texto alternativo; el color nunca es el único portador de significado (una insignia de estado lleva texto).

## 11. Lista de revisión de marca

Antes de dar por lista una pantalla (aplicada el 2026-09-03 a las pantallas públicas de la fase 1: inicio, páginas fijas, cartelera y anuncio, eventos, evento y edición, comités y comité, en 375, 768 y escritorio, claro y oscuro; de ahí salió la regla de `tokens.css` de que lo que va dentro de un `Cartel` usa la tinta del cartel y no la del tema. Aplicada el mismo día a las pantallas de la fase 2 (Mi OE: inicio, directorio, comités y comité, egresados, normativa y documento, carnet, ajustes; admin: Persona 360, importación del roster, documentos) en los mismos anchos y temas; de ahí salieron dos correcciones: la navegación de Mi OE envuelve en 375 para que ninguna pestaña quede fuera de pantalla, y un elemento gráfico nunca va sobre el título de un `Cartel` (el destello de la galería de egresados pisaba la primera letra). Aplicada el 2026-09-04 a las pantallas de la fase 3 (check-in `/a/[publicId]`, GH Points, inicio de Mi OE con saldo y agenda; consola, modo anfitrión, ocasiones, ledger, rankings, asambleas, cierre, vista de líder y alias del admin) en 375, 768 y escritorio, claro y oscuro; tres correcciones: en oscuro el cartel navy se fundía con el fondo y ahora lleva el borde del tema; la navegación del admin en un celular es una sola fila que se desplaza (envolvía en ocho filas y empujaba el modo anfitrión fuera de la primera pantalla); las etiquetas de la ficha del check-in no se parten en 375). Aplicada el 2026-09-05 a las pantallas de la fase 4 (Mi OE: inicio con la barra y los avisos, `/app/permanencia` de un demo en prueba; admin: tablas de permanencia y su editor, grupos y detalle de grupo, bandeja de evaluaciones, cumplimiento, cierre de permanencia, vista de líder y panel de la junta) en los mismos anchos y temas; una corrección: la columna "Comités" del detalle del grupo quedaba vacía y ahora lista los comités de cada persona; las tablas anchas (cumplimiento, junta) se desplazan dentro de su contenedor y las tarjetas de resumen apilan en 375. Aplicada el 2026-09-05 a las pantallas de la fase 5 (público: formulario `/f/[slug]`, Unirse con "Postulate" y la edición con "Inscribite"; Mi OE: formulario de miembros, solicitudes, convocatorias y detalle de una convocatoria; admin: tablero del inicio, formularios y constructor, respuestas, inscritos, organizaciones y detalle, pipelines y kanban con el panel de la tarjeta, solicitudes con su panel, convocatorias y detalle) en los mismos anchos y temas; tres correcciones: la barra de título sale del borde de la pantalla y no sirve dentro de columnas (las tres solicitudes de Mi OE se pisaban en escritorio y ahora van apiladas), los montos de patrocinio se muestran en pesos (`formatMoney`) en el kanban y en la organización, y la tarjeta del kanban no repite el nombre cuando es igual al título ni ofrece "Dar de alta" en una tarjeta cerrada. Aplicada el 2026-09-06 a las pantallas de la fase 6 (Mi OE: inicio con el aviso de instalar, Ajustes con Notificaciones y Calendario, anuncio interno, encuesta con sus estados abierta, gracias, ya respondida, vencida y no encontrada; público: baja de campañas; admin: tablero con campañas, plantillas y detalle con vista previa, campañas con el detalle de una programada y una enviada, mensajes, cartelera con la columna Push, consola de una ocasión cerrada con encuesta, vista del líder con las encuestas del semestre y Persona 360 Comunicaciones) en los mismos anchos y temas; cinco correcciones: los extremos de una calificación de 1 a 5 van en una fila debajo de los radios (en 375 "Excelente" quedaba solo en otra línea); la vista previa de una plantilla inserta solo el fragmento del cuerpo del correo, porque al insertar el documento completo el navegador aplicaba los estilos de su `<body>` a la página (en oscuro desaparecían el título, el asunto y "Editar", y React avisaba un desajuste de hidratación); el detalle de una campaña llama "Envío" a la sección de la estimación y solo lista destinatarios cuando la campaña arrancó (una programada mostraba dos "Destinatarios" y "El segmento no tiene destinatarios con correo"); el subtítulo de la pestaña Comunicaciones de la 360 usa la etiqueta pequeña de las demás pestañas; y el título largo de la encuesta va plano como los demás h1 de Mi OE, porque la barra de título cubre las líneas siguientes y en oscuro dejaba texto paper sobre amarillo:


- [ ] Ningún fondo grande es plano.
- [ ] Ningún texto paper sobre amarillo ni amarillo sobre paper.
- [ ] El logo es el conjunto completo, en su variante correcta para el fondo, con espacio libre; el isotipo solo aparece decorando.
- [ ] Títulos en la familia de títulos, en mayúsculas; cuerpo en la familia de contenido.
- [ ] Como mucho dos elementos gráficos; ninguno sobre el logo ni sobre texto funcional.
- [ ] Los colores vienen de los once tokens o de sus tintes por opacidad.
- [ ] Voseo y tono cercano en todo texto visible para miembros.
- [ ] Contraste AA y revisión en claro y oscuro.

### Aplicación en fase 8

F8-T6 verificó `/app/carnet` y Persona 360 en 375, 768 y 1440 px, claro y oscuro: badges proporcionados, foco visible, lectura y contraste, textos largos y axe sin violaciones. Las pruebas cubren avisos persistentes, revocación y estado sin proveedores. La revisión del pase real en cada dispositivo sigue pendiente. La excepción de fondo plano/isotipo descrita en §2 solo rige en el formato de billetera y no amplía la excepción a otras pantallas.

### Procedencia de los badges de billetera

Los PNG de Apple y el logo Google se generan con `wallet:assets` desde el isotipo existente. Los badges «Agregar a Apple Wallet» y «Añadir a Google Wallet» son recursos distintos y no se generan ni rediseñan con ese script. La procedencia, los hashes y los límites de verificación están registrados en [16-billeteras.md](16-billeteras.md); que un SVG cargue en el navegador no comprueba su procedencia ni sus condiciones de uso.

Recursos seleccionados: Google `es-ES` del ZIP oficial; Apple `es-MX` de `@neostore/cinto@1.0.98`, optimizado por el distribuidor y sin cambios propios. Para Apple no se acreditó identidad byte a byte con el ZIP original ni aceptación del acuerdo por la cuenta titular. Validar arte/condiciones con esa cuenta al activar; procedencia y hashes en [16-billeteras.md](16-billeteras.md).

## Extensión administrativa (2026-09-08)

[ADR-043](adr/ADR-043-experiencia-administrativa.md) adapta exclusivamente Administración a superficies limpias sin textura, títulos de 32/28 px y controles de trabajo compactos con áreas táctiles de 44 px. Conserva la paleta, las fuentes y ambos temas; el portal público y Mi OE mantienen las reglas anteriores.

## Enmienda de presentación del portal y Mi OE (2026-09-08, ADR-044)

Un tramo posterior, [ADR-044](adr/ADR-044-experiencia-del-portal-y-mi-oe.md), ajusta la navegación y los flujos del portal y Mi OE. La extensión administrativa anterior conserva su alcance y su registro histórico.

El portal mantiene sus carteles, titulares condensados, paleta, texturas e isotipos decorativos. La cabecera se compacta en una sola fila a tamaño de texto normal y utiliza un menú modal bajo 1024 px. El hero móvil reduce espaciado y título a 48 px para acercar la agenda sin retirar la firma gráfica. La acción naranja invita a participar según la admisión vigente; Mi OE conserva un acceso propio en la cabecera.

En Mi OE, el título principal usa Sofia Sans Extra Condensed en 36 px desde escritorio y 32 px en móvil; los subtítulos funcionales, etiquetas y contenido usan Plus Jakarta Sans. Las barras editoriales de sección y el saldo conservan su tratamiento gráfico específico. Se mantienen los colores y las texturas de la marca; la excepción de superficies administrativas sin textura no se extiende a estas áreas.

Los accesos cotidianos Inicio, Agenda, Carnet, GH Points y Más se sitúan en una barra inferior móvil y en la cabecera de escritorio. Los iconos se acompañan de texto, los destinos activos tienen una señal adicional al color y las áreas táctiles miden al menos 44 px. La barra reserva espacio para el área segura del dispositivo y no debe ocultar acciones o contenido. Los menús admiten teclado, Escape y retorno del foco.

Los estilos de este tramo están confinados a `.portal-shell` y `.member-shell`, sin cambios en los tokens globales. La revisión visual, los temas, el texto ampliado y la accesibilidad se verificaron localmente a 360, 390, 768 y 1440 px. Los resultados de las pruebas y el cierre de este tramo están registrados en el roadmap.

## Iconografía (2026-09-18, ADR-076)

El manual de marca no habla de iconos de interfaz, así que esto es una **extensión**. [ADR-076](adr/ADR-076-biblioteca-de-iconos.md) adopta **Tabler Icons** (MIT, más de 6 000 iconos) y reemplaza los SVG dibujados a mano y los glifos Unicode (`↗`, `✓`, `×`, `⌄`) que hacían de icono. El trazo redondeado sobre una retícula de 24 continúa el lenguaje que ya tenía la app y acompaña las formas geométricas de Plus Jakarta Sans.

Un icono de interfaz no es un elemento gráfico de marca (§5) ni un logo (§2): no llama la atención, orienta. Por eso va siempre en la tinta del texto que acompaña y nunca se usa para decorar.

| Regla | Valor |
| --- | --- |
| De dónde sale | Solo de `src/shared/ui/icons/`, un archivo por icono importado por su ruta (`@/shared/ui/icons/HomeIcon`); nada más importa la biblioteca (`npm run lint` lo exige) |
| Familia | De trazo. La rellena solo marca el destino activo de una barra de navegación |
| Lado | `1.25em`: escala con el texto y con el texto ampliado. En píxeles solo en barras de navegación (22 px) y botones de menú (20 px) |
| Trazo | 1,75; más grueso solo en iconos diminutos (las marcas de 10 a 14 px del Wordle) |
| Color | `currentColor`: hereda la tinta del contenedor, así que siguen mandando las combinaciones de §3 |
| Texto | El icono acompaña al texto de un botón o enlace, no lo reemplaza; si no cabe, el control lleva `aria-label` del catálogo |
| Significado | Decorativo por defecto (`aria-hidden`). Si representa un valor sin texto al lado, lleva `label` del catálogo y pasa a `role="img"` |
| Dónde no | Sobre el título de un `Cartel`, dentro del logo ni como viñeta de un párrafo |

Una flecha dentro de un rango o de una oración (`apertura → cierre`) y el atajo `⌘K` siguen siendo texto.

**Un concepto, un icono.** Antes de sumar uno nuevo se revisa esta tabla; si el concepto ya tiene icono, se usa ese. Los nombres son los de los archivos de la fachada:

| Concepto | Icono |
| --- | --- |
| Hoy · Agenda · Asistencia · Juegos · Yo (la barra de Mi OE, ADR-160) | `HomeIcon` · `CalendarEventIcon` · `QrcodeIcon` · `DeviceGamepad2Icon` · `UserIcon`, con su par relleno para la pestaña activa (`UserFilledIcon` en «Yo»); Asistencia no cambia de icono: la marca su anillo |
| Abrir el menú | `Menu2Icon` |
| Desplegar un menú de cuenta | `ChevronDownIcon` |
| Separar los pasos de la ruta en la cabecera de una pantalla; seguir a una opción de una hoja | `ChevronRightIcon` |
| Cerrar un panel de detalle o una hoja inferior | `XIcon` |
| Espacios de la Operación: Personas · Comités · Admisión · Comunicación · Participación · Permanencia · Finanzas y logística · Macroeventos · Junta · Sistema | `UsersIcon` · `UsersGroupIcon` · `UserPlusIcon` · `MessageIcon` · `StarIcon` · `ClipboardCheckIcon` · `WalletIcon` · `FlagIcon` · `BriefcaseIcon` · `AdjustmentsIcon` |
| Recoger y mostrar la barra lateral de la Operación | `LayoutSidebarLeftCollapseIcon` · `LayoutSidebarLeftExpandIcon` |
| La Mesa de la Operación, en la barra lateral y en su contador | `InboxIcon` |
| La cuenta en la barra superior de la Operación, en el celular | `UserCircleIcon` |
| La campana del centro de avisos en «Hoy» | `BellIcon` |
| Orden de una columna de una tabla de trabajo, ascendente o descendente | `ArrowUpIcon` · `ArrowDownIcon` |
| Abrir la ficha completa · Editar, desde un panel de detalle | `MaximizeIcon` · `PencilIcon` |
| Abrir o cerrar un grupo de navegación; desplegar una actividad | `PlusIcon` · `MinusIcon` |
| Lleva a otra pantalla | `ArrowUpRightIcon` |
| Ver el detalle | `ArrowRightIcon` |
| Buscar | `SearchIcon` |
| Tema claro · oscuro | `SunIcon` · `MoonIcon` |
| Sí, cumple, en su lugar · No, no aparece, quitar | `CheckIcon` · `XIcon` |
| No cumple (requisito sin alcanzar) | `MinusIcon` |
| Agregar | `PlusIcon` |
| En otro lugar (Wordle) | `ArrowsHorizontalIcon` |
| Notas a lápiz · Borrar una casilla · Deshacer · Pista (Sudoku) | `PencilIcon` · `EraserIcon` · `ArrowBackUpIcon` · `BulbIcon` |
| Repetido en su fila, columna o caja (Sudoku) | `ExclamationMarkIcon`; el dígito que no va ahí usa `XIcon`, el «No» de esta tabla |
| Llegó por transferencia | `TransferIcon` |
| Tu respuesta · Respuesta correcta (trivia) | `CircleDotIcon` · `CircleCheckIcon` |
| Mover el tablero (2048) | `ArrowUpIcon` · `ArrowDownIcon` · `ArrowLeftIcon` · `ArrowRightIcon` |
| Estado: error · éxito · aviso · información (capa funcional) | `AlertCircleIcon` · `CircleCheckIcon` · `AlertTriangleIcon` · `InfoCircleIcon` |

Para sumar un icono: buscarlo en [tabler.io/icons](https://tabler.io/icons), crear su archivo en `src/shared/ui/icons/` como los demás, con el nombre de su forma y sufijo `Icon`, y agregar su fila acá. knip avisa cuando un archivo deja de usarse.

## Dos capas (2026-11-08, ADR-158)

[ADR-158](adr/ADR-158-la-marca-en-dos-capas.md) divide la aplicación de la marca en dos capas. Es una **extensión**, porque el manual no cubre pantallas de trabajo, y enmienda §3, §4 y §9 solo para la capa funcional. No cambian el logo y sus reglas, los once colores, las dos familias, la voz, el «¡OE OE OE!» (solo en éxitos) ni la tabla de combinaciones permitidas de §3.

| Capa | Dónde | Cómo se ve |
| --- | --- | --- |
| Funcional | Formularios, listas, tablas, fichas, ajustes y toda la Operación | Plus Jakarta Sans en tipo oración, superficies limpias, neutros y colores de estado |
| Marca | Numerales (puntos, puestos, rachas y cifras de un panorama), celebraciones y pantallas de éxito, carteles de la cartelera y de los eventos sin foto, «Tu semestre en la OE», pantallas en vivo o de presentación, el portal y los sitios de macroeventos | Lo de §3 a §8: la familia de títulos en mayúsculas, carteles de color y grano |

**Tipografía de la capa funcional**, toda en Plus Jakarta Sans. La regla global que pone `h1` y `h2` en la familia de títulos pasa a una clase o a un componente de marca.

| Uso | Tamaño | Peso |
| --- | --- | --- |
| Título de pantalla | 28/34 | 800 |
| Sección | 20/26 | 800 |
| Cuerpo | 16/24 | 400 |
| Secundario | 14/20 | 500 |
| Etiqueta corta | 12/16 | 700, en mayúsculas espaciadas 0,12 em |

**Neutros nuevos**, derivados del navy. El fondo (`--oe-paper`), el texto (`--oe-ink`) y los títulos (`--oe-navy`) siguen siendo los del manual.

| Token | Valor | Contraste |
| --- | --- | --- |
| Superficie | `#FFFFFF` | — |
| Borde | `#E4E8EE` | — |
| Borde fuerte | `#CDD4DE` | — |
| Texto secundario | `#5A6473` | 6:1 sobre blanco y 5,6:1 sobre `--oe-paper` |

**Estados.** Un estado nunca se indica solo con color: lleva icono y texto.

| Estado | Colores | Contraste | Origen |
| --- | --- | --- | --- |
| Error | `#B42318` sobre `#FDECEA` | 5,7:1 | Nuevo |
| Éxito | `#1E6B45` sobre `#E7F4EC` | 5,7:1 | Nuevo |
| Aviso | Navy sobre `--oe-yellow-soft` | 13:1 | Manual |
| Información | Navy sobre `--oe-sky` | 12:1 | Manual |

**Acciones.** Reemplazan los botones de §9 en la capa funcional. Cada pantalla tiene un solo botón principal.

| Acción | Cómo se ve | Contraste |
| --- | --- | --- |
| Principal en Mi OE | Naranja con texto navy | 6,9:1 |
| Principal en la Operación | Navy con texto `--oe-paper` | 15:1 |
| Secundaria | Superficie con borde fuerte y texto navy | — |
| Enlace | Navy subrayado | — |

**Carteles y grano.** Los carteles de color quedan para el contenido (cartelera, eventos sin foto y logros) y no se usan de fondo en tarjetas de trabajo. El grano va solo en las superficies de marca, nunca detrás de texto de trabajo.

**Contraste y tamaño.** Todo texto cumple AA: 4,5:1, o 3:1 desde 24 px. En Mi OE las zonas táctiles miden al menos 44 px.

**Densidades** ([ADR-161](adr/ADR-161-densidad-de-escritorio-en-la-operacion.md)). La escala de arriba es la de Mi OE. La Operación es de escritorio y usa una más compacta, que su marco activa con `data-densidad="escritorio"`; adentro, las mismas utilidades toman estas medidas. La tabla lleva ya el título, la etiqueta y las esquinas de ADR-163.

| Uso | Mi OE | La Operación |
| --- | --- | --- |
| Título de pantalla | 28/34 | 26/32 |
| Nombre en una ficha (`titulo-ficha`) | 28/34 | 28/34 |
| Sección | 20/26 | 18/24 |
| Título de tarjeta (`titulo-tarjeta`) | 16/22 | 16/22 |
| Cifra de un resumen (`cifra-resumen`) | 30/36 | 30/36 |
| Cuerpo | 16/24 | 14/20 |
| Secundario y celdas de tabla | 14/20 | 13/18 |
| Etiqueta corta | 12/16 | 12/16 |
| Botón · botón compacto | 44 px, esquinas de 14 px | 40 px · 32 px, esquinas de 10 px |
| Tarjeta | Esquinas de 20 px | Esquinas de 16 px |

**Aspecto sobrio** ([ADR-163](adr/ADR-163-aspecto-sobrio-de-la-capa-funcional.md)). La capa funcional baja de volumen en la Operación, en Mi OE y en el modo de campo. La capa de marca y el portal no cambian.

| Qué | Antes (ADR-158 y ADR-161) | Ahora (ADR-163) |
| --- | --- | --- |
| Fondo | `--oe-paper` | Degradado suave del azul claro al papel, con cierre crema: de `#DCE6F4` a `#F5F2EA` |
| Superficies | Con borde | Blancas y sin borde; con sombra suave las que flotan |
| Pesos | 800 en los títulos y 700 en las etiquetas | 600 como máximo |
| Etiqueta corta | En mayúsculas espaciadas | 12/16, en tipo oración |
| Cifras en pantallas de trabajo | La familia de títulos, condensada | Plus Jakarta Sans |
| Acción principal | Naranja en Mi OE y navy en la Operación | Navy en las dos; el naranja queda en el botón de Asistencia de la barra de Mi OE |
| Botón secundario | Superficie con borde fuerte | Relleno `#F2F4F7`, sin borde |
| Pestañas y filtros | — | Pastillas; la elegida va en navy |
| Título de pantalla en la Operación | 24/30 | 26/32 |
| Esquinas | 10 px; botones de Mi OE redondos | Controles de 10 px en la Operación y de 14 px en Mi OE; tarjetas de 16 y 20 px |
| Barra inferior de Mi OE | Pegada al borde | Flota, con una pastilla en el destino activo |

Los neutros que suma son el relleno de control `#F2F4F7`, la línea tenue `#EEF0F3`, el fondo de panel `#FAFBFC` y el texto secundario `#4F5968` sobre el degradado. Los degradados no van en botones ni en texto. En los momentos de marca, como la pantalla de asistencia registrada, el naranja, el amarillo y la condensada siguen sonando fuerte. Estas reglas ya están en `tokens.css` y en los componentes base, desde el tramo R6-A2.

El tema oscuro del aspecto sobrio se deriva del navy y no usa sombras: una superficie se separa del fondo con la línea `#24456A`. Todo par de texto y fondo cumple AA.

| Qué | Claro | Oscuro |
| --- | --- | --- |
| Fondo | Degradado de `#DCE6F4` a `#F5F2EA` | Degradado de `#03203E` a `#00152B`, pasando por `#001A35` |
| Relleno de control | `#F2F4F7` | `#16365A` |
| Línea tenue | `#EEF0F3` | `#1A3A5E` |
| Fondo de panel | `#FAFBFC` | `#07264A` |
| Texto secundario sobre el degradado | `#4F5968` | `#B4C1D2` |
| Acción principal y lo elegido | Navy con texto `--oe-paper` | `--oe-blue` con texto navy |
| Destino activo | Superficie blanca o pastilla `#E6EDF8` | Relleno de control con texto `--oe-blue` |
| Superficies navy que flotan | De `#0B3158` a `#001F3E` | De `#1D4270` a `#16365A`, con la línea fuerte `#3B5E86` |

**Tema oscuro.** ADR-158 fijó los valores del claro. Los del oscuro se derivan del navy y cumplen AA sobre la superficie oscura. Aviso, información y la acción de Mi OE no cambian: sus fondos son claros en los dos temas, así que su texto sigue siendo navy.

| Token | Claro | Oscuro |
| --- | --- | --- |
| Superficie | `#FFFFFF` | `#0A2A4C` |
| Borde · borde fuerte | `#E4E8EE` · `#CDD4DE` | `#24456A` · `#3B5E86` |
| Texto secundario | `#5A6473` | `#B4C1D2` |
| Error | `#B42318` sobre `#FDECEA` | `#FFB4AB` sobre `#4A1A1F` |
| Éxito | `#1E6B45` sobre `#E7F4EC` | `#9FE0BA` sobre `#0F3A2C` |
| Principal en la Operación | Navy con texto `--oe-paper` | `--oe-blue` con texto navy |

**Dónde vive.**
- **Tokens:** en `src/shared/brand/tokens.css`. Los de ADR-158 son `bg-superficie`, `border-linea`, `text-tinta-secundaria`, `bg-error-fondo` y los demás estados. Los de ADR-163 son `bg-relleno`, `border-linea-tenue`, `bg-panel`, `text-tinta-sobre-fondo`, `bg-accion`, `bg-accion-asistencia` y `bg-activo`.
- **Utilidades de texto:** `titulo-pantalla`, `titulo-seccion`, `titulo-ficha`, `titulo-tarjeta`, `cifra-resumen` y `etiqueta-corta`.
- **Utilidades de superficie:** `fondo-sobrio` para el degradado, `sombra-flota` y `sombra-control` para lo que flota, y `superficie-flotante` para las barras de acción y los avisos.
- **Esquinas:** `rounded-control`, `rounded-tarjeta`, `rounded-marco` y `rounded-barra`. Las dos primeras cambian dentro de `data-densidad="escritorio"`.
- **Componentes base:** en `src/shared/ui`. Son `Button` (y `buttonClass` para un enlace, con `onFloating` sobre una superficie que flota), `Chip` (y `chipClass`) para los filtros, `Banner`, `Badge`, `Surface`, con sus variantes `floating` y `flat`, y `ScreenHeader`, que en la Operación abre con la ruta.
- **Componentes de trabajo (R6-B):**
  - `WorkTable`: la tabla de trabajo, con cabecera fija, orden por enlaces con `aria-sort`, densidad cómoda (40 px) o compacta (32 px) y una casilla por fila que pertenece al formulario del lote; `TableSelectAll` marca todas y queda a medias con algunas.
  - `BatchBar`: la barra de acciones en lote, que es ese formulario, se ve solo con algo marcado y anuncia la cuenta.
  - `ListShortcuts`: J y K mueven el foco entre filas y X marca la fila; ninguno actúa mientras se escribe.
  - `SplitView` y `DetailPanel`: la vista dividida. Desde 1280 px el detalle es un panel al lado, que no le quita el foco a la lista; por debajo es un diálogo. Esc cierra, salvo mientras se escribe.
  - `BottomSheet`: la hoja inferior de Mi OE y el modo de campo; cierra con su botón, con Esc o tocando fuera.
  - Campos: `Field` conecta la etiqueta, la ayuda y el error con el control; `TextInput`, `TextArea` y `Select` usan la utilidad `campo` (superficie con sombra en Mi OE, línea en la Operación, una línea en oscuro y 2 px de error); `Checkbox`, `Switch` y `RadioGroup` son controles nativos que se tocan en toda la fila; `ErrorSummary` lleva a cada campo con error.
  - La URL es la fuente de verdad del panel y de la hoja: abrir es llegar a una dirección y cerrar vuelve a `closeHref`.
- **Estados de una pantalla (R6-C):** `LoadingState` (con la forma de lista, tabla o tarjetas, `aria-busy` y su anuncio), `Skeleton`, `EmptyState` y `ErrorState`, que se anuncia como alerta y lleva la acción de reintentar. La pantalla de error (`ErrorScreen`, la misma en la raíz, `/admin` y `/app`) ya lo usa.
- **Pruebas:** `tests/unit/functional-layer-contrast.test.ts` lee los tokens y comprueba AA en los dos temas, las dos densidades, las esquinas, los pesos y los campos; `tests/unit/work-components.test.ts` prueba la selección, los atajos y el marcado de los componentes de trabajo.
- **Muestrario:** `/marca`, que solo existe en desarrollo, los muestra vivos en las dos áreas.

**Transición.** Las pantallas se rediseñan por olas en la rama `feat/rediseno` y pasan juntas a la capa funcional cuando el rediseño sale completo ([ADR-164](adr/ADR-164-el-rediseno-sale-de-una-vez.md)). Hasta entonces, en producción siguen las reglas anteriores, incluidas la extensión administrativa y la enmienda del portal y Mi OE. Los tokens nuevos entran a `src/shared/brand/tokens.css` con los componentes base del tramo R6, y la página `/marca` documenta las dos capas. La revisión de Comunicaciones sigue anotada en [11-contenido-pendiente](11-contenido-pendiente.md).
