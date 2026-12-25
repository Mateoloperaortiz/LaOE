import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  unguardedConcurrencyTests,
  unguardedConcurrencyTitles,
} from "../../scripts/lib/test-suite-metrics";
import { driftByKey, expectReasonedOnce, presence, sourceFiles } from "../helpers/ratchet";

// Con una sola conexión abierta en el pool la carrera no llega a darse y la prueba pasa sin el
// candado que nombra: por eso cada una fuerza su cruce con `warmPool` o con
// `tests/helpers/locks.ts` (ADR-124). Es un trinquete que solo mira el archivo y el título: lo que
// demuestra el candado es quitarlo y ver la prueba en rojo.

const INTEGRATION = "tests/integration";

interface Exception {
  path: string;
  title: string;
  reason: string;
}

// Antes de sumar una hay que forzar su cruce (`warmPool`, o `firstThenSecond` si el orden importa)
// y comprobar que cae al quitar su candado. La lista es por título: una prueba nueva en uno de
// estos archivos también cae.
const EXCEPTIONS: Exception[] = [
  {
    path: "tests/integration/bucket-cors.test.ts",
    title: "ocho lanzadores a la vez dejan los ocho orígenes",
    reason:
      "Cada lanzador abre su propia conexión, fuera del pool que `warmPool` calienta, y sin el candado consultivo del CORS la prueba cae (3 de 3 corridas el 2026-10-11).",
  },
  {
    path: "tests/integration/helpers-count-queries.test.ts",
    title: "cuenta por separado las consultas que salen a la vez",
    reason:
      "Prueba el contador `countQueries` y no un candado: las tres consultas no compiten por nada y lo que afirma no depende del orden en que lleguen.",
  },
  {
    path: "tests/integration/wallet-google.test.ts",
    title: "recupera carreras 409 de clase y objeto mediante PATCH y PUT",
    reason:
      "La carrera es contra Google y la pone el servidor falso, que responde 409 a una sola emisión: no hay dos llamadas de la casa que cruzar.",
  },
];

/** Los mismos que lee la fila de `npm run audit:metrics`. */
const testFiles = (dir: string) => sourceFiles(dir, /\.test\.ts$/);

const named = (test: { path: string; title: string }) => `${test.path} › ${test.title}`;

const listDrift = (dir: string) =>
  driftByKey(
    presence(unguardedConcurrencyTitles(testFiles(dir)).map(named)),
    presence(EXCEPTIONS.map(named)),
  );

const unlisted = (dir: string): string[] => listDrift(dir).unlisted;

// Una carrera que no fuerza su cruce: con una sola conexión abierta en el pool pasa aunque
// `creditAs` no tome ningún candado. `crossing` es la línea que llama al ayudante antes de lanzar.
const plantedTest = (helperImport = "", crossing = "") =>
  [
    'import { expect, it } from "vitest";',
    'import { creditAs } from "@/modules/participation";',
    ...(helperImport ? [helperImport] : []),
    'import { truncateAll } from "./db";',
    "",
    'it("dos créditos a la vez dejan uno solo", async () => {',
    "  await truncateAll();",
    ...(crossing ? [`  ${crossing}`] : []),
    "  const settled = await Promise.allSettled([creditAs(actor, input), creditAs(actor, input)]);",
    '  expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);',
    "});",
  ].join("\n");

describe("las pruebas de integración que nombran una simultaneidad", () => {
  it("viven en un archivo que llama a warmPool o a un ayudante de candados, o están en la lista de excepciones", () => {
    expect(unlisted(INTEGRATION)).toEqual([]);
  });

  it("una excepción que ya no hace falta sale de la lista: ninguna sobra", () => {
    expect(listDrift(INTEGRATION).stale).toEqual([]);
  });

  it("cada excepción está una vez y trae su razón en una frase", () => {
    expectReasonedOnce(EXCEPTIONS, named);
  });

  it("la fila de audit:metrics marca lo mismo que la lista de excepciones", () => {
    expect(unguardedConcurrencyTests(testFiles(INTEGRATION))).toEqual({
      tests: EXCEPTIONS.length,
      files: new Set(EXCEPTIONS.map((exception) => exception.path)).size,
    });
  });

  it("un archivo sembrado que dice «a la vez» y lanza dos llamadas sin forzar el cruce cae, también si importa warmPool sin llamarlo, y deja de caer cuando llama a warmPool o a un ayudante de candados", () => {
    const dir = mkdtempSync(join(tmpdir(), "casa-simultaneidad-"));
    const planted = join(dir, "sembrado.test.ts");
    const caught = [`${dir}/sembrado.test.ts › dos créditos a la vez dejan uno solo`];
    try {
      writeFileSync(planted, plantedTest());
      expect(unlisted(dir)).toEqual(caught);

      // Lo que no es un archivo de prueba no cuenta, como en la suite.
      writeFileSync(join(dir, "fixtures.ts"), plantedTest());
      expect(unlisted(dir)).toEqual(caught);

      // Importar el ayudante no fuerza nada: hay que llamarlo.
      writeFileSync(planted, plantedTest('import { warmPool } from "../helpers/pool";'));
      expect(unlisted(dir)).toEqual(caught);

      writeFileSync(
        planted,
        plantedTest('import { warmPool } from "../helpers/pool";', "await warmPool();"),
      );
      expect(unlisted(dir)).toEqual([]);

      writeFileSync(
        planted,
        plantedTest(
          'import { holdCommand } from "../helpers/locks";',
          "const held = await holdCommand(actor, (ctx) => credit(ctx, input));",
        ),
      );
      expect(unlisted(dir)).toEqual([]);

      // Nombrar el ayudante sin importarlo tampoco alcanza.
      writeFileSync(planted, `// Falta warmPool, de ../helpers/pool\n${plantedTest()}`);
      expect(unlisted(dir)).toEqual(caught);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
