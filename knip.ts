import type { KnipConfig } from "knip";

// knip no lee CSS: este compilador extrae los @import (Tailwind) para que cuenten como uso.
const config: KnipConfig = {
  // Los scripts entran por `package.json` y los de CI por el workflow: uno que nadie invoque aparece
  // como archivo sin uso. Las excepciones se nombran una por una.
  entry: [
    // Medición del generador que cita ADR-078; se corre a mano.
    "scripts/sudoku-bench.ts",
    // Medición de base de la escala (ADR-183): se corre a mano, contra local y contra staging.
    "scripts/measure-scale.ts",
    // Es el único `index.ts` de módulo que es entrada, hasta la decisión abierta 8: knip no analiza
    // los exports de una entrada (ADR-125). `tests/unit/module-public-interface.test.ts` vigila este
    // archivo: una opción nueva o un cambio en `project` se anota también en sus listas
    // `KNIP_OPTIONS` y `KNIP_PROJECT`.
    "src/modules/competition/index.ts",
    "tests/e2e/auth.setup.ts",
    ".railway/**/*.ts",
  ],
  project: ["src/**/*.{ts,tsx,css}", "scripts/**/*.{ts,mjs}", "tests/**/*.ts", ".railway/**/*.ts"],
  compilers: {
    css: (source: string) => [...source.matchAll(/(?<=@)import[^;]+/g)].join("\n"),
  },
  ignoreDependencies: ["pino-pretty"],
  // OpenSSL verifica pases sintéticos; uv ejecuta el extractor Python con dependencias fijadas.
  ignoreBinaries: ["openssl", "uv"],
  ignoreExportsUsedInFile: true,
};

export default config;
