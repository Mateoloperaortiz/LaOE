# ADR-213. Partidos de la OE y devoluciones en el teléfono

Aceptada el 21 de noviembre de 2026. Amplía las ADR-150, 197, 211 y 212.

## Partidos

La programación deportiva usa la ocasión de categoría `ATHLETIC_MATCH`. Quien programa la ocasión puede indicar el deporte, el rival y si se cuentan puntos o sets. La fecha y la cancha vienen de la agenda. Los partidos creados antes de la migración 0095 conservan su título, fecha y lugar. Cada miembro ve los partidos publicados que le corresponden por audiencia.

Desde Agenda se abre Deportes OE. En la ficha cualquier miembro habilitado para participar puede ofrecerse a llevar el marcador. La base asigna una sola persona y comprueba la revisión en cada escritura. Tomar el turno deja el partido programado. Desde la hora de inicio, la persona a cargo puede abrir la transmisión, sumar, corregir o cerrar con el resultado. También puede publicar el resultado final directamente si nadie transmitió. En voleibol se guardan los sets de cada equipo y los puntos del set en juego.

## Pantalla de inicio y pantalla bloqueada

El widget abre la ficha con `mioe://deportes/{id}` o la lista con `mioe://deportes`. Lee próximos partidos con una credencial destinada a esa lectura, vinculada a la sesión. El teléfono conserva la programación para mostrarla sin red y renueva la copia al volver a Mi OE y cuando el sistema le permite actualizar el widget.

Al seguir un partido, Mi OE puede mostrar su marcador en la pantalla bloqueada de esa persona. El estado publicado y la revisión alimentan tanto ActivityKit como la notificación Android. El servidor usa el outbox para entregar el estado vigente a los teléfonos con seguimiento y sesión válida. El inicio remoto de ActivityKit requiere iOS 17.2 o posterior. La clave que recibe iOS con ese inicio permite registrar el token de actualización de esa actividad. Android actualiza una sola notificación por partido. Las versiones compatibles pueden promoverla a Live Update. [ActivityKit](https://developer.apple.com/documentation/activitykit/starting-and-updating-live-activities-with-activitykit-push-notifications) · [Live Updates de Android](https://developer.android.com/develop/ui/views/notifications/live-update)

La distribución iOS necesita App Groups para `group.com.oeeafit.mioe.sports` tanto en la app como en la extensión `com.oeeafit.mioe.deportes`. El build admite `OE_APPLE_TEAM_ID`. La configuración de firma, APNs y Firebase por entorno está en [ADR-212](ADR-212-notificaciones-nativas-por-sesion.md).

## Devoluciones

Desde Mis reservas, quien solicitó el préstamo o figura como responsable de recogerlo puede programar un aviso en su teléfono 30 minutos antes de la devolución. El sistema operativo conserva la notificación y puede entregarla con la app cerrada y sin conexión. Al conocer un cambio de fecha, una devolución completa o una salida de la cuenta, la app reconcilia el aviso local. La devolución parcial mantiene el recordatorio mientras haya material pendiente. El préstamo usa su fecha efectiva de devolución. Los avisos de la casa a los responsables siguen su propio calendario.
