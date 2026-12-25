# ADR-211. Mi OE en teléfonos y tabletas

- Estado aceptada (enmendada por ADR-214). En implementación desde el 2026-11-21.
- Relacionadas con esta decisión están las ADR-048, 051, 158, 159, 160, 163, 168, 184 y 188.

Mateo pidió que la aplicación conserve el aspecto del rediseño en iPhone, Android, iPad y tabletas Android. El piloto de noviembre probó la lectura del QR y la apertura de la casa desde Expo. La aplicación instalable necesita además conservar la sesión, la navegación, las partidas y los permisos de cada persona.

## Decisión

La aplicación en `mobile/app` usa Expo SDK 58 y React Native 0.88. Ambas plataformas comparten las vistas, los textos y el diseño. El ancho disponible determina la composición, también cuando la persona divide la pantalla de una tableta. El sistema operativo atiende el teclado, los permisos, la cámara y la navegación de vuelta. Usamos compilaciones propias para comprobar esas integraciones. [Expo SDK 58](https://expo.dev/sdk/58)

Mi OE conserva sus cinco destinos, el acento naranja de Asistencia y la navegación de egresados. El trabajo de campo pertenece a la Operación según ADR-168. Las pantallas que la persona usa a diario conservan los colores, tipografía y jerarquía del rediseño en ambos sistemas.

Los clientes consumen `/api/mobile` en la casa. Cada lectura y comando identifica a la persona por su sesión. El servidor determina el acceso de egresados, el consentimiento vigente y los permisos del recurso. Las respuestas privadas llevan `Cache-Control: private, no-store`. El registro de asistencia comparte su validación y sus estados con la web.

Los juegos dibujan el tablero y procesan los gestos en el dispositivo. Los motores puros y los contratos TypeScript de participación pueden usarse en ambas interfaces. La acreditación, los límites del día y la verificación de los resultados corresponden al mismo dominio y al mismo ledger.

Los teléfonos usan una barra inferior y las tabletas una barra lateral. Al abrir un detalle con espacio suficiente, el panel principal sigue visible. Las superficies, los nombres de las fuentes y el orden de acciones corresponden al mismo rediseño. El botón central de Asistencia conserva el naranja de la OE.

Las tareas de campo tienen controles nativos. El anfitrión puede guardar temporalmente, en el dispositivo, lecturas de carnets por operador y ocasión y sincronizarlas sin duplicar registros. La consola ofrece el QR rotativo, los resultados autorizados y la impresión del informe mediante el diálogo del sistema. Las demás herramientas administrativas de escritorio abren el sitio de Operación con sus permisos habituales.

## Ingreso y carnet

La junta emite los mismos enlaces de activación y recuperación que en la web. La persona abre el enlace HTTPS o lo pega en Ingresar. Mi OE consulta el nombre y la clase de enlace y envía la contraseña al comando de identidad. El enlace se consume en esa transacción. El cliente conserva el token del enlace en memoria y guarda la sesión recordada en Keychain o Keystore.

La asociación se configura para el dominio HTTPS de `EXPO_PUBLIC_CASA_ORIGIN` y el identificador `com.oeeafit.mioe`. La casa publica `/.well-known/apple-app-site-association` con el prefijo de la aplicación firmada en `MOBILE_IOS_APP_PREFIX`. Publica `/.well-known/assetlinks.json` con las huellas SHA-256 de la firma de distribución en `MOBILE_ANDROID_CERT_SHA256`. Ambas respuestas se sirven por HTTPS. El sistema abre las rutas de activación, asistencia y Mi OE. El esquema `mioe://a/` se reserva para el QR de asistencia. La asociación pública se comprueba después de desplegar el dominio y firmar el binario con los identificadores de la OE. [Dominios asociados de Apple](https://developer.apple.com/documentation/xcode/supporting-associated-domains) · [Asociaciones en Android](https://developer.android.com/training/app-links/configure-assetlinks)

El carnet conserva la disponibilidad y el estado de los pases del dominio de billeteras. iOS presenta el archivo firmado con PassKit cuando el equipo admite agregar pases. Google Wallet abre la URL firmada del emisor. El QR de la billetera puede revocarse desde el carnet previa confirmación. Las credenciales de emisión continúan en el backend. [Presentación de un pase con PassKit](https://developer.apple.com/documentation/passkit/pkaddpassesviewcontroller)

## Comprobación

La revisión compara un mismo recorrido y los mismos datos sintéticos en las cuatro configuraciones. Incluye tema claro y oscuro, texto grande, teclado, rotación, pérdida de conexión y recuperación de la sesión. El tiempo de arranque y la fluidez de listas y juegos se miden en compilaciones optimizadas. Las mediciones en simuladores deben identificarse como tales.

## Enmienda del 2026-11-22

La [ADR-214](ADR-214-mi-oe-de-escritorio-en-tabletas.md) adopta la barra superior del escritorio y precisa cuándo una ficha comparte el espacio con Hoy o con Asistencia.
