# Mi OE para teléfonos y tabletas

El cliente Expo comparte las pantallas del rediseño entre iOS y Android. La casa digital sirve los datos, verifica los permisos y registra las acciones en su base habitual.

## Ejecutar en local

Arranca primero el backend siguiendo el README de la casa. Dentro de esta carpeta, instala las dependencias y compila para el simulador o emulador elegido. Sustituye el puerto por el que esté usando la casa.

```sh
npm ci
EXPO_PUBLIC_CASA_ORIGIN=http://127.0.0.1:3000 npm run ios
EXPO_PUBLIC_CASA_ORIGIN=http://10.0.2.2:3000 npm run android
```

En un equipo físico usa un origen HTTPS alcanzable desde el equipo. La configuración por defecto apunta a `https://oeeafit.com`. El backend de ese origen debe incluir las rutas `/api/mobile`. iOS se compila con Xcode y CocoaPods. Android se compila con la cadena de herramientas de Android Studio. El proyecto nativo se genera a partir de la configuración Expo y los plugins del repositorio.

`npm run typecheck` comprueba los tipos del cliente. `npm test` ejecuta los casos de rutas, recursos y cola de asistencia. Si cambian los textos del catálogo, `npm run copy:sync` actualiza los que lleva la aplicación.

## Qué se puede hacer en la app

Hoy, Agenda, Asistencia, Juegos y Yo tienen los mismos destinos en ambos sistemas. La agenda abre la actividad y el registro de asistencia. Desde Yo se accede al directorio, los comités, la normativa, los álbumes privados, las solicitudes, el inventario y los ajustes. Los cinco juegos comparten sus motores con la casa y sincronizan resultados por cuenta. Los egresados ven las secciones habilitadas para su red.

En **Agenda → Deportes OE** puedes seguir un partido u ofrecerte para llevar su marcador. Busca **Próximo partido** en la galería de widgets de Mi OE para añadirlo a la pantalla de inicio. Si recogiste material o hiciste la reserva, en **Inventario → Mis reservas** puedes activar el aviso local de devolución. La configuración de distribución de las superficies deportivas está en [ADR-213](../../docs/adr/ADR-213-partidos-y-devoluciones-en-el-telefono.md).

En Operación, quien tiene permiso puede registrar carnets incluso al perder la conexión, administrar la ocasión y sus consultas, revisar solicitudes, registrar entregas y devoluciones, o actuar como juez. Los destinos administrativos de escritorio abren su página web desde el botón «Abrir en el navegador». El navegador utiliza su propia sesión.

En el emulador Android, si el almacén de pruebas firma direcciones con `127.0.0.1:3900`, `adb reverse tcp:3900 tcp:3900` permite usar la dirección firmada original para las fotos.

## Funciones del sistema

La cámara lee el QR de asistencia. Keychain o Keystore guardan la sesión cuando se elige recordarla. La persona puede escanear y guardar su carnet en la billetera disponible para su equipo. Los enlaces de activación y las notificaciones necesitan la asociación y las credenciales del dominio en el entorno donde se distribuye el binario. [Decisión de arquitectura](../../docs/adr/ADR-211-mi-oe-en-telefonos-y-tabletas.md) · [Configuración de notificaciones](../../docs/adr/ADR-212-notificaciones-nativas-por-sesion.md)
