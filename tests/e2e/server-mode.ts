/**
 * Contra qué servidor corre la E2E (ADR-123): `build` es `next start` sobre lo compilado, como en
 * el CI. `dev` compila cada ruta al visitarla y sirve para unas pocas: una corrida completa lo
 * atasca y deja pruebas sin tiempo.
 */
type E2eServer = "build" | "dev";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Opciones de `playwright test` que se llevan el argumento siguiente: ese valor no es un archivo.
 * Las de valor opcional (`--debug`, `--only-changed`, `-u`) también lo toman si no empieza por `-`.
 * La prueba unitaria la compara con el `--help` del Playwright instalado.
 */
const VALUE_OPTIONS = new Set([
  "--browser",
  "-c",
  "--config",
  "--debug",
  "-G",
  "--grep-invert",
  "--global-timeout",
  "-j",
  "--workers",
  "--last-failed-file",
  "--max-failures",
  "--only-changed",
  "--output",
  "--repeat-each",
  "--reporter",
  "--retries",
  "--run-agents",
  "--shard",
  "--test-list",
  "--test-list-invert",
  "--timeout",
  "--trace",
  "--tsconfig",
  "-u",
  "--update-snapshots",
  "--ui-host",
  "--ui-port",
  "--update-source-method",
]);
/** Se lleva todos los argumentos que sigan hasta la próxima opción. */
const VARIADIC_OPTIONS = new Set(["--project"]);

function argumentsTakenBy(option: string): "none" | "next" | "rest" {
  if (option.includes("=")) return "none";
  if (VARIADIC_OPTIONS.has(option)) return "rest";
  return VALUE_OPTIONS.has(option) ? "next" : "none";
}

/**
 * Cuentan `E2E_FILES`, un archivo posicional, `--grep` y `-g`. Lo demás que recorta una corrida
 * (`--grep-invert`, `--last-failed`, `--shard`) no: puede dejarla casi entera, y equivocarse hacia
 * el build solo cuesta compilar. Un archivo o un nombre vacío tampoco, porque Playwright corre la
 * suite entera. `E2E_FILES` vacía sí, porque la configuración de Playwright la rechaza.
 */
function hasFilter(env: Env, args: readonly string[]): boolean {
  if (env.E2E_FILES !== undefined) return true;
  let taken: "none" | "next" | "rest" = "none";
  for (const [index, arg] of args.entries()) {
    if (arg === "--") return args.slice(index + 1).some((file) => file !== "");
    if ((arg === "-g" || arg === "--grep") && args[index + 1] !== "") return true;
    if (arg.startsWith("--grep=") && arg !== "--grep=") return true;
    if (arg.startsWith("-")) {
      taken = argumentsTakenBy(arg);
    } else {
      if (taken === "none" && arg !== "") return true;
      if (taken === "next") taken = "none";
    }
  }
  return false;
}

function forcedServer(env: Env): E2eServer | null {
  const value = env.E2E_SERVER;
  if (value === undefined || value === "") return null;
  if (value !== "build" && value !== "dev") {
    throw new Error(`E2E_SERVER debe ser build o dev, no «${value}»`);
  }
  return value;
}

/**
 * En el CI no compila, porque ya lo hizo su propio paso; en local, sin filtro va contra el build y
 * con filtro contra `dev`.
 */
export function planE2eServer(
  env: Env,
  args: readonly string[],
): { server: E2eServer; compile: boolean } {
  const ci = Boolean(env.CI);
  const server = forcedServer(env) ?? (ci || !hasFilter(env, args) ? "build" : "dev");
  return { server, compile: server === "build" && !ci };
}

/**
 * Lo que el lanzador ya decidió y dejó escrito en `E2E_SERVER` para Playwright, que no vuelve a
 * mirar los argumentos: sin esa marca no hay servidor que elegir.
 */
export function decidedE2eServer(env: Env): E2eServer {
  const server = forcedServer(env);
  if (!server) throw new Error("Falta E2E_SERVER: el servidor de la E2E lo decide su lanzador");
  return server;
}

/**
 * El OTP fijo va vacío y no ausente: Next lee el `.env` al compilar y no pisa una variable que ya
 * viene escrita. Solo lo admite el proceso de pruebas, que corre con `NODE_ENV=test`.
 */
export function e2eBuildEnvironment(
  env: Env,
): Record<string, string | undefined> & { NODE_ENV: "production"; OTP_FIXED_CODE: "" } {
  return { ...env, NODE_ENV: "production", OTP_FIXED_CODE: "" };
}
