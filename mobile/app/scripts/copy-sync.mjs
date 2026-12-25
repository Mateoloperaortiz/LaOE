// Produce solo el texto que el cliente nativo usa, desde el catálogo que mantiene la casa.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = fs.readFileSync(path.join(root, "../../docs/14-copy-y-textos.md"), "utf8");
const catalog = new Map(
  source
    .split("\n")
    .filter((line) => /^\| T-\d+ \|/.test(line))
    .map((line) => {
      const [, code, , text] = line
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim().replaceAll("\\|", "|"));
      return [code, text.replaceAll("**", "")];
    }),
);
const files = fs
  .readdirSync(path.join(root, "src"), { recursive: true })
  .filter((name) => /\.tsx?$/.test(name));
const used = new Set();
for (const file of [
  "../App.tsx",
  "../../../src/shared/sport-surface.ts",
  "../../../src/modules/participation/denial-copy.ts",
  ...files,
]) {
  const code = fs.readFileSync(path.join(root, "src", file), "utf8");
  for (const [textCode] of code.matchAll(/T-\d+/g)) used.add(textCode);
}
const subset = Object.fromEntries(
  [...used].sort().map((code) => {
    if (!catalog.has(code)) throw new Error(`Falta ${code}`);
    return [code, catalog.get(code)];
  }),
);
function writeOrCheck(file, value) {
  const target = path.join(root, file);
  if (process.argv.includes("--check")) {
    if (fs.readFileSync(target, "utf8") !== value) throw new Error("Ejecuta npm run copy:sync");
  } else fs.writeFileSync(target, value);
}
writeOrCheck("src/copy.generated.json", `${JSON.stringify(subset, null, 2)}\n`);

// El selector de widgets del sistema se dibuja antes de cargar JavaScript.
const sportResources = {
  sports_widget_name: "T-5260",
  sports_widget_description: "T-5261",
  sports_empty: "T-5262",
  sports_channel: "T-5263",
};
const entries = Object.entries(sportResources).map(([name, code]) => {
  const text = catalog.get(code);
  if (!text) throw new Error(`Falta ${code}`);
  return { name, code, text };
});
writeOrCheck(
  "targets/DeportesOE/Localizable.strings",
  `${entries.map(({ code, text }) => `"${code}" = ${JSON.stringify(text)};`).join("\n")}\n`,
);
writeOrCheck(
  "modules/oe-sports/android/src/main/res/values/strings.xml",
  "<resources>\n" +
    entries
      .map(
        ({ name, text }) =>
          `  <string name="${name}">${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</string>`,
      )
      .join("\n") +
    "\n</resources>\n",
);
