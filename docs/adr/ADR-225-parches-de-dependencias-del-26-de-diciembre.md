# ADR-225: Parches de dependencias del 26 de diciembre de 2026

- Estado: Propuesta
- Fecha: 2026-12-26
- Relacionadas: ADR-145, ADR-153 (enmienda su regla 1)

## Contexto

Dependabot marca nueve alertas en el `package-lock.json` de la casa. Todas son de dependencias transitivas:

| Paquete | Llega por | Alertas | Antes | Ahora |
| --- | --- | --- | --- | --- |
| `vite` | `vitest` (desarrollo) | una crítica | 8.3.5 | 8.3.7 |
| `joi` | `passkit-generator` | una alta | 17.13.8 | 17.13.9 |
| `unzipper` | `exceljs` | una alta | 0.10.14 | 0.12.5 |
| `node-forge` | `passkit-generator` | tres medias y dos bajas | 1.4.2 | 1.4.4 |
| `semver` | `sharp` y `dependency-cruiser` | una media | 7.8.5 | 7.8.6 |

ExcelJS no publica desde 2023 y pide `unzipper ^0.10.11`, sin versión corregida en esa rama. Solo lo carga su lector por partes; la casa lee los libros con `workbook.xlsx.load`, que usa JSZip.

## Decisión

1. Subir cada paquete a la menor versión sin alertas, como manda la ADR-145. El lockfile lo genera npm, sin `npm audit fix`.
2. Sumar `exceljs → unzipper@0.12.5` a los overrides acotados de la ADR-153. Se retira cuando ExcelJS declare una versión corregida.
3. Subir el piso del override de `joi` a `^17.13.9` y `dependency-cruiser` a `^18.7.2`, la primera que trae el `semver` corregido.
4. Probar el parche de `unzipper` sobre la copia que carga ExcelJS, en `tests/unit/dependency-security.test.ts`: no escribe en una carpeta vecina con el mismo prefijo y recorre un libro.

## Consecuencias

`npm audit` queda en cero para la casa. Las alertas de `mobile/app` y de `scripts/requirements-normativa.txt` son otro cambio. Publicar esta versión sigue el camino de la ADR-141 y necesita la autorización de Mateo.
