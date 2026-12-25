import { createPrivateKey, X509Certificate } from "node:crypto";
import { z } from "zod";

// Variables de entorno validadas una sola vez. Si falta algo, el proceso falla al arrancar
// (lo llama src/instrumentation.ts) o al primer uso desde un script.

const booleanString = z.enum(["true", "false"]).transform((value) => value === "true");

/** Base64 canónico de un PEM: los errores nunca incluyen el contenido de la credencial. */
function decodePem(value: string): string {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("Base64 inválido");
  }
  const decoded = Buffer.from(value, "base64").toString("utf8");
  if (!decoded.startsWith("-----BEGIN ")) {
    throw new Error("PEM inválido");
  }
  return decoded;
}

/** Una credencial que no se puede leer no pasa la comprobación; el motivo no se muestra. */
function holds(check: () => boolean): boolean {
  try {
    return check();
  } catch {
    return false;
  }
}

const base64Pem = z
  .string()
  .min(1)
  .refine(
    (value) => holds(() => Boolean(decodePem(value))),
    "Debe ser un PEM codificado en base64",
  );

const commaSeparatedList = z.string().transform((value) =>
  value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0),
);

/** Los identificadores que asigna Apple: el equipo, la llave de APNs y el prefijo de la app. */
const appleId = z.string().regex(/^[A-Z0-9]{10}$/);

/** Un origen web sin ruta: esquema, host y puerto opcional (ADR-090). */
const webOrigin = z
  .string()
  .regex(/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/, "Debe ser un origen como https://dias.oeeafit.com");

const envObject = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url(),
  APP_TIMEZONE: z.string().min(1).default("America/Bogota"),
  // El proceso corre en UTC (ADR-020); cualquier otro valor es un error de configuración.
  TZ: z.literal("UTC").default("UTC"),
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),

  DATABASE_URL: z.url().refine((url) => url.startsWith("postgres"), {
    message: "DATABASE_URL debe ser una URL postgresql://",
  }),
  // Límites del pool (ADR-079): ninguna espera contra la base es indefinida. 0 desactiva el límite.
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(0).default(10_000),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(0).default(60_000),
  DB_IDLE_IN_TRANSACTION_TIMEOUT_MS: z.coerce.number().int().min(0).default(900_000),

  SESSION_SECRET: z.string().min(32, "SESSION_SECRET necesita al menos 32 caracteres"),
  INSTITUTIONAL_EMAIL_DOMAINS: commaSeparatedList.pipe(z.array(z.string().min(3)).min(1)),
  OTP_FIXED_CODE: z
    .string()
    .regex(/^\d{6}$/, "OTP_FIXED_CODE debe tener 6 dígitos")
    .optional(),

  // Sin valor por defecto acá: fuera de producción cae a `console` (abajo, en el `transform`) y
  // en producción tiene que venir escrito (ADR-121).
  MAILER: z.enum(["console", "resend"]).optional(),
  EMAIL_FROM: z.string().min(3),
  RESEND_API_KEY: z.string().optional(),
  // Resend gratis permite 100 correos al día: desde 95 el mismo mensaje sale por SES (ADR-023).
  RESEND_DAILY_LIMIT: z.coerce.number().int().min(1).default(95),
  AWS_REGION: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),

  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1).default("garage"),
  S3_BUCKET: z.string().min(3),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: booleanString.default(true),
  MEDIA_CORS_ORIGINS: commaSeparatedList.default([]),
  // Orígenes que leen la API pública v1. En producción, uno solo y fijo.
  PUBLIC_API_ORIGINS: commaSeparatedList.pipe(z.array(webOrigin)).default([]),

  // Solo producción indexa (ADR-033): staging y local llevan noindex y robots cerrado.
  PUBLIC_INDEXING: booleanString.default(false),

  JOBS_ENABLED: booleanString.default(false),
  JOBS_POLL_INTERVAL_MS: z.coerce.number().int().min(250).default(3000),
  JOBS_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(50),
  // Último recurso del poller: un handler que no vuelve deja de frenar la cola.
  JOBS_HANDLER_TIMEOUT_MS: z.coerce.number().int().min(0).default(600_000),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  MOBILE_IOS_APP_PREFIX: appleId.optional(),
  MOBILE_ANDROID_CERT_SHA256: z
    .string()
    .transform((value) => value.split(",").map((item) => item.trim().toUpperCase()))
    .pipe(z.array(z.string().regex(/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/)).min(1))
    .optional(),
  APNS_TEAM_ID: appleId.optional(),
  APNS_KEY_ID: appleId.optional(),
  APNS_KEY_BASE64: base64Pem.optional(),
  APNS_BUNDLE_ID: z
    .string()
    .regex(/^[A-Za-z0-9.-]+$/)
    .optional(),
  APNS_ENVIRONMENT: z.enum(["sandbox", "production"]).optional(),
  FCM_PROJECT_ID: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  FCM_CLIENT_EMAIL: z.email().optional(),
  FCM_KEY_BASE64: base64Pem.optional(),

  APPLE_PASS_TYPE_ID: z
    .string()
    .regex(/^pass\.[A-Za-z0-9.-]+$/)
    .optional(),
  APPLE_TEAM_ID: appleId.optional(),
  APPLE_PASS_CERT_BASE64: base64Pem.optional(),
  APPLE_PASS_KEY_BASE64: base64Pem.optional(),
  APPLE_PASS_KEY_PASSPHRASE: z.string().optional(),
  GOOGLE_WALLET_ISSUER_ID: z.string().regex(/^\d+$/).optional(),
  GOOGLE_WALLET_SA_EMAIL: z.email().optional(),
  GOOGLE_WALLET_SA_KEY_BASE64: base64Pem.optional(),
  GOOGLE_WALLET_CLASS_SUFFIX: z
    .string()
    .regex(/^[A-Za-z0-9._-]+$/)
    .optional(),
  // El Google Calendar de la junta (ADR-197): se escribe y se lee con la cuenta de servicio de
  // Google Wallet, que debe tener el calendario compartido con permiso para editar eventos.
  GOOGLE_CALENDAR_JUNTA_ID: z
    .string()
    .regex(/^[A-Za-z0-9._@-]+$/)
    .optional(),
});

type RawEnv = z.infer<typeof envObject>;
type EnvIssue = [key: keyof RawEnv, message: string];

function settingIssues(env: RawEnv): EnvIssue[] {
  const production = env.NODE_ENV === "production";
  const issues: EnvIssue[] = [];
  if (production && env.OTP_FIXED_CODE !== undefined) {
    issues.push(["OTP_FIXED_CODE", "OTP_FIXED_CODE no puede existir en producción (05-acceso.md)"]);
  }
  // La fila del outbox queda «idle in transaction» mientras corre su handler: si la base cortara
  // antes que el poller, el intento no se registraría y la fila se reintentaría sin backoff.
  if (
    env.DB_IDLE_IN_TRANSACTION_TIMEOUT_MS > 0 &&
    env.JOBS_HANDLER_TIMEOUT_MS > 0 &&
    env.DB_IDLE_IN_TRANSACTION_TIMEOUT_MS <= env.JOBS_HANDLER_TIMEOUT_MS
  ) {
    issues.push([
      "DB_IDLE_IN_TRANSACTION_TIMEOUT_MS",
      "Debe ser mayor que JOBS_HANDLER_TIMEOUT_MS (ADR-079)",
    ]);
  }
  // Sin este error, un servicio sin `MAILER` mandaría a la consola los códigos y enlaces de ingreso.
  if (production && env.MAILER === undefined) {
    issues.push(["MAILER", "MAILER debe venir explícito en producción: console o resend"]);
  }
  if (env.MAILER === "resend" && !env.RESEND_API_KEY) {
    issues.push(["RESEND_API_KEY", "MAILER=resend exige RESEND_API_KEY"]);
  }
  return issues;
}

export interface PlatformVariables {
  required: (keyof RawEnv)[];
  /** Pueden faltar, pero declarar una también exige las `required`. */
  optional?: (keyof RawEnv)[];
  /** Se pueden declarar solas, antes de cargar las credenciales. */
  independent?: (keyof RawEnv)[];
}
export const APPLE_WALLET: PlatformVariables = {
  required: [
    "APPLE_PASS_TYPE_ID",
    "APPLE_TEAM_ID",
    "APPLE_PASS_CERT_BASE64",
    "APPLE_PASS_KEY_BASE64",
  ],
  optional: ["APPLE_PASS_KEY_PASSPHRASE"],
};
export const GOOGLE_WALLET: PlatformVariables = {
  required: ["GOOGLE_WALLET_ISSUER_ID", "GOOGLE_WALLET_SA_EMAIL", "GOOGLE_WALLET_SA_KEY_BASE64"],
  independent: ["GOOGLE_WALLET_CLASS_SUFFIX"],
};
/** Las variables que van juntas: con una sola declarada, faltan las demás. */
const PLATFORMS: PlatformVariables[] = [
  APPLE_WALLET,
  {
    required: [
      "APNS_TEAM_ID",
      "APNS_KEY_ID",
      "APNS_KEY_BASE64",
      "APNS_BUNDLE_ID",
      "APNS_ENVIRONMENT",
    ],
  },
  { required: ["FCM_PROJECT_ID", "FCM_CLIENT_EMAIL", "FCM_KEY_BASE64"] },
  GOOGLE_WALLET,
];

function platformIssues(env: RawEnv): EnvIssue[] {
  return PLATFORMS.flatMap(({ required, optional = [] }) =>
    [...required, ...optional].some((key) => env[key] !== undefined)
      ? required
          .filter((key) => !env[key])
          .map((key): EnvIssue => [key, "Configurá la plataforma completa"])
      : [],
  );
}

function isCertificate(pem: string): boolean {
  return holds(() => Boolean(new X509Certificate(decodePem(pem))));
}

function isApnsKey(pem: string): boolean {
  return holds(() => {
    const key = createPrivateKey(decodePem(pem));
    return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1";
  });
}

function isRsaKey(pem: string, passphrase?: string, certificate?: string): boolean {
  return holds(() => {
    const key = createPrivateKey({
      key: decodePem(pem),
      ...(passphrase ? { passphrase } : {}),
    });
    return (
      key.asymmetricKeyType === "rsa" &&
      (!certificate || new X509Certificate(decodePem(certificate)).checkPrivateKey(key))
    );
  });
}

function credentialIssues(env: RawEnv): EnvIssue[] {
  const issues: EnvIssue[] = [];
  const invalidRsa = "Clave RSA PEM inválida, contraseña incorrecta o certificado distinto";
  if (env.APPLE_PASS_CERT_BASE64 && !isCertificate(env.APPLE_PASS_CERT_BASE64)) {
    issues.push(["APPLE_PASS_CERT_BASE64", "Certificado PEM inválido"]);
  }
  if (env.APNS_KEY_BASE64 && !isApnsKey(env.APNS_KEY_BASE64)) {
    issues.push(["APNS_KEY_BASE64", "Clave APNs P-256 inválida"]);
  }
  if (
    env.APPLE_PASS_KEY_BASE64 &&
    !isRsaKey(env.APPLE_PASS_KEY_BASE64, env.APPLE_PASS_KEY_PASSPHRASE, env.APPLE_PASS_CERT_BASE64)
  ) {
    issues.push(["APPLE_PASS_KEY_BASE64", invalidRsa]);
  }
  if (env.GOOGLE_WALLET_SA_KEY_BASE64 && !isRsaKey(env.GOOGLE_WALLET_SA_KEY_BASE64)) {
    issues.push(["GOOGLE_WALLET_SA_KEY_BASE64", invalidRsa]);
  }
  if (env.FCM_KEY_BASE64 && !isRsaKey(env.FCM_KEY_BASE64)) {
    issues.push(["FCM_KEY_BASE64", invalidRsa]);
  }
  return issues;
}

const envSchema = envObject
  .superRefine((env, ctx) => {
    for (const [key, message] of [
      ...settingIssues(env),
      ...platformIssues(env),
      ...credentialIssues(env),
    ]) {
      ctx.addIssue({ code: "custom", path: [key], message });
    }
  })
  .transform((env) => ({
    ...env,
    MAILER: env.MAILER ?? "console",
    GOOGLE_WALLET_CLASS_SUFFIX: env.GOOGLE_WALLET_CLASS_SUFFIX ?? "carnet-oe",
  }));

export type Env = z.infer<typeof envSchema>;

/** En Railway y en `.env` una variable vacía equivale a no definida. */
function withoutEmptyValues(source: Record<string, string | undefined>): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value !== "") {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(withoutEmptyValues(source));
  if (!result.success) {
    throw new Error(`Configuración inválida:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

let cache: Env | undefined;

export function getEnv(): Env {
  cache ??= parseEnv();
  return cache;
}
