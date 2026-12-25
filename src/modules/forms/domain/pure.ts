import { z } from "zod";
import { normalizePhone } from "@/modules/people";

// Formularios propios sin I/O (ADR-013, ADR-037): esquema de campos y de acciones, validación de las
// respuestas por tipo, estado de apertura y constantes del rate limit. Los textos de error viajan como
// códigos de copy (T-853 a T-857) y los resuelve quien pinta.

export const FIELD_TYPES = [
  "TEXT",
  "TEXTAREA",
  "EMAIL",
  "PHONE",
  "SELECT",
  "MULTISELECT",
  "CHECKBOX",
  "DATE",
  "RATING",
] as const;

/** Nombre del campo trampa del formulario público: un humano no lo ve ni lo llena. */
export const HONEYPOT_FIELD = "sitio_web";

/** Rate limit por IP entre todos los formularios públicos, contado en form_submission como el OTP. */
export const FORM_WINDOW_MS = 15 * 60_000;
export const FORM_MAX_PER_IP = 10;

export const FORM_SLUG = /^[a-z0-9-]{2,60}$/;
const FIELD_KEY = /^[a-z0-9_]{1,40}$/;

const fieldSchema = z
  .object({
    key: z.string().trim().regex(FIELD_KEY),
    label: z.string().trim().min(1).max(120),
    type: z.enum(FIELD_TYPES),
    required: z.boolean().default(false),
    help: z.string().trim().max(200).optional(),
    options: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  })
  .superRefine((field, ctx) => {
    const needsOptions = field.type === "SELECT" || field.type === "MULTISELECT";
    if (needsOptions && !field.options?.length) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "T-927" });
    }
  });

export type FormField = z.infer<typeof fieldSchema>;

export const fieldsSchema = z
  .array(fieldSchema)
  .max(40)
  .superRefine((fields, ctx) => {
    const seen = new Set<string>();
    fields.forEach((field, index) => {
      if (seen.has(field.key)) {
        ctx.addIssue({ code: "custom", path: [index, "key"], message: "T-926" });
      }
      seen.add(field.key);
    });
  });

/** Entrar a un pipeline o inscribirse a una edición exige crear la persona. */
export const actionsSchema = z
  .object({
    createPerson: z.boolean().default(false),
    pipelineId: z.string().trim().min(1).optional(),
    editionId: z.string().trim().min(1).optional(),
    tagIds: z.array(z.string().trim().min(1)).max(20).default([]),
  })
  .transform((actions) => ({
    ...actions,
    createPerson: actions.createPerson || Boolean(actions.pipelineId) || Boolean(actions.editionId),
  }));

export type FormActions = z.infer<typeof actionsSchema>;

export function parseFields(raw: unknown): FormField[] {
  const parsed = fieldsSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export function parseActions(raw: unknown): FormActions {
  const parsed = actionsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { createPerson: false, tagIds: [] };
}

export type FormOpenState = "OPEN" | "CLOSED" | "FULL";

interface FormWindow {
  status: "DRAFT" | "OPEN" | "CLOSED";
  opensAt: Date | null;
  closesAt: Date | null;
  maxSubmissions: number | null;
}

/** Abierto cuando está OPEN, dentro de su ventana y por debajo del tope. */
export function formOpenState(
  form: FormWindow,
  submissions: number,
  now = new Date(),
): FormOpenState {
  if (form.status !== "OPEN") {
    return "CLOSED";
  }
  if (form.opensAt && now < form.opensAt) {
    return "CLOSED";
  }
  if (form.closesAt && now >= form.closesAt) {
    return "CLOSED";
  }
  if (form.maxSubmissions !== null && submissions >= form.maxSubmissions) {
    return "FULL";
  }
  return "OPEN";
}

export type AnswerValue = string | string[] | boolean | number;

type AnswersResult =
  | { ok: true; answers: Record<string, AnswerValue> }
  | { ok: false; errors: Record<string, string> };

const email = z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(254));
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_VALUE = /^\+?[\d\s().-]{7,20}$/;

function readText(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

function readList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === "string").map((s) => s.trim());
  }
  return typeof raw === "string" && raw.trim() ? [raw.trim()] : [];
}

function validDate(value: string): boolean {
  if (!isoDate.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

type CheckedAnswer = { value: AnswerValue } | { error: string };

const REQUIRED: CheckedAnswer = { error: "T-853" };

/** El valor limpio de una respuesta de texto que no viene vacía, o el código de su error. */
function checkText(field: FormField, text: string): CheckedAnswer {
  switch (field.type) {
    case "EMAIL": {
      const parsed = email.safeParse(text);
      return parsed.success ? { value: parsed.data } : { error: "T-854" };
    }
    case "PHONE": {
      const phone = normalizePhone(text).value;
      return PHONE_VALUE.test(phone) ? { value: phone } : { error: "T-855" };
    }
    case "SELECT":
      return field.options?.includes(text) ? { value: text } : { error: "T-856" };
    case "DATE":
      return validDate(text) ? { value: text } : { error: "T-857" };
    // Un entero, para promediar en la encuesta (ADR-038).
    case "RATING":
      return /^[1-5]$/.test(text) ? { value: Number(text) } : { error: "T-1171" };
    case "TEXTAREA":
      return { value: text.slice(0, 4000) };
    default:
      return { value: text.slice(0, 200) };
  }
}

/** Nulo cuando el campo es opcional y viene vacío. */
function checkAnswer(field: FormField, raw: unknown): CheckedAnswer | null {
  if (field.type === "CHECKBOX") {
    const checked = raw === true || raw === "on" || raw === "true" || raw === "1";
    return !checked && field.required ? REQUIRED : { value: checked };
  }
  if (field.type === "MULTISELECT") {
    const list = readList(raw).filter(Boolean);
    if (list.length === 0) {
      return field.required ? REQUIRED : null;
    }
    return list.every((item) => field.options?.includes(item))
      ? { value: [...new Set(list)] }
      : { error: "T-856" };
  }
  const text = readText(raw);
  if (!text) {
    return field.required ? REQUIRED : null;
  }
  return checkText(field, text);
}

/** Valida las respuestas contra los campos del formulario y devuelve los valores limpios por clave. */
export function validateAnswers(fields: FormField[], raw: Record<string, unknown>): AnswersResult {
  const answers: Record<string, AnswerValue> = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const checked = checkAnswer(field, raw[field.key]);
    if (!checked) {
      continue;
    }
    if ("error" in checked) {
      errors[field.key] = checked.error;
    } else {
      answers[field.key] = checked.value;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, answers };
}

/** Datos de la persona nueva que salen de las claves reservadas de la respuesta. */
export function personDataFromAnswers(answers: Record<string, AnswerValue>): {
  phone?: string;
  program?: string;
} {
  const phone = answers.phone;
  const program = answers.program;
  return {
    ...(typeof phone === "string" && phone ? { phone } : {}),
    ...(typeof program === "string" && program ? { program } : {}),
  };
}

/** Nombre, apellido y correo: implícitos en un formulario público. */
export const publicIdentitySchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email,
});

export { answersFromFormData } from "../form-data";
