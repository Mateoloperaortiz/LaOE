# ADR-212. Notificaciones nativas por sesión

En implementación desde el 21 de noviembre de 2026. Amplía las decisiones ADR-038, ADR-144, ADR-166 y ADR-211.

## Entrega

Mi OE usa el token nativo del sistema operativo. El backend llama directamente a Apple Push Notification service por HTTP/2 o a Firebase Cloud Messaging por HTTP v1. El dispositivo solicita permisos al tocar el control de notificaciones en Ajustes. Cada aviso contiene el nombre de la aplicación, la etiqueta «Avisos» y la ruta del centro de avisos. El texto personalizado, los datos académicos y los enlaces individuales se consultan dentro de la casa con sesión.

El bus conserva las preferencias, el vencimiento del evento y el resultado por dispositivo. Los reintentos del outbox toman los destinatarios que siguen pendientes. Una respuesta APNs Unregistered o BadDeviceToken, o una respuesta FCM UNREGISTERED, retira la suscripción. Una incidencia de red, un 429 o un fallo de servidor participan del reintento existente.

La migración 0093 vincula la suscripción nativa a una sesión con borrado en cascada. Quitar la sesión, incluso al cambiar la contraseña o cerrar las demás, quita su suscripción. La vista de Comunicaciones de la migración 0094 expone el identificador de la suscripción y el vencimiento de su sesión. El envío descarta las vencidas aunque siga pendiente su limpieza en PostgreSQL. Un token nuevo sustituye el anterior de la misma sesión. El mismo dispositivo puede volver a asociarse al mismo titular después de ingresar otra vez. PostgreSQL hace cumplir la unicidad y el tope existente se cuenta bajo el mismo candado que Web Push. Las vistas que necesitan identificar el dispositivo reciben una huella del token. Los registros de auditoría identifican la fila.

## Configuración

- **Apple**. Habilitar Push Notifications para el identificador del binario y usar un perfil que incluya la capacidad. La compilación configura el entorno con `OE_APNS_ENVIRONMENT`. En el backend configurar `APNS_TEAM_ID`, `APNS_KEY_ID`, `APNS_KEY_BASE64` (archivo .p8 en base64), `APNS_BUNDLE_ID` y `APNS_ENVIRONMENT`. El entorno **sandbox** se corresponde con una firma de desarrollo y **production** con TestFlight o App Store. El servidor firma ES256 y reutiliza conexión y token. [Autorización de APNs](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns) · [Envío por APNs](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns)
- **Android**. Registrar el paquete de la app en Firebase, habilitar Cloud Messaging v1 y proporcionar el archivo de configuración al compilar mediante `GOOGLE_SERVICES_JSON`. En el backend configurar `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` y `FCM_KEY_BASE64` con la clave PEM de una cuenta de servicio habilitada para enviar al proyecto. El servidor guarda en memoria el token OAuth de corta duración. [Autorización y envío a FCM](https://firebase.google.com/docs/cloud-messaging/send/v1-api) · [Errores de FCM](https://firebase.google.com/docs/cloud-messaging/error-codes)

Las variables son opcionales por plataforma. Ajustes consulta la disponibilidad del entorno antes de ofrecer el registro. Para comprobar entrega pública hacen falta una instalación firmada, el permiso del sistema, su token nativo y las credenciales del proyecto correspondiente.

## Verificación local

Las pruebas de integración ejercitan registro, rotación, límite de titular, eliminación por cierre de sesión, reserva de entregas y reintento con PostgreSQL. Las unitarias usan claves efímeras y transportes simulados para verificar el JWT de Apple, el intercambio OAuth de Google, el formato de cada payload y los errores que identifican un dispositivo retirado. En el iPad simulado se anunció la disponibilidad del proveedor mediante un proxy de pruebas. Desde Ajustes se abrió y aceptó el permiso del sistema. Con la app en segundo plano, `xcrun simctl push` presentó un banner y al tocarlo se abrió la bandeja autenticada de Avisos. Para repetirlo se usa el identificador `com.oeeafit.mioe` con este payload de prueba.

```json
{"aps":{"alert":{"title":"Mi OE","body":"Avisos"},"sound":"default"},"body":{"path":"/app/avisos"}}
```

Expo Notifications SDK 58 lee los datos personalizados de una notificación remota de iOS en `userInfo.body`. FCM transmite la ruta como `message.data.path`. La prueba local ejercita el sistema de recepción y la interfaz. La entrega desde los servidores públicos queda pendiente de las credenciales de la OE y de una instalación firmada.
