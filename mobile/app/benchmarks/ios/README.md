# Medición en iPhone y iPad

Se necesita Xcode, un simulador encendido, la compilación Release de Mi OE instalada y una sesión de pruebas recordada. El backend se ejecuta con los datos sintéticos de la suite E2E. Usa la misma cuenta y el mismo backend al comparar dispositivos. Los comandos de abajo parten de esta carpeta. La gema `xcodeproj` viene con CocoaPods.

```sh
export OE_BENCH_DEVICE='<UDID del simulador>'
export OE_BENCH_OUTPUT="$(mktemp -d)"
ruby project.rb "$OE_BENCH_OUTPUT"
xcrun simctl ui "$OE_BENCH_DEVICE" appearance light
xcrun simctl ui "$OE_BENCH_DEVICE" content_size large

xcodebuild -project "$OE_BENCH_OUTPUT/MiOEBenchmark.xcodeproj" \
  -scheme MiOEBenchmark -configuration Release -destination "id=$OE_BENCH_DEVICE" \
  -derivedDataPath "$OE_BENCH_OUTPUT/build" -parallel-testing-enabled NO \
  -resultBundlePath "$OE_BENCH_OUTPUT/rendimiento.xcresult" CODE_SIGN_IDENTITY=- test
xcrun xcresulttool get test-results metrics --path "$OE_BENCH_OUTPUT/rendimiento.xcresult" \
  > "$OE_BENCH_OUTPUT/mediciones.json"
```

`testLaunch` usa `XCTApplicationLaunchMetric(waitUntilResponsive: true)` con cinco lanzamientos medidos. Xcode arranca un proceso nuevo y conserva los datos. El intervalo termina con la primera presentación responsiva del sistema. `testScrolling` registra cinco recorridos en sentidos opuestos en la lista de Yo con `XCTOSSignpostMetric.scrollingAndDecelerationMetric`. Su duración incluye el desplazamiento por inercia. Apple devuelve las métricas disponibles en ese destino. Un dispositivo físico compatible permite además perfilar los frames con Animation Hitches.

Para comprobar la composición oscura con Dynamic Type se puede repetir solo el giro. La prueba abre Agenda y regresa a Hoy en horizontal y vertical, recorre también Yo, desplazando la barra cuando hace falta, y adjunta ambas orientaciones al resultado.

```sh
xcrun simctl ui "$OE_BENCH_DEVICE" appearance dark
xcrun simctl ui "$OE_BENCH_DEVICE" content_size accessibility-large
xcodebuild -project "$OE_BENCH_OUTPUT/MiOEBenchmark.xcodeproj" \
  -scheme MiOEBenchmark -configuration Release -destination "id=$OE_BENCH_DEVICE" \
  -derivedDataPath "$OE_BENCH_OUTPUT/build" -parallel-testing-enabled NO \
  -resultBundlePath "$OE_BENCH_OUTPUT/accesibilidad.xcresult" \
  -only-testing:MiOEBenchmark/MiOEBenchmark/testRotation CODE_SIGN_IDENTITY=- test-without-building
xcrun xcresulttool export attachments --test-id 'MiOEBenchmark/testRotation()' \
  --path "$OE_BENCH_OUTPUT/accesibilidad.xcresult" --output-path "$OE_BENCH_OUTPUT/capturas"
```

Para complementar las mediciones de XCTest en simulador, `cadence.py` registra tres arrastres de 84 movimientos en 1,4 segundos con AXe y CoreSimulator. FFmpeg elimina las imágenes repetidas de la región central del contenido y el script calcula los intervalos entre cambios visibles. Los tres videos permiten revisar cada medición. La frecuencia del emulador, la carga del Mac, el gesto automatizado y la codificación intervienen en el resultado. [Métricas de rendimiento de XCTest](https://developer.apple.com/documentation/xctest/performance-tests) · [AXe](https://github.com/cameroncooke/AXe)

```sh
xcrun simctl ui "$OE_BENCH_DEVICE" appearance light
xcrun simctl ui "$OE_BENCH_DEVICE" content_size large
python3 cadence.py "$OE_BENCH_DEVICE" "$OE_BENCH_OUTPUT/gestos" --axe /ruta/a/axe
```
