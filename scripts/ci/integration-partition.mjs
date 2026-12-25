import assert from "node:assert/strict";
import { durationFiles, medianByFile } from "./durations.mjs";
import { listSpecFiles, partitionFiles } from "./e2e-partition.mjs";
import durations from "./integration-durations.json" with { type: "json" };

/** Runners de integración de la matriz del workflow; el comando rechaza cualquier otro total (ADR-139). */
export const INTEGRATION_SHARDS = 3;
const ROOT = "tests/integration";

/** Archivos de integración con la ruta del repo, en orden estable; Vitest los acepta como filtro. */
export function listIntegrationFiles() {
  return listSpecFiles(ROOT).map((name) => `${ROOT}/${name}`);
}

/** El informe JSON de Vitest nombra cada archivo con ruta absoluta; se normaliza a la del repo. */
export function integrationFileOf(name) {
  assert(typeof name === "string", "Archivo sin nombre en el informe");
  const normalized = name.replaceAll("\\", "/");
  const index = normalized.lastIndexOf(`${ROOT}/`);
  assert(index >= 0, `Archivo ajeno a ${ROOT}: ${name}`);
  return normalized.slice(index);
}

/** Segundos por archivo a partir de un informe JSON aprobado de Vitest. */
export function durationsFromVitestReport(report, sourceRunId = "manual", sourceSha = "manual") {
  assert.equal(report?.success, true, "Solo un informe aprobado aporta duraciones");
  assert(
    Array.isArray(report.testResults) && report.testResults.length > 0,
    "Informe sin archivos",
  );
  const files = new Map();
  for (const file of report.testResults) {
    assert(Number.isFinite(file.startTime) && Number.isFinite(file.endTime), "Tiempos inválidos");
    const name = integrationFileOf(file.name);
    assert(!files.has(name), `Archivo repetido en el informe: ${name}`);
    files.set(name, Math.max(0, (file.endTime - file.startTime) / 1000));
  }
  return {
    sourceRunId: String(sourceRunId),
    sourceSha: String(sourceSha),
    files: durationFiles(files),
  };
}

/**
 * Mediana por archivo entre informes aprobados de varias particiones y ejecuciones. Cada informe se
 * valida por separado, así que un archivo repetido dentro del mismo informe sigue rechazándose.
 */
export function durationsFromVitestReports(
  reports,
  sourceRunIds = ["manual"],
  sourceSha = "manual",
) {
  assert(Array.isArray(reports) && reports.length > 0, "Sin informes para aportar duraciones");
  const ids = sourceRunIds.map(String);
  assert(ids.length > 0, "Sin ejecuciones para aportar duraciones");
  return {
    sourceRunId: ids[0],
    sourceRunIds: ids,
    sourceSha: String(sourceSha),
    files: medianByFile(reports.map((report) => durationsFromVitestReport(report).files)),
  };
}

/** Reparto vigente del checkout: mismo árbol y mismo JSON, misma partición en cada job y en el gate. */
export function integrationPartitions() {
  return partitionFiles(listIntegrationFiles(), durations.files, INTEGRATION_SHARDS);
}
