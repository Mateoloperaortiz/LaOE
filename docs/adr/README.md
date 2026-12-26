# Registro de decisiones de arquitectura (ADR)

Cada archivo es una decisión: qué se decidió, por qué y qué consecuencias acepta. Formato MADR reducido: estado, fecha, relacionadas, contexto, decisión, consecuencias y, cuando aplica, qué cambia frente a GHPOINTS.

## Cómo agregar una

1. Copiar la plantilla de abajo a `ADR-0NN-titulo-corto.md` con el siguiente número libre.
2. Estado `Propuesta` mientras se discute; `Aceptada` con fecha al cerrarla.
3. Si reemplaza a otra, marcar la vieja como `Reemplazada por ADR-0NN` sin borrar su texto. Si solo cambia una parte, la nueva ADR **enmienda** a la vieja: la vieja conserva su texto, cambia su estado a `Aceptada (enmendada por ADR-0NN)` y cierra con una sección "Enmienda".
4. Agregar la fila en [../04-decisiones.md](../04-decisiones.md).

## Índice

| ADR | Título | Estado |
| --- | --- | --- |
| [ADR-218](ADR-218-recorridos-web-de-la-oe.md) | Recorridos web del portal, Mi OE y Operación | Aceptada |
| [ADR-219](ADR-219-compromisos-con-marcas.md) | Compromisos con marcas | Propuesta |
| [ADR-220](ADR-220-cotizaciones-y-acompanamiento-financiero.md) | Cotizaciones y acompañamiento financiero | Propuesta |
| [ADR-221](ADR-221-revision-asistida-de-avales-de-gh.md) | Revisión asistida de avales de GH | Propuesta |
| [ADR-222](ADR-222-formacion-de-mercadeo.md) | Formación de Mercadeo | Propuesta |
| [ADR-223](ADR-223-avales-por-edicion.md) | Avales por edición de macroevento | Propuesta |
| [ADR-225](ADR-225-parches-de-dependencias-del-26-de-diciembre.md) | Parches de dependencias del 26 de diciembre de 2026 | Propuesta |
| [ADR-224](ADR-224-un-solo-lugar-para-cada-cosa.md) | Un solo lugar para cada cosa: las reglas que deja la limpieza general del código | Propuesta |
| [ADR-217](ADR-217-todas-las-pantallas-de-tableta.md) | Todas las pantallas de Mi OE en tabletas | Aceptada |
| [ADR-216](ADR-216-diseno-exclusivo-de-tableta.md) | Diseño exclusivo de iPad y tabletas Android | Aceptada (enmendada por ADR-217) |
| [ADR-215](ADR-215-agenda-y-operacion-en-tabletas.md) | Agenda y operación en tabletas | Aceptada |
| [ADR-214](ADR-214-mi-oe-de-escritorio-en-tabletas.md) | Mi OE de escritorio en tabletas | Aceptada (enmendada por ADR-216) |
| [ADR-213](ADR-213-partidos-y-devoluciones-en-el-telefono.md) | Partidos de la OE y devoluciones en el teléfono | Aceptada |
| [ADR-212](ADR-212-notificaciones-nativas-por-sesion.md) | Notificaciones nativas por sesión con APNs y FCM | En implementación |
| [ADR-211](ADR-211-mi-oe-en-telefonos-y-tabletas.md) | Mi OE en teléfonos y tabletas con Expo y React Native | Aceptada (enmendada por ADR-214) |
| [ADR-210](ADR-210-reserva-al-aprobar-avisos-gfm-centavos-y-limpieza.md) | Reserva al aprobar la lista, avisos con sintaxis compartida, centavos solo cuando existen y limpieza de Mercadeo | Propuesta |
| [ADR-209](ADR-209-reportar-como-activo-no-exime-del-aval.md) | «Reportar como activo» deja de eximir del aval de postulación | Propuesta |
| [ADR-208](ADR-208-admin-prepara-el-presupuesto-ordinario.md) | ADMIN prepara el presupuesto ordinario y la VP Financiera decide | Propuesta |
| [ADR-207](ADR-207-la-compra-aprobada-aparta-su-saldo.md) | La compra aprobada aparta su saldo y se puede anular | Propuesta |
| [ADR-206](ADR-206-liberar-espacios-y-ajustes-a-los-avales.md) | Liberar espacios y ajustes a los avales A3, A6 y A8 | Propuesta |
| [ADR-205](ADR-205-coordinacion-de-cruces-y-espacios.md) | VP competente en un cruce y reserva de espacios de la OE | Aceptada |
| [ADR-204](ADR-204-aval-logistico-de-materiales.md) | Aval logístico y saldo autorizado para reservar materiales | Aceptada |
| [ADR-203](ADR-203-acompanamiento-de-mercadeo.md) | Acompañamiento del CCM a las tres primeras publicaciones de cada dirección de Mercadeo | Aceptada |
| [ADR-202](ADR-202-aval-y-publicacion-de-piezas.md) | Aval y publicación de piezas de comunicación | Aceptada |
| [ADR-201](ADR-201-respaldos-y-firma-de-contratos.md) | El contrato y sus dos respaldos para la firma | Aceptada |
| [ADR-200](ADR-200-aval-de-cada-compra.md) | Aval de cada compra antes del pago | Aceptada |
| [ADR-199](ADR-199-los-avales-de-la-vp-financiera.md) | Los avales de la VP Financiera | Propuesta |
| [ADR-198](ADR-198-el-aval-de-postulacion-a-una-mesa.md) | El aval de postulación a una mesa | Propuesta |
| [ADR-197](ADR-197-las-herramientas-de-presidencia.md) | Las herramientas de Presidencia | Aceptada |
| [ADR-196](ADR-196-las-faltas-pasan-por-la-vp-de-gestion-humana.md) | Las faltas pasan por la VP de Gestión Humana | Propuesta |
| [ADR-195](ADR-195-los-avales-de-la-junta.md) | Los avales de la junta | Aceptada; enmendada por ADR-197 |
| [ADR-194](ADR-194-la-junta-del-semestre-y-sus-comites-de-trabajo.md) | La junta del semestre y sus comités de trabajo | Aceptada |
| [ADR-193](ADR-193-la-presidencia-suple-a-la-vp-en-el-inventario.md) | La Presidencia suple a la VP en el inventario | Aceptada |
| [ADR-192](ADR-192-revision-temporal-de-rama-en-staging.md) | Revisión temporal de una rama funcional en staging | Aceptada (era la ADR-153 de la rama del inventario) |
| [ADR-191](ADR-191-el-inventario-entra-al-rediseno.md) | El inventario entra al rediseño | Aceptada |
| [ADR-190](ADR-190-la-paleta-por-rol-con-alcance.md) | La paleta ⌘K por rol, con alcance | Aceptada |
| [ADR-189](ADR-189-el-portal-como-afiche-vivo.md) | El portal como afiche vivo | Aceptada |
| [ADR-188](ADR-188-el-rediseno-llega-a-todas-las-pantallas.md) | El rediseño llega a todas las pantallas | Aceptada |
| [ADR-187](ADR-187-la-entrada-externa-y-la-inscripcion-por-la-api.md) | La entrada externa y la inscripción por la API | Aceptada |
| [ADR-186](ADR-186-oportunidades-de-los-aliados.md) | Oportunidades de los aliados | Aceptada |
| [ADR-185](ADR-185-padrinos.md) | Padrinos | Aceptada |
| [ADR-184](ADR-184-egresados-con-acceso.md) | Egresados con acceso | Aceptada (enmendada por ADR-224) |
| [ADR-183](ADR-183-escala-de-las-olas-en-vivo.md) | La escala de las olas en vivo | Aceptada |
| [ADR-182](ADR-182-registro-sin-senal.md) | El registro sin señal | Aceptada |
| [ADR-181](ADR-181-the-games-en-vivo-y-pantallas-de-presentacion.md) | The Games en vivo y las pantallas de presentación | Aceptada |
| [ADR-180](ADR-180-el-modo-asamblea.md) | El modo asamblea | Aceptada |
| [ADR-179](ADR-179-tiempo-real-con-sse.md) | Tiempo real con SSE | Aceptada |
| [ADR-178](ADR-178-las-ligas-semanales.md) | Las ligas semanales | Aceptada |
| [ADR-177](ADR-177-metas-colectivas-y-recompensas-por-umbral.md) | Metas colectivas y recompensas por umbral | Aceptada |
| [ADR-176](ADR-176-aplausos-y-el-muro-del-comite.md) | Aplausos y el muro del comité | Aceptada |
| [ADR-175](ADR-175-la-capa-social-y-su-politica-de-datos.md) | La capa social y su política de datos | Aceptada |
| [ADR-174](ADR-174-las-encuestas-pendientes-se-abren-desde-te-toca.md) | Las encuestas pendientes se abren desde «Te toca» | Aceptada |
| [ADR-173](ADR-173-tu-semestre-en-la-oe.md) | «Tu semestre en la OE» | Aceptada |
| [ADR-172](ADR-172-el-empalme-entre-semestres.md) | El empalme entre semestres | Aceptada |
| [ADR-171](ADR-171-la-trayectoria-verificable.md) | La trayectoria verificable | Aceptada |
| [ADR-170](ADR-170-vistas-guardadas-y-acciones-en-lote.md) | Vistas guardadas y acciones en lote | Aceptada |
| [ADR-169](ADR-169-calendario-panoramas-y-ficha-de-la-persona.md) | El Calendario, los panoramas por rol y la ficha de la persona | Aceptada; enmendada por ADR-191 y ADR-197 |
| [ADR-168](ADR-168-el-modo-de-campo-de-la-operacion.md) | El modo de campo de la Operación | Aceptada |
| [ADR-167](ADR-167-patrones-de-escritorio-de-la-operacion.md) | Patrones de escritorio de la Operación | Aceptada |
| [ADR-166](ADR-166-el-centro-de-avisos-de-mi-oe.md) | El centro de avisos de Mi OE | Aceptada |
| [ADR-165](ADR-165-bonos-de-permanencia-por-criterio.md) | Bonos de permanencia por criterio | Aceptada |
| [ADR-164](ADR-164-el-rediseno-sale-de-una-vez.md) | El rediseño sale de una vez, sin bandera | Aceptada |
| [ADR-163](ADR-163-aspecto-sobrio-de-la-capa-funcional.md) | Aspecto sobrio de la capa funcional | Aceptada (enmendada por ADR-164) |
| [ADR-162](ADR-162-grupo-de-decoracion-en-mi-oe.md) | Grupo de decoración en Mi OE | Aceptada |
| [ADR-161](ADR-161-densidad-de-escritorio-en-la-operacion.md) | Densidad de escritorio en la Operación | Aceptada (enmendada por ADR-163 y ADR-164) |
| [ADR-160](ADR-160-la-navegacion-de-mi-oe.md) | La navegación de Mi OE: Hoy, Agenda, Asistencia, Juegos y Yo | Aceptada (enmendada por ADR-164 y ADR-166) |
| [ADR-159](ADR-159-la-operacion-es-de-escritorio.md) | La Operación es de escritorio | Aceptada (enmendada por ADR-164) |
| [ADR-158](ADR-158-la-marca-en-dos-capas.md) | La marca en dos capas | Aceptada (enmendada por ADR-161, ADR-163 y ADR-164) |
| [ADR-157](ADR-157-normativa-actualizada-2026.md) | Normativa actualizada desde 2026-2 | Aceptada; en verificación |
| [ADR-156](ADR-156-disponibilidad-privada-de-grupos.md) | Disponibilidad privada de grupos | Aceptada; implementada y verificada localmente |
| [ADR-155](ADR-155-conservar-la-posicion-al-cambiar-la-vista.md) | Conservar la posición al cambiar la vista | Aceptada; publicada |
| [ADR-154](ADR-154-conservar-la-posicion-al-guardar.md) | Conservar la posición de la página al guardar | Aceptada (enmendada por ADR-155); publicada |
| [ADR-153](ADR-153-parches-de-dependencias-transitivas.md) | Parches acotados de esbuild y uuid transitivos | Aceptada (enmendada por ADR-225) |
| [ADR-151](ADR-151-repositorio-publico-y-colaboracion-protegida.md) | Repositorio público y colaboración protegida | Aceptada |
| [ADR-150](ADR-150-inventario-reservas-y-operacion-logistica.md) | Inventario, reservas y operación logística de la OE | Aceptada (enmendada por ADR-191 y ADR-193) |
| [ADR-148](ADR-148-ci-en-runners-linux-locales.md) | CI completo en runners Linux locales del repositorio privado | Reemplazada por ADR-151 |
| [ADR-147](ADR-147-vueltas-adicionales-de-eleccion-obligatorias.md) | Vueltas adicionales de elección, todas obligatorias | Aceptada |
| [ADR-146](ADR-146-limites-de-colecciones-en-la-entrada.md) | Límites explícitos de colecciones en la entrada no confiable | Aceptada |
| [ADR-145](ADR-145-actualizacion-de-dependencias-de-seguridad.md) | Actualización de dependencias de seguridad | Aceptada |
| [ADR-144](ADR-144-reintentos-de-avisos-push-fallidos.md) | Reintentos de avisos push fallidos | Aceptada |
| [ADR-143](ADR-143-mis-datos-completo-y-con-paso-de-seguridad.md) | Mis datos completo y con paso de seguridad | Aceptada |
| [ADR-142](ADR-142-ip-del-ingreso-publico-de-railway.md) | IP validada del ingreso HTTP público de Railway, sin respaldos de cabeceras del cliente | Aceptada |
| [ADR-141](ADR-141-fase-c-de-cd.md) | Fase C de CD: reutilización del CI por árbol idéntico, imagen única promovida por digest y smoke sin dependencias | Aceptada |
| [ADR-140](ADR-140-fase-b-de-tiempos-de-ci.md) | Fase B de tiempos de CI: integración en paralelo con base por worker, calidad en tres jobs y E2E adaptables partidos | Aceptada |
| [ADR-139](ADR-139-fase-a-de-tiempos-de-ci.md) | Fase A de tiempos de CI: tres runners de integración, seis E2E y duraciones medianas | Aceptada (enmendada por ADR-140) |
| [ADR-138](ADR-138-tu-paisa-sutil-sin-acentuacion-argentina.md) | Tú paisa sutil, sin acentuación argentina | Aceptada |
| [ADR-137](ADR-137-asistencia-parcial-y-excusa-separadas.md) | Asistencia parcial y excusa por separado | Aceptada |
| [ADR-136](ADR-136-comites-promedio-gh-y-participacion.md) | Comités por promedio GH y participación, con pesos 50/50 | Aceptada |
| [ADR-135](ADR-135-podio-y-nombre-gamer.md) | Podio gráfico y nombre visible «+ gamer» | Aceptada |
| [ADR-134](ADR-134-juegos-protagonista-y-color.md) | Juegos con reto protagonista y Color integrado a Más gamer | Aceptada; enmendada por ADR-135 |
| [ADR-133](ADR-133-mas-gamer-por-puntos-de-desempeno.md) | Más gamer por puntos de desempeño | Aceptada; enmendada por ADR-134; enmendada por ADR-135 |
| [ADR-132](ADR-132-aviso-de-24-horas-para-la-racha-presencial.md) | Aviso de 24 horas para la racha presencial | Aceptada |
| [ADR-131](ADR-131-gh-points-y-mas-gamer-con-rachas-separadas.md) | GH Points y Más gamer con rachas separadas | Aceptada (enmendada por ADR-132 y ADR-133); enmendada por ADR-134; enmendada por ADR-135; enmendada por ADR-136; enmendada por ADR-137 y ADR-197 |
| [ADR-130](ADR-130-fotos-privadas-en-mi-oe.md) | Fotos privadas en Mi OE y carga reanudable de DÍAS 2026 | Aceptada |
| [ADR-129](ADR-129-reglas-de-consolidacion-del-decimoseptimo-ciclo.md) | Reglas de consolidación del decimoséptimo ciclo del refactor | Aceptada |
| [ADR-128](ADR-128-reglas-de-correccion-del-decimosexto-ciclo.md) | Reglas de corrección del decimosexto ciclo del refactor | Aceptada (enmendada por ADR-129) |
| [ADR-127](ADR-127-reglas-de-correccion-del-decimoquinto-ciclo.md) | Reglas de corrección del decimoquinto ciclo del refactor | Aceptada (enmendada por ADR-128, ADR-129 y ADR-224) |
| [ADR-126](ADR-126-reglas-de-las-etiquetas-por-valor-del-decimocuarto-ciclo.md) | Reglas de las etiquetas por valor del decimocuarto ciclo del refactor | Aceptada (enmendada por ADR-128) |
| [ADR-125](ADR-125-reglas-de-la-interfaz-de-los-modulos-del-decimotercer-ciclo.md) | Reglas de la interfaz pública de los módulos del decimotercer ciclo del refactor | Aceptada (enmendada por ADR-127) |
| [ADR-124](ADR-124-reglas-de-la-base-de-pruebas-del-duodecimo-ciclo.md) | Reglas de la base de pruebas del duodécimo ciclo del refactor | Aceptada (enmendada por ADR-127, ADR-128 y ADR-140) |
| [ADR-123](ADR-123-reglas-de-verificacion-y-correccion-del-undecimo-ciclo.md) | Reglas de verificación y corrección del undécimo ciclo del refactor | Aceptada (enmendada por ADR-127, ADR-129 y ADR-195) |
| [ADR-122](ADR-122-reglas-de-alcance-y-correccion-del-decimo-ciclo.md) | Reglas de alcance y corrección del décimo ciclo del refactor | Aceptada (enmendada por ADR-123, ADR-195 y ADR-224) |
| [ADR-121](ADR-121-reglas-de-estructura-y-pruebas-del-noveno-ciclo.md) | Reglas de estructura y pruebas del noveno ciclo del refactor | Aceptada (enmendada por ADR-122 y ADR-123) |
| [ADR-120](ADR-120-reglas-de-correccion-del-octavo-ciclo.md) | Reglas de corrección del octavo ciclo del refactor | Aceptada (enmendada por ADR-121, ADR-122, ADR-123, ADR-127 y ADR-129) |
| [ADR-119](ADR-119-reglas-de-estructura-y-robustez-del-septimo-ciclo.md) | Reglas de estructura y robustez del séptimo ciclo del refactor | Aceptada (enmendada por ADR-120, ADR-123, ADR-124, ADR-125, ADR-127, ADR-129 y ADR-131); enmendada por ADR-144 y ADR-224 |
| [ADR-118](ADR-118-reglas-de-correccion-del-sexto-ciclo.md) | Reglas de corrección del sexto ciclo del refactor | Aceptada (enmendada por ADR-119, ADR-120, ADR-121, ADR-122, ADR-123 y ADR-127); enmendada por ADR-144 |
| [ADR-117](ADR-117-db-release-comprueba-que-el-diario-quedo-aplicado.md) | `db:release` comprueba que el diario de migraciones quedó aplicado | Aceptada |
| [ADR-116](ADR-116-reglas-de-correccion-privacidad-y-permisos.md) | Reglas de corrección, privacidad y permisos del quinto ciclo del refactor | Aceptada (enmendada por ADR-118, ADR-119, ADR-120, ADR-121, ADR-123, ADR-124 y ADR-131); enmendada por ADR-144 y ADR-196 |
| [ADR-115](ADR-115-reglas-de-campanas-y-tareas-de-gh.md) | Reglas de campañas de correo y tareas de GH del cuarto ciclo del refactor | Aceptada (enmendada por ADR-116, ADR-120 y ADR-121); enmendada por ADR-144 |
| [ADR-114](ADR-114-reglas-de-seguridad-privacidad-e-integridad.md) | Reglas de seguridad, privacidad e integridad del tercer ciclo del refactor | Aceptada (enmendada por ADR-116); enmendada por ADR-143 |
| [ADR-113](ADR-113-reglas-de-seguridad-e-integridad.md) | Reglas de seguridad e integridad del segundo ciclo del refactor | Aceptada (enmendada por ADR-114, ADR-116, ADR-119 y ADR-120) |
| [ADR-112](ADR-112-toda-sancion-declara-su-alcance.md) | Toda sanción se registra con su alcance declarado | Aceptada (enmendada por ADR-114 y ADR-116) |
| [ADR-111](ADR-111-una-excusa-aceptada-libera-el-premio-reservado.md) | Una excusa aceptada libera el premio reservado y cierra el reto presencial pendiente | Aceptada; enmendada por ADR-137 |
| [ADR-110](ADR-110-el-grafo-de-modulos-de-dominio-no-tiene-ciclos.md) | El grafo de módulos de dominio no tiene ciclos | Aceptada |
| [ADR-109](ADR-109-refactor-progresivo-con-ledger-de-deuda.md) | Refactor progresivo con ledger de deuda técnica | Aceptada (enmendada por ADR-116 y ADR-129) |
| [ADR-108](ADR-108-los-issues-de-github-son-la-cola-de-trabajo.md) | Los issues de GitHub son la cola de trabajo de las skills de ingeniería | Aceptada |
| [ADR-107](ADR-107-la-tabla-se-puede-ocultar-mientras-se-juega.md) | La tabla de posiciones se puede ocultar mientras se juega | Aceptada |
| [ADR-106](ADR-106-la-base-empieza-con-la-rotacion.md) | La base empieza con la rotación y el líder confirma poderes y resultado | Aceptada |
| [ADR-105](ADR-105-seguimiento-del-registro-de-resultados.md) | Seguimiento del registro de resultados de The Games | Aceptada |
| [ADR-104](ADR-104-las-apuestas-suman-a-la-tabla-general.md) | Los puntos de apuestas suman a la tabla general de The Games | Aceptada |
| [ADR-103](ADR-103-calificacion-de-the-challenge-por-jurados.md) | Calificación de The Challenge por jurados | Aceptada |
| [ADR-102](ADR-102-apoyo-de-la-base-en-licencia.md) | El apoyo de la base puede estar en licencia | Aceptada |
| [ADR-101](ADR-101-personal-de-the-games-desde-la-hoja-del-gap.md) | Personal de The Games desde la hoja del GAP | Aceptada (enmendada por ADR-102) |
| [ADR-100](ADR-100-puntos-de-the-challenge-y-del-macro-reto.md) | Puntos de The Challenge y del Macro reto | Aceptada (enmendada por ADR-103) |
| [ADR-099](ADR-099-instrucciones-del-hub-de-capitanes.md) | Instrucciones del hub de capitanes | Aceptada (enmendada por ADR-104) |
| [ADR-098](ADR-098-poderes-de-the-games.md) | Poderes de The Games | Aceptada (enmendada por ADR-106) |
| [ADR-097](ADR-097-recorrido-de-cada-equipo.md) | Recorrido de cada equipo en la vitrina y en el hub | Aceptada (enmendada por ADR-098) |
| [ADR-096](ADR-096-hub-de-apuestas-de-los-capitanes.md) | Hub de capitanes en DÍAS con la API de la casa | Aceptada (enmendada por ADR-097, ADR-098 y ADR-099) |
| [ADR-095](ADR-095-capitanes-de-the-games-desde-la-hoja-de-la-oe.md) | Capitanes de The Games desde la hoja de la OE | Aceptada |
| [ADR-094](ADR-094-calendario-de-the-games-desde-la-hoja-de-la-oe.md) | El calendario de The Games se importa desde la hoja de la OE | Aceptada |
| [ADR-093](ADR-093-cada-equipo-juega-todas-las-bases.md) | En The Games, cada equipo juega todas las bases de la jornada | Aceptada |
| [ADR-092](ADR-092-panal-corto-y-premios-por-avance.md) | Panal corto y premios por avance desde el 24 de septiembre | Aceptada; en producción desde el 24 a las 08:30 de Colombia; enmendada por ADR-131 |
| [ADR-091](ADR-091-apuestas-de-the-games.md) | Apuestas de The Games con puntos virtuales | Aceptada (enmendada por ADR-096, ADR-104, ADR-118 y ADR-197); implementación en curso |
| [ADR-090](ADR-090-api-publica-v1-vitrina-de-the-games.md) | API pública v1: la vitrina de The Games para DÍAS | Aceptada (enmendada por ADR-095, ADR-096, ADR-097, ADR-098 y ADR-107); implementación en curso |
| [ADR-089](ADR-089-the-games-competencia-por-equipos.md) | The Games: competencia por equipos de Días EAFIT | Aceptada (enmendada por ADR-093, ADR-094, ADR-095, ADR-096, ADR-098, ADR-100, ADR-101, ADR-104, ADR-106 y ADR-118); implementación en curso |
| [ADR-088](ADR-088-panal-diario-en-espanol.md) | Panal diario en español y premio por rango Genio | Aceptada; enmendada por ADR-092 y ADR-119; publicación pendiente; enmendada por ADR-131 |
| [ADR-087](ADR-087-boosters-sobre-puntos-de-asistencia.md) | Boosters sobre los puntos de la asistencia | Aceptada |
| [ADR-086](ADR-086-copy-paisa-y-parchado.md) | Copy paisa y parchado | Aceptada (enmendada por ADR-138) |
| [ADR-085](ADR-085-plataforma-oe-digital-un-backend-y-frontends-delgados.md) | Plataforma OE Digital: un backend y frontends delgados | Aceptada (enmendada por ADR-090) |
| [ADR-084](ADR-084-catalogo-tipado-de-eventos-de-dominio.md) | Catálogo tipado de eventos de dominio | Aceptada |
| [ADR-083](ADR-083-lo-compartido-no-vive-en-la-carpeta-de-una-pantalla.md) | Lo compartido no vive en la carpeta de una pantalla | Aceptada (enmendada por ADR-224) |
| [ADR-082](ADR-082-un-kit-para-las-server-actions-y-auditoria-con-ip.md) | Un kit para las server actions, y la auditoría siempre con IP | Aceptada (enmendada por ADR-114, ADR-116, ADR-121 y ADR-224) |
| [ADR-081](ADR-081-el-catalogo-de-textos-no-viaja-entero-al-navegador.md) | El catálogo de textos no viaja entero al navegador | Aceptada (enmendada por ADR-126) |
| [ADR-080](ADR-080-la-arquitectura-documentada-es-la-del-codigo.md) | La arquitectura documentada es la del código | Aceptada (enmendada por ADR-110 y ADR-125) |
| [ADR-079](ADR-079-limites-de-espera-y-esquema-verificado-desde-el-esquema.md) | Ninguna espera es indefinida, y lo que se verifica sale de su fuente | Aceptada (enmendada por ADR-117, ADR-118 y ADR-119) |
| [ADR-078](ADR-078-sudoku-con-solucion-en-el-servidor.md) | Sudoku con la solución en el servidor | Aceptada; en producción; enmendada por ADR-131 |
| [ADR-077](ADR-077-el-lanzador-e2e-suma-su-origen-al-cors-del-bucket.md) | El lanzador E2E suma su origen al CORS del bucket local | Aceptada |
| [ADR-076](ADR-076-biblioteca-de-iconos.md) | Biblioteca de iconos detrás de una fachada propia | Aceptada; en producción |
| [ADR-075](ADR-075-biblioteca-de-juegos-y-2048.md) | Biblioteca de juegos y 2048 con replay verificado | Aceptada; enmendada por ADR-078, ADR-088 y ADR-122; en producción; enmendada por ADR-131; enmendada por ADR-134 |
| [ADR-074](ADR-074-aviso-diario-del-wordle.md) | Aviso diario del Wordle | Aceptada; en producción; enmendada por ADR-131 |
| [ADR-073](ADR-073-un-comite-inactivo-sale-de-la-app.md) | Un comité inactivo sale de la app | Aceptada; en producción |
| [ADR-072](ADR-072-alcance-autorizado-en-el-dominio.md) | El alcance autorizado se verifica en el dominio | Aceptada (enmendada por ADR-112, ADR-122 y ADR-190); en producción |
| [ADR-071](ADR-071-gt-de-macroevento-cumple-gap.md) | El GT de macroevento cumple el criterio GAP | Aceptada; en producción |
| [ADR-070](ADR-070-podio-de-comites-en-gh-points.md) | Podio de comités en GH Points | Aceptada; enmendada por ADR-136 |
| [ADR-069](ADR-069-directorio-de-comites-de-mi-oe.md) | Directorio de comités de Mi OE | Implementada en local; publicación pendiente |
| [ADR-068](ADR-068-correcciones-de-gamificacion.md) | Correcciones de gamificación antes de producción | Aceptada |
| [ADR-067](ADR-067-retos-boosters-y-coleccion.md) | Retos relámpago, boosters y colección de insignias | Aceptada; enmendada por ADR-068, ADR-075, ADR-078, ADR-087, ADR-111, ADR-113, ADR-118 y ADR-122; enmendada por ADR-131 |
| [ADR-061](ADR-061-verificacion-y-correcciones-de-normativa-2026.md) | Verificación y correcciones de normativa 2026 | Aceptada (enmendada por ADR-118) |
| [ADR-062](ADR-062-importacion-de-asistencias-y-evidencias-gh.md) | Importación histórica de asistencias y evidencias de GH | En producción; enmendada por ADR-063 |
| [ADR-063](ADR-063-importacion-de-asambleas.md) | Importación de asistencias a asambleas | Implementada en local; altas pendientes; enmendada por ADR-137 y ADR-147 |
| [ADR-064](ADR-064-gestion-de-macroeventos.md) | Gestión de macroeventos, cargos y GT por semestre | Implementación y verificación (enmendada por ADR-089) |
| [ADR-066](ADR-066-cargos-vigentes-e-historial.md) | Cargos vigentes e historial por semestre y ámbito | Aceptada; verificada en producción |
| [ADR-065](ADR-065-areas-y-participacion-gt-gap.md) | Áreas y participación en GT y GAP | Aceptada; enmendada por ADR-071 |
| [ADR-060](ADR-060-alineacion-con-la-normativa-2026.md) | Alineación de la casa digital con los Estatutos y el Reglamento Interno 2026 | Aceptada; enmendada por ADR-061, ADR-073, ADR-111, ADR-112, ADR-118, ADR-129 y ADR-196; en curso por tramos; enmendada por ADR-137 |
| [ADR-059](ADR-059-presupuesto-del-comite.md) | Presupuesto del comité por rubros, gastos y traslados | Aceptada con enmiendas de ADR-060 y ADR-200 |
| [ADR-058](ADR-058-direccion-del-comite-por-areas.md) | La dirección del comité por áreas: capacidades por cargo, cargos múltiples y codirección | Aceptada con enmiendas de ADR-060, ADR-115, ADR-150 y ADR-202. Promovida a producción, verificación con la dirección real pendiente |
| [ADR-057](ADR-057-vicepresidencia-de-comunicaciones-y-publicidad.md) | Vicepresidencia de Comunicaciones y Publicidad como cargo de junta | Aceptada; en producción (enmendada por ADR-194) |
| [ADR-056](ADR-056-alta-y-condicion-del-semestre-desde-la-persona-360.md) | Alta y condición del semestre desde la Persona 360 | Aceptada; verificada en producción |
| [ADR-055](ADR-055-cuatro-particiones-e2e-integracion-en-dos-runners-y-lista-documental.md) | Cuatro particiones E2E, integración en dos runners y lista documental ampliada | Aceptada (enmendada por ADR-139); validada en remoto |
| [ADR-054](ADR-054-reutilizacion-del-ci-en-promocion-y-particiones-e2e-balanceadas.md) | Reutilización del CI en la promoción y particiones E2E balanceadas | Aceptada (enmendada por ADR-055 y ADR-141); validada en remoto |
| [ADR-052](ADR-052-aislamiento-y-fallos-de-las-pruebas-e2e.md) | Aislamiento, calendario y fallos de las pruebas E2E | Aceptada (enmendada por ADR-077 y ADR-116) |
| [ADR-053](ADR-053-ci-en-paralelo-y-verificacion-del-despliegue.md) | CI en paralelo, inventario obligatorio y smoke posterior | Aceptada (enmendada por ADR-054, ADR-055 y ADR-120) |
| [ADR-051](ADR-051-acceso-con-contrasena-y-enlace-de-la-junta.md) | Acceso con contraseña propia y enlace de un solo uso de la junta | Aceptada (enmendada por ADR-113, ADR-114, ADR-116, ADR-118) |
| [ADR-050](ADR-050-correo-transaccional-del-codigo.md) | Forma del correo transaccional del código de acceso | Aceptada (enmendada por ADR-051) |
| [ADR-049](ADR-049-navegacion-entre-mi-oe-y-administracion.md) | Navegación entre Mi OE y Administración | Aceptada |
| [ADR-048](ADR-048-autorizacion-en-el-primer-ingreso.md) | La autorización de membresía se da en el primer ingreso | Aceptada; implementada y verificada en local |
| [ADR-047](ADR-047-politica-de-datos-y-habilitacion.md) | Política de datos, su versión y el respaldo de las autorizaciones | Aceptada; borrador entregado, publicación pendiente |
| [ADR-046](ADR-046-integracion-roster-y-acceso-en-licencia.md) | Integración del roster y acceso de consulta en licencia | Implementada y verificada; carga pendiente por política (enmendada por ADR-047) |
| [ADR-001](ADR-001-monolito-modular-serverless.md) | Monolito modular con un solo Postgres | Aceptada (enmendada por ADR-021, ADR-032, ADR-080 y ADR-085) |
| [ADR-002](ADR-002-persona-como-eje.md) | La persona es el eje; la membresía es un ciclo de vida | Aceptada |
| [ADR-003](ADR-003-etapas-por-comando.md) | Etapas explícitas por comando | Aceptada (enmendada por ADR-039) |
| [ADR-004](ADR-004-termino-como-reloj.md) | El término académico es el reloj universal | Aceptada (enmendada por ADR-118) |
| [ADR-005](ADR-005-comites-por-termino.md) | Pertenencia a comité por término | Aceptada (enmendada por ADR-039) |
| [ADR-006](ADR-006-una-sola-asistencia.md) | Una sola mecánica de asistencia | Aceptada (enmendada por ADR-024 y ADR-035) |
| [ADR-007](ADR-007-ledger-append-only.md) | Ledger append-only por término | Aceptada (enmendada por ADR-041); enmendada por ADR-131; enmendada por ADR-134 |
| [ADR-008](ADR-008-tableros-derivados.md) | Tableros nuevos/veteranos derivados | Aceptada |
| [ADR-009](ADR-009-score-de-comite.md) | Score de comité por participación relativa | Aceptada (enmendada por ADR-024, ADR-035 y ADR-070); enmendada por ADR-136 |
| [ADR-010](ADR-010-identidad-por-correo-y-otp.md) | Identidad por correo del roster con OTP | Aceptada (enmendada por ADR-034, ADR-039, ADR-050, ADR-051, ADR-113, ADR-114) |
| [ADR-011](ADR-011-autorizacion-en-servidor.md) | Autorización en servidor | Aceptada (enmendada por ADR-051, ADR-058, ADR-072, ADR-082, ADR-089, ADR-112 y ADR-119) |
| [ADR-012](ADR-012-outbox-transaccional.md) | Outbox transaccional; efectos fuera del commit | Aceptada (enmendada por ADR-021, ADR-038, ADR-040, ADR-079, ADR-084, ADR-113 y ADR-118) |
| [ADR-013](ADR-013-formularios-en-la-app.md) | Todo formulario vive en la app | Aceptada (enmendada por ADR-037) |
| [ADR-014](ADR-014-privacidad-por-diseno.md) | Privacidad por diseño (Ley 1581 de 2012) | Aceptada (enmendada por ADR-030, ADR-039, ADR-040, ADR-047, ADR-048, ADR-095); enmendada por ADR-143 |
| [ADR-015](ADR-015-canales.md) | Canales de comunicación | Aceptada (enmendada por ADR-023 y ADR-038) |
| [ADR-016](ADR-016-medios-en-r2.md) | Medios en un bucket privado sin cargar la app | Reemplazada por ADR-022 |
| [ADR-017](ADR-017-admin-kit.md) | Admin kit declarativo | Aceptada (enmendada por ADR-080 y ADR-083) |
| [ADR-018](ADR-018-migracion-desde-ghpoints.md) | Migración desde GHPOINTS por script sobre dump | Aceptada (enmendada por ADR-034, ADR-039, ADR-050) |
| [ADR-019](ADR-019-infraestructura-vercel-neon-r2.md) | Infraestructura: Vercel Pro + Neon + R2 + Resend | Reemplazada por ADR-021 |
| [ADR-020](ADR-020-zona-horaria.md) | UTC en base, America/Bogota en presentación | Aceptada (enmendada por ADR-121) |
| [ADR-021](ADR-021-infraestructura-railway.md) | Infraestructura: Railway en el workspace Pro existente | Aceptada (enmendada por ADR-022, ADR-023 y ADR-032, ADR-039, ADR-040, ADR-085) |
| [ADR-022](ADR-022-medios-prefirmados.md) | Medios: subida directa y entrega por URL prefirmada | Aceptada (enmendada por ADR-034, ADR-039, ADR-050 y ADR-130) |
| [ADR-023](ADR-023-operacion-entornos-respaldo-correo.md) | Operación: entorno de pruebas, copia externa y correo con desbordamiento | Aceptada (enmendada por ADR-038, ADR-039, ADR-050, ADR-115 y ADR-116) |
| [ADR-024](ADR-024-reglas-de-participacion.md) | Reglas de participación confirmadas por la OE | Aceptada (enmendada por ADR-027, ADR-028, ADR-030 y ADR-035); enmendada por ADR-136 |
| [ADR-025](ADR-025-permanencia-scorecard.md) | Permanencia como tablero de criterios configurable por término | Aceptada (enmendada por ADR-026, ADR-027 y ADR-036) |
| [ADR-026](ADR-026-permanencia-por-comite.md) | Permanencia en dos niveles: la OE y el comité | Aceptada (enmendada por ADR-027 y ADR-036) |
| [ADR-027](ADR-027-permanencia-reglas-de-gh.md) | Permanencia: reglas confirmadas por Gestión Humana | Aceptada (enmendada por ADR-028) |
| [ADR-028](ADR-028-permanencia-consecuencias.md) | Permanencia: consecuencias, asambleas obligatorias y evaluación al cierre | Aceptada (enmendada por ADR-036 y ADR-147) |
| [ADR-029](ADR-029-cargos-de-comite-y-roster.md) | Cargos dentro del comité y formato del roster | Aceptada (enmendada por ADR-030 y ADR-058) |
| [ADR-030](ADR-030-perfil-de-egresado.md) | Perfil de egresado (memorial) en lugar de anonimización por plazo | Aceptada (enmendada por ADR-114, ADR-116 y ADR-118) |
| [ADR-031](ADR-031-autogestion-del-miembro.md) | Autogestión del miembro: solicitudes, convocatorias, datos propios, onboarding, reconocimientos, encuestas y panel de la junta | Aceptada (enmendada por ADR-036, ADR-037 y ADR-038) |
| [ADR-032](ADR-032-drizzle-y-esquema-por-modulo.md) | Drizzle como capa de datos y esquema por módulo en TypeScript | Aceptada (enmendada por ADR-079) |
| [ADR-033](ADR-033-contenido-y-medios-fase-1.md) | Contenido editable y medios del portal público (fase 1) | Aceptada (enmendada por ADR-036, ADR-037 y ADR-038, ADR-039, ADR-113, ADR-114, ADR-116) |
| [ADR-034](ADR-034-personas-y-mi-oe-fase-2.md) | Personas, CRM mínimo y Mi OE (fase 2) | Aceptada (enmendada por ADR-035, ADR-037 y ADR-038, ADR-039, ADR-040, ADR-057, ADR-058, ADR-066, ADR-113, ADR-115); enmendada por ADR-143 |
| [ADR-035](ADR-035-participacion-y-gh-points-fase-3.md) | Participación y GH Points (fase 3) | Aceptada (enmendada por ADR-036, ADR-038, ADR-041, ADR-058, ADR-070, ADR-115, ADR-116, ADR-119 y ADR-122); enmendada por ADR-131; enmendada por ADR-136; enmendada por ADR-137 y ADR-147 |
| [ADR-036](ADR-036-permanencia-fase-4.md) | Permanencia (fase 4) | Aceptada (enmendada por ADR-037, ADR-038, ADR-056, ADR-058, ADR-116, ADR-118, ADR-121, ADR-123, ADR-162, ADR-165 y ADR-194) |
| [ADR-037](ADR-037-admision-aliados-y-contactos-fase-5.md) | Admisión, aliados y contactos (fase 5) | Aceptada (enmendada por ADR-038, ADR-039, ADR-046, ADR-050, ADR-056, ADR-060, ADR-115, ADR-116 y ADR-118) |
| [ADR-038](ADR-038-comunicaciones-y-pwa-fase-6.md) | Comunicaciones y PWA (fase 6) | Aceptada (enmendada por ADR-039, ADR-074, ADR-113, ADR-115, ADR-116, ADR-118 y ADR-122); enmendada por ADR-144 |
| [ADR-039](ADR-039-arranque-limpio-fase-7.md) | Arranque limpio en Railway y retiro de GHPOINTS (fase 7) | Aceptada; operación pendiente |
| [ADR-040](ADR-040-carnet-en-billeteras-fase-8.md) | Carnet en Apple Wallet y Google Wallet (fase 8) | Aceptada; implementación y activación pendientes de verificación |
| [ADR-041](ADR-041-wordle-diario-y-cierre-de-puntos.md) | Wordle diario y cierre transaccional de puntos | Aceptada (enmendada por ADR-074, ADR-075 y ADR-119); enmendada por ADR-131 |
| [ADR-042](ADR-042-normativa-completa.md) | Normativa completa y carga verificada de los originales | Aceptada |
| [ADR-043](ADR-043-experiencia-administrativa.md) | Experiencia administrativa adaptable | Aceptada (enmendada por ADR-049, ADR-158, ADR-159 y ADR-164) |
| [ADR-044](ADR-044-experiencia-del-portal-y-mi-oe.md) | Experiencia del portal y Mi OE | Aceptada; implementación verificada (enmendada por ADR-049, ADR-158, ADR-160 y ADR-164) |

| [ADR-045](ADR-045-alta-individual-de-integrante-existente.md) | Alta individual de un integrante existente con historial | Aceptada; operación verificada |


## Plantilla

```markdown
# ADR-0NN: Título

- Estado: Propuesta | Aceptada | Aceptada (enmendada por ADR-0MM) | Reemplazada por ADR-0MM
- Fecha: AAAA-MM-DD
- Relacionadas: ADR-0XX

## Contexto

## Decisión

## Consecuencias

## Frente a GHPOINTS (opcional)

## Enmienda (fecha, ADR-0MM) (solo si aplica)
```
