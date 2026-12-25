import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import durations from "./e2e-durations.json" with { type: "json" };
import {
  durationCoverage,
  durationsFromResult,
  durationsFromResults,
  E2E_SHARDS,
  listSpecFiles,
  parseShard,
  partitionFiles,
} from "./e2e-partition.mjs";
import integrationDurations from "./integration-durations.json" with { type: "json" };
import {
  durationsFromVitestReport,
  durationsFromVitestReports,
  INTEGRATION_SHARDS,
  integrationFileOf,
  integrationPartitions,
  listIntegrationFiles,
} from "./integration-partition.mjs";
import { classifyPaths, comparisonBase, verifyJobs } from "./policy.mjs";
import {
  findPromotionEvidence,
  findTreeEvidence,
  promotionHead,
  REPOSITORY,
  reuseHead,
  verifyEvidence,
  verifyTreeEvidence,
} from "./promotion.mjs";
import { verifyE2eReports, verifyIntegrationReports, verifyVitestReport } from "./reports.mjs";
import { readSmokeDeployment } from "./smoke-context.mjs";
import { runVitestGated } from "./vitest-gate.mjs";

const VITEST = fileURLToPath(new URL("../../node_modules/vitest/vitest.mjs", import.meta.url));
const FULL_SUITE = "se ejecuta toda la suite.";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
const print = (text) => process.stdout.write(`${text}\n`);
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trimEnd();
const output = (name, value) => {
  print(`${name}=${value}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
};
const summary = (text) => {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
};
const message = (error) => (error instanceof Error ? error.message : String(error));

/** Las ejecuciones de este workflow. `gh` usa el token efímero del workflow (GH_TOKEN). */
function ciRuns(query) {
  const page = execFileSync(
    "gh",
    ["api", `repos/${REPOSITORY}/actions/workflows/ci.yml/runs?${new URLSearchParams(query)}`],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
      timeout: 30_000,
      // Cada ejecución trae el repo embebido: 50 rondan el megabyte por defecto de execFileSync.
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  return JSON.parse(page).workflow_runs;
}

/** `gh` descarga el artefacto de otra ejecución con el mismo token; sin artefacto no hay evidencia. */
function downloadResult(runId) {
  const directory = mkdtempSync(join(tmpdir(), "ci-evidence-"));
  try {
    execFileSync(
      "gh",
      [
        "run",
        "download",
        String(runId),
        "--name",
        "ci-result",
        "--dir",
        directory,
        "--repo",
        REPOSITORY,
      ],
      { stdio: ["ignore", "inherit", "inherit"] },
    );
  } catch {
    return null;
  }
  const file = readdirSync(directory, { recursive: true, encoding: "utf8" }).find((name) =>
    name.endsWith("ci-result.json"),
  );
  return file ? readJson(join(directory, file)) : null;
}

const currentPartitions = () => partitionFiles(listSpecFiles(), durations.files);

const sourceRuns = (generated) =>
  generated.sourceRunIds?.length ? generated.sourceRunIds.join(", ") : generated.sourceRunId;

function warnCoverage(label, coverage) {
  if (coverage.ratio >= 0.9) return;
  const text = `Duraciones ${label}: solo ${coverage.known}/${coverage.total} archivos actuales tienen duración conocida; el reparto se degrada.`;
  summary(`⚠ ${text}`);
  process.stderr.write(`${text}\n`);
}

function changedPaths(base, head) {
  if (!base) return null;
  try {
    return git("diff", "--name-only", "--no-renames", "-z", base, head).split("\0").filter(Boolean);
  } catch {
    print(`No se pudo obtener el diff completo: ${FULL_SUITE}`);
    return null;
  }
}

/**
 * Busca un CI completo que ya certificó este código y lo deja escrito para el gate. La evidencia
 * solo acelera, nunca decide: si falta o no cumple, el modo sigue siendo `full`.
 */
async function reuseEvidence(mode, find, texts) {
  try {
    const { record, found } = await find({
      downloadResult,
      currentRunId: process.env.GITHUB_RUN_ID,
    });
    if (!found) return { mode: "full", note: `${texts.missing}: ${FULL_SUITE}` };
    mkdirSync("ci-results", { recursive: true });
    writeJson(`ci-results/${mode}.json`, { schema: 1, ...record, ...found });
    return { mode, note: texts.reused(found.run) };
  } catch (error) {
    return { mode: "full", note: `${texts.rejected} (${message(error)}): ${FULL_SUITE}` };
  }
}

/** ADR-054: una promoción reutiliza el CI completo de main del mismo SHA. */
const reusePromotion = (sha) =>
  reuseEvidence(
    "promotion",
    async (options) => ({
      record: { sha },
      found: await findPromotionEvidence(sha, {
        ...options,
        listRuns: (head) =>
          ciRuns({
            head_sha: head,
            branch: "main",
            event: "push",
            status: "success",
            per_page: "100",
          }),
      }),
    }),
    {
      reused: (run) => `Se reutiliza el CI completo de main ${run.html_url} (${run.created_at}).`,
      missing: "Sin CI completo reutilizable para este SHA",
      rejected: "Evidencia no reutilizable",
    },
  );

/** ADR-141: un push a main cuyo árbol ya pasó la suite completa no la repite. */
const reuseTree = (sha) =>
  reuseEvidence(
    "reuse",
    async (options) => {
      const tree = git("rev-parse", "HEAD^{tree}");
      return {
        record: { sha, tree },
        found: await findTreeEvidence(tree, {
          ...options,
          listRuns: () => ciRuns({ status: "success", per_page: "50" }),
        }),
      };
    },
    {
      reused: (run) =>
        `Se reutiliza el CI completo ${run.html_url} (${run.created_at}): certificó este mismo árbol.`,
      missing: "Sin CI completo reutilizable para este árbol",
      rejected: "Evidencia por árbol no reutilizable",
    },
  );

async function classify() {
  const { GITHUB_EVENT_NAME: eventName, GITHUB_REF: ref } = process.env;
  const head = git("rev-parse", "HEAD");
  const event = process.env.GITHUB_EVENT_PATH ? readJson(process.env.GITHUB_EVENT_PATH) : {};
  const base = comparisonBase(eventName, event, head);
  let mode = classifyPaths(changedPaths(base, head));
  if (mode === "documentation") git("diff", "--check", base, head);
  const notes = [`Rango: ${base ?? "sin base; validación completa"} → ${head}.`];
  const reuse =
    (promotionHead(eventName, ref, event, head) && reusePromotion) ||
    (reuseHead(eventName, ref, event, head) && reuseTree);
  if (mode === "full" && reuse) {
    const result = await reuse(head);
    mode = result.mode;
    notes.push(result.note);
  }
  output("mode", mode);
  print(notes.join(" "));
  summary(`Validación: **${mode}**. ${notes.join(" ")}`);
}

/** Lo que certifica una corrida completa: los informes de cada job contra su reparto. */
function verifiedSuites(directory) {
  const partitions = currentPartitions();
  const integration = integrationPartitions();
  return {
    unit: verifyVitestReport(readJson(`${directory}/unit.json`)),
    integration: verifyIntegrationReports(
      integration.map((_, index) => readJson(`${directory}/integration-${index + 1}.json`)),
      integration,
      integrationFileOf,
    ),
    e2e: verifyE2eReports(
      readJson(`${directory}/inventory.json`),
      partitions.map((_, index) => readJson(`${directory}/e2e-${index + 1}.json`)),
      partitions,
    ),
  };
}

/** Repite la verificación de lo que el clasificador dejó escrito para este mismo commit. */
function reusedSuites(directory, mode, head, tree) {
  const record = readJson(`${directory}/${mode}.json`);
  const name = mode === "promotion" ? "promoción" : "reutilización";
  assert.equal(record.schema, 1, `Registro de ${name} desconocido`);
  assert.equal(record.sha, head, `El registro de ${name} es de otro SHA`);
  if (mode === "reuse") {
    assert.equal(record.tree, tree, `El registro de ${name} es de otro árbol`);
  }
  const reused =
    mode === "promotion"
      ? verifyEvidence(head, record.run, record.evidence)
      : verifyTreeEvidence(tree, record.run, record.evidence);
  return { reused, unit: reused.unit, integration: reused.integration, e2e: reused.e2e };
}

const seconds = (durationMs) => (durationMs / 1000).toFixed(1);

function summarizeFullRun({ integration, e2e }) {
  const integrationShards = integration.shards
    .map(
      (shard) =>
        `${shard.files} archivos y ${shard.cases} casos en ${shard.shard}/${INTEGRATION_SHARDS}`,
    )
    .join("; ");
  summary(
    `${e2e.uniqueCases} casos únicos; ${e2e.scenarios} escenarios. Outbox: ${e2e.outbox}. Integración: ${integration.cases} casos en ${integration.files} archivos (${integrationShards}).`,
  );
  summary("\n| Partición | Archivos | Casos | Segundos E2E |\n| --- | ---: | ---: | ---: |");
  for (const shard of e2e.shards) {
    summary(
      `| ${shard.shard}/${E2E_SHARDS} | ${shard.files} | ${shard.cases} | ${seconds(shard.durationMs)} |`,
    );
  }
  summary("\n| Archivo | Caso | Segundos |\n| --- | --- | ---: |");
  const cell = (text) => String(text).replace(/[|\r\n]/g, " ");
  for (const item of e2e.durations.slice(0, 10)) {
    summary(`| ${cell(item.file)} | ${cell(item.title)} | ${seconds(item.durationMs)} |`);
  }
}

function gate() {
  const mode = verifyJobs(JSON.parse(process.env.CI_NEEDS_JSON ?? "{}"));
  const directory = resolve(process.env.CI_REPORT_DIR ?? "ci-results");
  const head = git("rev-parse", "HEAD");
  const tree = git("rev-parse", "HEAD^{tree}");
  const evidence = {
    schema: 1,
    sha: head,
    tree,
    runId: process.env.GITHUB_RUN_ID ?? "local",
    mode,
    result: "success",
  };
  if (mode === "full") Object.assign(evidence, verifiedSuites(directory));
  else if (mode !== "documentation") {
    Object.assign(evidence, reusedSuites(directory, mode, head, tree));
  }
  mkdirSync(directory, { recursive: true });
  writeJson(`${directory}/ci-result.json`, evidence);
  summary(`CI aprobado: **${mode}**, SHA \`${head}\`.`);
  const { reused, unit, integration, e2e } = evidence;
  if (reused) {
    summary(
      `Evidencia reutilizada: ${reused.url} (${reused.headBranch}, ${reused.createdAt}) con ${unit.cases} unitarias, ${integration.cases} de integración y ${e2e.uniqueCases} casos E2E.`,
    );
  }
  if (mode === "full") summarizeFullRun(evidence);
  print(`CI aprobado: ${mode}`);
}

function e2eShard([spec]) {
  const current = parseShard(spec);
  warnCoverage("E2E", durationCoverage(listSpecFiles(), durations.files));
  const partition = currentPartitions()[current - 1];
  output("files", partition.files.join(","));
  print(partition.files.join("\n"));
  summary(
    `Partición ${current}/${E2E_SHARDS}: ${partition.files.length} archivos, ~${partition.seconds.toFixed(0)} s según las ejecuciones ${sourceRuns(durations)}.`,
  );
}

function integrationShard([spec]) {
  const current = parseShard(spec, INTEGRATION_SHARDS);
  warnCoverage(
    "de integración",
    durationCoverage(listIntegrationFiles(), integrationDurations.files),
  );
  const partition = integrationPartitions()[current - 1];
  output("files", partition.files.join(" "));
  print(partition.files.join("\n"));
  summary(
    `Integración ${current}/${INTEGRATION_SHARDS}: ${partition.files.length} archivos, ~${partition.seconds.toFixed(0)} s de pruebas según las ejecuciones ${sourceRuns(integrationDurations)}.`,
  );
}

function saveDurations(name, generated, filesLabel) {
  writeJson(new URL(`./${name}`, import.meta.url), generated);
  print(
    `Duraciones de ${Object.keys(generated.files).length} ${filesLabel} desde las ejecuciones ${sourceRuns(generated)}.`,
  );
}

/** Un solo informe con su ejecución y su SHA sueltos, o varios con `--runs` y `--sha`. */
function saveIntegrationDurations(args) {
  const { values, positionals } = parseArgs({
    args,
    options: { runs: { type: "string" }, sha: { type: "string" } },
    allowPositionals: true,
  });
  const [report, run, sha] = positionals;
  const single = !values.runs && !values.sha && !run?.endsWith(".json");
  saveDurations(
    "integration-durations.json",
    single
      ? durationsFromVitestReport(readJson(report), run, sha)
      : durationsFromVitestReports(
          positionals.map(readJson),
          values.runs?.split(",").filter(Boolean),
          values.sha,
        ),
    "archivos de integración",
  );
}

function saveE2eDurations(paths) {
  const results = paths.map(readJson);
  saveDurations(
    "e2e-durations.json",
    results.length === 1 ? durationsFromResult(results[0]) : durationsFromResults(results),
    "archivos",
  );
}

async function smokeContext() {
  const config = await readSmokeDeployment(
    process.env.GITHUB_EVENT_NAME,
    readJson(process.env.GITHUB_EVENT_PATH),
  );
  for (const key of ["base", "bucketOrigin", "sha", "indexing"]) output(key, config[key]);
  output("shouldRun", config.supersededBy ? "false" : "true");
  summary(
    config.supersededBy
      ? `Evento histórico omitido: el deployment ${config.supersededBy} es posterior y ya fue aprobado. No se certifica el SHA ${config.sha}.`
      : `Smoke del SHA \`${config.sha}\` en ${config.base}.`,
  );
}

function spawnVitest(args) {
  const run = spawnSync(process.execPath, [VITEST, ...args], {
    stdio: "inherit",
    // El .env usado para la BD puede traer development. Solo Vitest fuerza test; el proceso que lo
    // lanzó conserva su entorno para el build que corre después.
    env: { ...process.env, NODE_ENV: "test" },
  });
  if (run.error) throw run.error;
  return run.status ?? 1;
}

/** `npm test` y `npm run test:integration`: Vitest y la comprobación del informe del gate (ADR-120). */
function vitest([project, ...forwarded]) {
  const directory = mkdtempSync(join(tmpdir(), "ci-vitest-"));
  try {
    const result = runVitestGated(project, forwarded, join(directory, "report.json"), spawnVitest);
    if (result.status === 0) {
      print(
        `Informe de Vitest (${project}): ${result.cases} casos en ${result.files} archivos, todos aprobados.`,
      );
    } else {
      process.exitCode = result.status;
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const COMMANDS = new Map([
  ["classify", classify],
  ["gate", gate],
  ["vitest", vitest],
  ["e2e-shard", e2eShard],
  ["integration-shard", integrationShard],
  ["e2e-durations", saveE2eDurations],
  ["integration-durations", saveIntegrationDurations],
  ["smoke-context", smokeContext],
]);

const [name, ...args] = process.argv.slice(2);
try {
  const command = COMMANDS.get(name);
  if (!command) {
    throw new Error(
      "Uso: node scripts/ci/run.mjs classify|gate|vitest <unit|integration> [opciones de Vitest]|e2e-shard k/n|integration-shard k/n|e2e-durations <ci-result.json>...|integration-durations <integration.json> [run] [sha]|integration-durations --runs <id,id> --sha <sha> <integration.json>...|smoke-context",
    );
  }
  await command(args);
} catch (error) {
  summary(`CI rechazado: ${message(error)}`);
  process.stderr.write(`${message(error)}\n`);
  process.exitCode = 1;
}
