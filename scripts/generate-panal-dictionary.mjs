import { normalizeGameWord } from "../src/modules/participation/game-word.ts";
import { sha256Hex } from "../src/shared/lib/sha256.ts";
import {
  allowedWords,
  ENGINE,
  publish,
  serialize,
  sourceFiles,
  sources,
  sourcesText,
  wordleData,
} from "./lib/spanish-dictionary.mjs";

// Generación editorial, nunca importada por la app.
const versions = [
  {
    version: "rla-es-2.9-panal-v1",
    frequencyLimit: 20000,
    min: 25,
    max: 80,
    target: 45,
    minimumPuzzles: 180,
    orderedCheckpoints: false,
  },
  {
    version: "rla-es-2.9-panal-v2",
    frequencyLimit: 50000,
    min: 20,
    max: 30,
    target: 25,
    minimumPuzzles: 120,
    orderedCheckpoints: true,
  },
];

const allowed = allowedWords(/^[A-ZÑ]{4,32}$/);
const signature = (word) => [...new Set(word)].sort().join("");
const byLetters = new Map();
for (const word of allowed) {
  const key = signature(word);
  if (key.length > 7) continue;
  if (!byLetters.has(key)) byLetters.set(key, []);
  byLetters.get(key).push(word);
}
const wordScore = (word) =>
  (word.length === 4 ? 1 : word.length) + (signature(word).length === 7 ? 7 : 0);
for (const config of versions) {
  const { version } = config;
  const frequent = sourceFiles
    .get("sources/frequencywords-es-2018-50k.txt")
    .trim()
    .split("\n")
    .slice(0, config.frequencyLimit)
    .map((line) => normalizeGameWord(line.split(" ")[0]));
  const candidates = [
    ...new Set(
      frequent
        .filter((word) => allowed.has(word) && word.length <= 12 && signature(word).length === 7)
        .map(signature),
    ),
  ];
  const puzzles = [];
  for (const letters of candidates) {
    const words = [];
    // Las 127 combinaciones no vacías de las siete letras; evita recorrer el corpus por tablero.
    for (let bits = 1; bits < 128; bits += 1) {
      const key = [...letters].filter((_, index) => bits & (1 << index)).join("");
      words.push(...(byLetters.get(key) ?? []));
    }
    const options = [...letters]
      .map((center) => ({ center, words: words.filter((word) => word.includes(center)).sort() }))
      .filter((option) => option.words.length >= config.min && option.words.length <= config.max)
      .filter((option) => {
        if (!config.orderedCheckpoints) return true;
        const scores = option.words.map(wordScore).sort((a, b) => b - a);
        return (
          scores.slice(0, 9).reduce((sum, n) => sum + n, 0) <
          Math.ceil(scores.reduce((sum, n) => sum + n, 0) * 0.7)
        );
      });
    // Un único centro por conjunto evita repetir las mismas letras en días cercanos.
    options.sort(
      (a, b) =>
        Math.abs(a.words.length - config.target) - Math.abs(b.words.length - config.target) ||
        a.center.localeCompare(b.center, "es"),
    );
    const selected = options[0];
    if (selected) puzzles.push({ id: `${letters}-${selected.center}`, letters, ...selected });
  }
  puzzles.sort((a, b) => sha256Hex(version + a.id).localeCompare(sha256Hex(version + b.id)));
  if (puzzles.length < config.minimumPuzzles)
    throw new Error(`Catálogo insuficiente: ${puzzles.length}`);
  const data = serialize(puzzles);
  const manifest = {
    version,
    generator: "scripts/generate-panal-dictionary.mjs",
    engine: ENGINE,
    puzzleCount: puzzles.length,
    dictionaryWords: allowed.size,
    normalization: "NFC; ÁÉÍÓÚÜ → AEIOUU; Ñ distinta de N; 4–32 letras; flexiones permitidas",
    sourceManifest: sha256Hex(sourcesText),
    sources,
    outputs: { "puzzles.json": sha256Hex(data) },
  };
  await publish(
    version,
    new URL(`../panal/versions/${version}/`, wordleData),
    { "puzzles.json": data, "manifest.json": serialize(manifest) },
    `${puzzles.length} tableros`,
  );
}
