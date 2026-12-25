import {
  countSolutions,
  generateSudoku,
  SUDOKU_MAX_ATTEMPTS,
} from "../src/modules/participation/domain/sudoku-generator";
import { SUDOKU_DIFFICULTIES } from "../src/modules/participation/sudoku-engine";
import { sha256Hex } from "../src/shared/lib/sha256";
import { percentile } from "./lib/percentile";

// Medición del generador del Sudoku (ADR-078). Las semillas salen de un contador, así dos corridas
// miden lo mismo.
// Uso: node --import tsx scripts/sudoku-bench.ts [semillas por dificultad] [muestras de unicidad]

const seeds = Number(process.argv[2] ?? 2000);
const uniquenessSamples = Number(process.argv[3] ?? 300);

function seedFor(difficulty: string, index: number): string {
  return sha256Hex(`${difficulty}:${index}`).slice(0, 16);
}

function summary(values: number[], digits: number): string {
  const sorted = [...values].sort((a, b) => a - b);
  return [0.5, 0.99, 1].map((fraction) => percentile(sorted, fraction).toFixed(digits)).join(" / ");
}

process.stdout.write(
  `Semillas por dificultad: ${seeds}; tope de intentos: ${SUDOKU_MAX_ATTEMPTS}\n`,
);
for (const difficulty of SUDOKU_DIFFICULTIES) {
  const elapsed: number[] = [];
  const attempts: number[] = [];
  const givens: number[] = [];
  let exhausted = 0;
  let ambiguous = 0;
  for (let index = 0; index < seeds; index += 1) {
    const before = performance.now();
    const board = generateSudoku(seedFor(difficulty, index), difficulty);
    elapsed.push(performance.now() - before);
    if (!board) {
      exhausted += 1;
      continue;
    }
    attempts.push(board.attempts);
    givens.push(81 - (board.givens.match(/0/g)?.length ?? 0));
    if (index < uniquenessSamples && countSolutions(board.givens, 2) !== 1) {
      ambiguous += 1;
    }
  }
  process.stdout.write(
    `${[
      difficulty.padEnd(6),
      `ms p50/p99/máx ${summary(elapsed, 1)}`,
      `intentos ${summary(attempts, 0)}`,
      `dadas ${summary(givens, 0)} (mín ${Math.min(...givens)})`,
      `agotadas ${exhausted}`,
      `ambiguos ${ambiguous}/${Math.min(seeds, uniquenessSamples)}`,
    ].join(" · ")}\n`,
  );
}
