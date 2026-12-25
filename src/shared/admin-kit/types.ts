import type { z } from "zod";
import { formRaw } from "@/shared/lib/form-data";

// Contratos del admin kit (ADR-017). Un módulo declara su recurso; el kit lo lista, edita y exporta.
// El kit no conoce a los módulos: recibe estas definiciones por parámetro.

interface ListParams {
  q: string;
  page: number;
  pageSize: number;
  filters: Record<string, string>;
  /** Quién lista: para filtros como "mis tareas". */
  actor?: KitViewer;
}

interface ListResult<Row> {
  rows: Row[];
  total: number;
}

export type Badge =
  | "amarillo"
  | "naranja"
  | "azul"
  | "sky"
  | "navy"
  | "paper"
  | "cream"
  | "yellow-soft";

export type CellValue =
  | string
  | number
  | null
  | { text: string; badge: Badge }
  // `note` va debajo del enlace: lo que hay que saber antes de seguirlo (ADR-121).
  | { text: string; href: string; note?: string };

export interface Column<Row> {
  key: string;
  label: string;
  render(row: Row): CellValue;
  className?: string;
}

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterDefinition {
  key: string;
  label: string;
  options: FilterOption[];
}

type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "date"
  | "datetime"
  | "select"
  | "multiselect"
  | "checkbox"
  | "url"
  | "email"
  | "color";

/** El `type` del `<input>` de los campos que lo usan; el color se escribe como texto. */
export const INPUT_TYPES: Partial<Record<FieldType, string>> = {
  text: "text",
  number: "number",
  date: "date",
  datetime: "datetime-local",
  email: "email",
  url: "url",
};

export interface FieldDefinition {
  name: string;
  label: string;
  type: FieldType;
  options?: FilterOption[];
  /** Etiqueta de la opción vacía de un select (por defecto "—"). */
  emptyOption?: string;
  required?: boolean;
  help?: string;
  /** No se puede cambiar al editar (por ejemplo, una sigla). */
  lockedOnEdit?: boolean;
  placeholder?: string;
  /** Alto de un textarea en líneas (por defecto 5; los cuerpos en Markdown piden más). */
  rows?: number;
  /** Tipografía de código solo para editores de Markdown, JSON u otros formatos. */
  textVariant?: "prose" | "code";
}

/** Quién lista o exporta: el kit solo necesita saber su id y si es ADMIN. */
interface KitViewer {
  personId: string;
  isAdmin: boolean;
}

/**
 * Quién escribe por el kit, como lo arma `actorContext` (ADR-082). El recurso lo entrega entero a
 * `runCommand`, que lleva la IP a la auditoría; `null` dice que el request no la trajo.
 */
export interface KitActor {
  personId: string;
  ip: string | null;
}

export interface RowAction<Row> {
  key: string;
  label: string;
  /** Solo se muestra cuando aplica a la fila. */
  applies?(row: Row): boolean;
}

export interface RowLink<Row> {
  key: string;
  label: string;
  href(row: Row): string;
  ariaLabel?(row: Row): string;
}

export interface ResourceDefinition<Row extends { id: string }, Input> {
  key: string;
  names: { singular: string; plural: string };
  basePath: string;
  columns: Column<Row>[];
  /** Filtros de la barra; una función cuando las opciones salen de la base (comités, segmentos). */
  filters?: FilterDefinition[] | (() => Promise<FilterDefinition[]>);
  schema: z.ZodType<Input, unknown>;
  fields: FieldDefinition[] | (() => Promise<FieldDefinition[]>);
  list(params: ListParams): Promise<ListResult<Row>>;
  get(id: string): Promise<Row | null>;
  toFormValues(row: Row): Record<string, string>;
  create?(actor: KitActor, input: Input): Promise<{ id: string }>;
  update?(actor: KitActor, id: string, input: Input): Promise<void>;
  rowActions?: RowAction<Row>[];
  /** Accesos visibles a las vistas del registro, junto a Editar. */
  rowLinks?: RowLink<Row>[];
  runRowAction?(actor: KitActor, actionKey: string, id: string): Promise<void>;
  /**
   * Columnas que se editan en la celda, con el campo del formulario que cambian (ADR-167). Solo
   * campos simples (`INLINE_FIELD_TYPES`) y sin bloqueo al editar; guardar pasa por el mismo
   * `update`.
   */
  inlineEdit?: Readonly<Record<string, string>>;
  /**
   * Acciones de fila que también se hacen en lote, con vista previa (ADR-170): cada una corre
   * `runRowAction` fila por fila, con su propio comando y su auditoría.
   */
  batchActions?: readonly string[];
  /** Las escrituras exigen un OTP reciente (ADR-010, step-up). */
  stepUp?: boolean;
  /**
   * El export tiene datos personales: paso de seguridad reciente y fila de auditoría `export.csv`.
   * Obligatoria: un recurso que no la declara no compila (ADR-119).
   */
  personalData: boolean;
  /** Quién puede listar y exportar: solo ADMIN (por defecto) o también la junta (ADR-036). */
  access?: "ADMIN" | "ADMIN_OR_BOARD";
  exportRow(row: Row): Record<string, string | number | null>;
}

export type AnyResource = ResourceDefinition<{ id: string }, unknown>;

/** Recursos por clave. Dos con la misma clave es un error de registro: el segundo taparía al primero. */
export function indexResources(resources: readonly AnyResource[]): Map<string, AnyResource> {
  const byKey = new Map<string, AnyResource>();
  for (const resource of resources) {
    if (byKey.has(resource.key)) {
      throw new Error(`Recurso del admin registrado dos veces: ${resource.key}`);
    }
    byKey.set(resource.key, resource);
  }
  return byKey;
}

/** Los campos y los filtros pueden ser una lista o una función que los lee de la base. */
export async function resolveFields(resource: {
  fields: FieldDefinition[] | (() => Promise<FieldDefinition[]>);
}): Promise<FieldDefinition[]> {
  return typeof resource.fields === "function" ? resource.fields() : resource.fields;
}

export async function resolveFilters(resource: AnyResource): Promise<FilterDefinition[]> {
  return typeof resource.filters === "function" ? resource.filters() : (resource.filters ?? []);
}

export interface FormState {
  ok: boolean;
  message: string | null;
  errors: Record<string, string>;
  values: Record<string, string>;
}

/**
 * Tope de filas de un exporte CSV (ADR-118). Lo que pasa de ahí no viaja: el archivo, la pantalla y
 * la auditoría lo dicen.
 */
export const EXPORT_ROW_LIMIT = 10_000;

/** Separador de los valores de un multiselect dentro de `FormState.values`. */
export const MULTI_SEPARATOR = "\u001f";

/** Lo elegido en un campo múltiple, desde el valor que lo lleva unido. */
export function selectedValues(value: string): string[] {
  return value ? value.split(MULTI_SEPARATOR) : [];
}

/** Convierte un FormData en un objeto plano según los campos: vacíos a undefined, checkbox a booleano, multiselect a lista. */
export function formDataToInput(
  formData: FormData,
  fields: FieldDefinition[],
): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.type === "checkbox") {
      const raw = formData.get(field.name);
      input[field.name] = raw === "on" || raw === "true";
      continue;
    }
    if (field.type === "multiselect") {
      input[field.name] = formData
        .getAll(field.name)
        .filter((item): item is string => typeof item === "string" && item.trim() !== "");
      continue;
    }
    input[field.name] = formRaw(formData, field.name).trim() || undefined;
  }
  return input;
}

export function formDataToValues(
  formData: FormData,
  fields: FieldDefinition[],
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of fields) {
    if (field.type === "multiselect") {
      values[field.name] = formData
        .getAll(field.name)
        .filter((item): item is string => typeof item === "string")
        .join(MULTI_SEPARATOR);
      continue;
    }
    values[field.name] = formRaw(formData, field.name);
  }
  return values;
}

/** Escribe el valor guardado de un campo; el de un multiselect va una vez por opción. */
function setStoredValue(
  data: FormData,
  { name, type }: FieldDefinition,
  storedValues: Record<string, string>,
): void {
  const value = storedValues[name] ?? "";
  data.delete(name);
  if (type === "multiselect") {
    for (const selected of selectedValues(value)) data.append(name, selected);
  } else {
    data.set(name, value);
  }
}

/** Los campos inmutables conservan el valor del servidor, aunque el cliente los omita o cambie. */
export function withLockedFormValues(
  formData: FormData,
  fields: FieldDefinition[],
  storedValues: Record<string, string>,
): FormData {
  const result = new FormData();
  for (const [key, value] of formData) result.append(key, value);
  for (const field of fields) {
    if (field.lockedOnEdit) setStoredValue(result, field, storedValues);
  }
  return result;
}

/** Los tipos de campo que se editan en una celda de la tabla. */
const INLINE_FIELD_TYPES: ReadonlySet<FieldType> = new Set<FieldType>([
  "text",
  "number",
  "date",
  "datetime",
  "email",
  "url",
  "select",
]);

/** Si un campo se puede editar en la celda: simple y no bloqueado al editar. */
export function isInlineField(field: FieldDefinition): boolean {
  return INLINE_FIELD_TYPES.has(field.type) && !field.lockedOnEdit;
}

/**
 * El formulario del panel armado con los valores guardados de un registro (`toFormValues`), para
 * cambiarle un campo y validarlo entero, como si se hubiera enviado el panel.
 */
export function storedFormData(
  fields: FieldDefinition[],
  storedValues: Record<string, string>,
): FormData {
  const data = new FormData();
  for (const field of fields) {
    if (field.type === "checkbox") {
      const value = storedValues[field.name];
      if (value === "true" || value === "on") data.set(field.name, "on");
    } else {
      setStoredValue(data, field, storedValues);
    }
  }
  return data;
}
