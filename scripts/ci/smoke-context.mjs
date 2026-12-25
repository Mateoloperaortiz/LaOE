import assert from "node:assert/strict";
import { SHA } from "./policy.mjs";
import { REPOSITORY } from "./promotion.mjs";
import environments from "./smoke-environments.json" with { type: "json" };

const RAILWAY = "railway-app[bot]";

/** Las expectativas vienen del entorno verificado, nunca de la respuesta HTTP a comprobar. */
export function resolveSmokeContext(deployment, status) {
  assert.equal(deployment.creator?.login, RAILWAY, "El deployment no procede de Railway");
  assert.equal(status?.creator?.login, RAILWAY, "El estado no procede de Railway");
  assert.equal(status.state, "success", "El deployment todavía no está aprobado");
  assert(Object.hasOwn(environments, deployment.environment), "Entorno de smoke desconocido");
  const config = environments[deployment.environment];
  assert.equal(deployment.payload?.environmentId, config.environmentId, "ID de entorno incorrecto");
  assert.equal(status.environment, deployment.environment, "El estado pertenece a otro entorno");
  assert(SHA.test(deployment.sha), "El deployment necesita un SHA completo");
  return { ...config, sha: deployment.sha };
}

async function readDeploymentApi(path) {
  const repository = process.env.GITHUB_REPOSITORY;
  assert.equal(repository, REPOSITORY, "Repositorio de smoke incorrecto");
  const response = await fetch(`https://api.github.com/repos/${repository}/deployments${path}`, {
    headers: {
      authorization: `Bearer ${process.env.GH_TOKEN}`,
      accept: "application/vnd.github+json",
    },
    signal: AbortSignal.timeout(20_000),
  });
  assert(response.ok, `No se pudo consultar el deployment: HTTP ${response.status}`);
  return response.json();
}

async function approvedStatus(read, id) {
  const statuses = await read(`/${id}/statuses?per_page=100`);
  assert(Array.isArray(statuses), "Estados de deployment inválidos");
  return statuses.find((status) => status.state === "success");
}

/** Los deployments de Railway al mismo entorno posteriores a este, del más reciente al más viejo. */
async function newerDeployments(read, deployment) {
  const createdAt = Date.parse(deployment.created_at);
  assert(Number.isSafeInteger(deployment.id) && Number.isFinite(createdAt), "Metadata inválida");
  const deployments = await read(
    `?environment=${encodeURIComponent(deployment.environment)}&per_page=100`,
  );
  assert(Array.isArray(deployments), "Listado de deployments inválido");
  return deployments
    .filter(
      (candidate) =>
        candidate.creator?.login === RAILWAY &&
        candidate.environment === deployment.environment &&
        Number.isSafeInteger(candidate.id) &&
        (Date.parse(candidate.created_at) > createdAt ||
          (Date.parse(candidate.created_at) === createdAt && candidate.id > deployment.id)),
    )
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id);
}

/** Un evento antiguo no certifica una release retirada: si ya hay otra aprobada, queda omitido. */
async function readStatusEvent({ deployment, deployment_status: status }, read) {
  const config = resolveSmokeContext(deployment, status);
  for (const candidate of await newerDeployments(read, deployment)) {
    const approved = await approvedStatus(read, candidate.id);
    if (approved) {
      resolveSmokeContext(candidate, approved);
      return { ...config, supersededBy: String(candidate.id) };
    }
  }
  return config;
}

/**
 * Railway puede volver a marcar success un deployment antiguo y desactivar el actual en GitHub. El
 * modo manual verifica siempre el SHA solicitado por HTTP, incluso si ya está retirado.
 */
async function readManualRun(event, read) {
  const id = event.inputs?.deployment_id;
  assert(typeof id === "string" && /^[1-9][0-9]*$/.test(id), "deployment_id inválido");
  const [deployment, approved] = await Promise.all([read(`/${id}`), approvedStatus(read, id)]);
  assert(approved, "El deployment todavía no está aprobado");
  return resolveSmokeContext(deployment, approved);
}

/** El entorno que verifica el smoke, según la metadata de GitHub. */
export async function readSmokeDeployment(eventName, event, read = readDeploymentApi) {
  if (eventName === "deployment_status") return readStatusEvent(event, read);
  assert.equal(eventName, "workflow_dispatch", "Evento de smoke desconocido");
  return readManualRun(event, read);
}
