import { readFile } from "node:fs/promises";
import { normalizeGameWord } from "../src/modules/participation/game-word.ts";
import {
  allowedWords,
  ENGINE,
  expandedForms,
  flagRemapping,
  hash,
  publish,
  root,
  serialize,
  sources,
  sourcesText,
} from "./lib/spanish-dictionary.mjs";

// Generación editorial, nunca importada por la app.
const VERSION = "rla-es-2.9-oe-v1";
const FIVE_LETTERS = /^[A-ZÑ]{5}$/;

const allowed = allowedWords(FIVE_LETTERS);
const baseCount = allowed.size;

const additionsText = await readFile(new URL("accepted-additions.json", root), "utf8");
const additions = JSON.parse(additionsText);
for (const addition of additions) {
  if (
    !FIVE_LETTERS.test(addition.word) ||
    addition.word !== normalizeGameWord(addition.word) ||
    !addition.source
  ) {
    throw new Error(`Ampliación sin normalizar o sin fuente: ${addition.word}`);
  }
  allowed.add(addition.word);
}

const reviewedText = await readFile(new URL("answers-reviewed.txt", root), "utf8");
const excludedText = await readFile(new URL("answers-excluded.txt", root), "utf8");
const parseWords = (text) => text.split(/\r?\n/).filter((line) => line && !line.startsWith("#"));
const answers = parseWords(reviewedText);
const excluded = new Set(parseWords(excludedText));
if (new Set(answers).size !== answers.length) throw new Error("Hay respuestas duplicadas.");
for (const answer of answers) {
  if (!FIVE_LETTERS.test(answer) || answer !== normalizeGameWord(answer) || !allowed.has(answer)) {
    throw new Error(`Respuesta no válida en el diccionario: ${answer}`);
  }
  if (excluded.has(answer)) throw new Error(`Respuesta excluida en la revisión: ${answer}`);
}
if (allowed.size < 9_000 || answers.length < 1_000) {
  throw new Error("Se requieren al menos 9.000 intentos y 1.000 respuestas revisadas.");
}

const allowedData = serialize([...allowed].sort());
const answersData = serialize(answers.toSorted());
const manifest = {
  version: VERSION,
  generator: "scripts/generate-wordle-dictionary.mjs",
  engine: ENGINE,
  normalization: "NFC; mayúsculas; ÁÉÍÓÚÜ → AEIOUU; Ñ distinta de N; cinco letras A-ZÑ",
  expandedForms: expandedForms.length,
  baseAllowedCount: baseCount,
  allowedCount: allowed.size,
  answerCount: answers.length,
  flagRemapping,
  inputs: {
    sourceManifest: hash(sourcesText),
    reviewedAnswers: hash(reviewedText),
    excludedAnswers: hash(excludedText),
    acceptedAdditions: hash(additionsText),
  },
  outputs: { "allowed.json": hash(allowedData), "answers.json": hash(answersData) },
  sources,
};

await publish(
  VERSION,
  new URL(`versions/${VERSION}/`, root),
  {
    "allowed.json": allowedData,
    "answers.json": answersData,
    "manifest.json": serialize(manifest),
  },
  `${allowed.size} intentos, ${answers.length} respuestas`,
);
