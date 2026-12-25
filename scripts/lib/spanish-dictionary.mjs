import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import nspell from "nspell";
import { normalizeGameWord } from "../../src/modules/participation/game-word.ts";

// Lo que comparten los generadores del Wordle y del Panal: las fuentes con su SHA-256 fijado, el
// diccionario RLA-ES expandido y cómo se escribe o se verifica cada archivo. No usa la red.
export const root = new URL("../../src/modules/participation/data/wordle/", import.meta.url);
export const ENGINE = "nspell@2.1.5";
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const serialize = (value) => `${JSON.stringify(value, null, 2)}\n`;

const require = createRequire(import.meta.url);
if (`nspell@${require("nspell/package.json").version}` !== ENGINE) {
  throw new Error("La expansión requiere exactamente nspell 2.1.5.");
}

export const sourcesText = await readFile(new URL("source-manifest.json", root), "utf8");
export const sources = JSON.parse(sourcesText);
export const sourceFiles = new Map();
for (const source of sources.files) {
  const bytes = await readFile(new URL(source.file, root));
  if (hash(bytes) !== source.sha256) {
    throw new Error(`La fuente ${source.file} no coincide con su SHA-256 fijado.`);
  }
  sourceFiles.set(source.file, bytes.toString("utf8"));
}

let aff = sourceFiles.get("sources/rla-es-2.9.aff");
let dic = sourceFiles.get("sources/rla-es-2.9.dic");
if (!aff || !dic) throw new Error("Faltan las fuentes RLA-ES.");

// nspell 2.1.5 separa flags UTF-8 con split(''), que rompe pares sustitutos.
// El remapeo conserva las clases completas, incluso ☎ + selector de variante.
export const flagRemapping = ["☎️", "🏅", "📏", "🔍", "🔭", "💯", "🥇", "🧠"].map((flag, index) => ({
  flag,
  replacement: String.fromCodePoint(0xe000 + index),
}));
const directives = new Set(["SET", "FLAG", "TRY", "REP", "MAP", "PFX", "SFX"]);
for (const line of aff.split("\n")) {
  if (!line.trim() || line.startsWith("#")) continue;
  const [directive, flag] = line.split(/\s+/);
  if (!directives.has(directive)) throw new Error(`Directiva no revisada: ${directive}`);
  if (
    (directive === "PFX" || directive === "SFX") &&
    flag.length > 1 &&
    !flagRemapping.some((entry) => entry.flag === flag)
  ) {
    throw new Error(`Flag Unicode no revisado: ${flag}`);
  }
}
for (const { flag, replacement } of flagRemapping) {
  if (aff.includes(replacement) || dic.includes(replacement)) {
    throw new Error("La fuente ya usa un carácter reservado para remapeo.");
  }
  aff = aff.replaceAll(flag, replacement);
  dic = dic.replaceAll(flag, replacement);
}

// data es interna: fijamos versión, fuentes y conteos; no la usamos en runtime.
export const expandedForms = Object.keys(nspell({ aff, dic }).data);

/** Las formas que no son nombre propio, normalizadas, que cumplen el patrón del juego. */
export const allowedWords = (pattern) =>
  new Set(
    expandedForms
      .filter((word) => word === word.toLowerCase())
      .map(normalizeGameWord)
      .filter((word) => pattern.test(word)),
  );

const check = process.argv.includes("--check");

/** Escribe los archivos de una versión o, con `--check`, comprueba que ya sean esos. */
export async function publish(version, output, files, summary) {
  if (!check) await mkdir(output, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    const path = new URL(name, output);
    if (!check) await writeFile(path, content);
    else if ((await readFile(path, "utf8")) !== content)
      throw new Error(`Dataset desactualizado: ${fileURLToPath(path)}`);
  }
  process.stdout.write(`${check ? "Verificado" : "Generado"} ${version}: ${summary}.\n`);
}
