import { t, tList } from "@/shared/copy";
import { type CopyValues, fillCopy } from "@/shared/copy/format";
import { stripAccents } from "@/shared/lib/accents";
import { parseCsv } from "@/shared/lib/csv";
import { rolesKey } from "./committee-direction-pure";
import {
  documentTypeSchema,
  hasInstitutionalDomain,
  normalizePhone,
  parseBirthDate,
} from "./person-pure";

// Reglas puras del roster (13-importacion-del-roster.md, ADR-029, ADR-034): lectura del CSV, mapeo de
// columnas, validación fila por fila y diff contra lo existente. Sin I/O.

export const ROSTER_COLUMNS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "program",
  "committees",
  "entry",
  "status",
  "role",
  "transfer",
  "personalEmail",
  "notes",
  "documentType",
  "documentNumber",
  "epikId",
  "birthDate",
] as const;

export type RosterColumn = (typeof ROSTER_COLUMNS)[number];

/** Cabeceras que se reconocen (ya normalizadas: mayúsculas, sin tildes); la primera es el nombre oficial. */
export const HEADER_ALIASES: Record<RosterColumn, string[]> = {
  firstName: ["NOMBRE", "NOMBRES"],
  lastName: ["APELLIDO", "APELLIDOS"],
  email: ["CORREO", "CORREO INSTITUCIONAL", "EMAIL", "E-MAIL"],
  phone: ["CELULAR", "TELEFONO", "CEL"],
  program: ["PREGRADO", "PROGRAMA", "CARRERA"],
  committees: ["COMITES", "COMITE"],
  entry: ["ENTRADA A LA OE", "ENTRADA", "SEMESTRE DE INGRESO", "INGRESO", "INGRESO A LA OE"],
  status: ["ESTADO"],
  role: ["CARGO", "CARGOS"],
  transfer: ["TRANSFERENCIA"],
  personalEmail: ["CORREO PERSONAL", "EMAIL PERSONAL"],
  notes: ["OBSERVACIONES", "OBSERVACION", "NOTAS"],
  documentType: ["TIPO DE DOCUMENTO"],
  documentNumber: ["DOCUMENTO", "NUMERO DE DOCUMENTO"],
  epikId: ["ID EPIK", "ID DE EPIK"],
  birthDate: ["FECHA DE NACIMIENTO"],
};

/** Columnas sin las cuales una persona nueva no se puede crear (el correo siempre es obligatoria). */
export const REQUIRED_FOR_NEW: readonly RosterColumn[] = [
  "firstName",
  "lastName",
  "email",
  "committees",
  "entry",
  "status",
];

/** Los datos de la persona que el roster compara y escribe, en el orden en que se anuncian. */
export const PERSON_FIELDS = [
  "firstName",
  "lastName",
  "phone",
  "program",
  "personalEmail",
  "documentType",
  "documentNumber",
  "epikId",
  "birthDate",
] as const satisfies readonly RosterColumn[];

export function normalizeHeader(raw: string): string {
  return stripAccents(raw)
    .replace(/[^A-Za-z0-9 -]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

export function normalizeText(raw: string): string {
  return stripAccents(raw).replace(/\s+/g, " ").trim().toLowerCase();
}

export function detectMapping(headers: string[]): Array<RosterColumn | null> {
  const used = new Set<RosterColumn>();
  return headers.map((header) => {
    const normalized = normalizeHeader(header);
    for (const column of ROSTER_COLUMNS) {
      if (!used.has(column) && HEADER_ALIASES[column].includes(normalized)) {
        used.add(column);
        return column;
      }
    }
    return null;
  });
}

interface RosterRowInput {
  row: number;
  values: Partial<Record<RosterColumn, string>>;
}

/** Filas de datos (sin la cabecera) como valores por columna mapeada; las filas vacías se saltan. */
export function rowsFromCells(
  cells: string[][],
  mapping: Array<RosterColumn | null>,
): RosterRowInput[] {
  const inputs: RosterRowInput[] = [];
  cells.slice(1).forEach((line, index) => {
    const values: Partial<Record<RosterColumn, string>> = {};
    mapping.forEach((column, position) => {
      if (column) {
        values[column] = (line[position] ?? "").trim();
      }
    });
    if (Object.values(values).some((value) => value !== "")) {
      inputs.push({ row: index + 2, values });
    }
  });
  return inputs;
}

const TERM_CODE = /^(\d{4})\s*-\s*([12])$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LATIN_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** `2024-2`, `2024 - 2`, `2024-08-15` o `15/08/2024` → `2024-2`; null si no se entiende. */
export function parseEntryTerm(raw: string): string | null {
  const value = raw.trim().toUpperCase().replace("II", "2").replace("I", "1");
  const code = value.match(TERM_CODE);
  if (code) {
    return `${code[1]}-${code[2]}`;
  }
  const iso = value.match(ISO_DATE);
  if (iso) {
    return `${iso[1]}-${Number(iso[2]) <= 6 ? 1 : 2}`;
  }
  const latin = value.match(LATIN_DATE);
  if (latin) {
    return `${latin[3]}-${Number(latin[2]) <= 6 ? 1 : 2}`;
  }
  return null;
}

export type RosterStatus = "ACTIVE" | "ON_LEAVE" | "HONORARY" | "INACTIVE";

const STATUS_WORDS: Record<string, { status: RosterStatus; probation: boolean }> = {
  activo: { status: "ACTIVE", probation: false },
  activa: { status: "ACTIVE", probation: false },
  nuevo: { status: "ACTIVE", probation: false },
  nueva: { status: "ACTIVE", probation: false },
  junta: { status: "ACTIVE", probation: false },
  licencia: { status: "ON_LEAVE", probation: false },
  "en licencia": { status: "ON_LEAVE", probation: false },
  practica: { status: "ON_LEAVE", probation: false },
  intercambio: { status: "ON_LEAVE", probation: false },
  honorario: { status: "HONORARY", probation: false },
  honoraria: { status: "HONORARY", probation: false },
  retirado: { status: "INACTIVE", probation: false },
  retirada: { status: "INACTIVE", probation: false },
  prueba: { status: "ACTIVE", probation: true },
  "en prueba": { status: "ACTIVE", probation: true },
  "periodo de prueba": { status: "ACTIVE", probation: true },
};

export function parseStatus(raw: string): { status: RosterStatus; probation: boolean } | null {
  return STATUS_WORDS[normalizeText(raw)] ?? null;
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Cuántas veces aparece cada valor. */
function tally(values: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/** Coeficiente de Dice sobre bigramas: sugerencia de sigla parecida. */
export function similarity(a: string, b: string): number {
  const normalizedA = normalizeText(a);
  const normalizedB = normalizeText(b);
  if (normalizedA === normalizedB) {
    return 1;
  }
  if (normalizedA.length < 2 || normalizedB.length < 2) {
    return 0;
  }
  const bigrams = (value: string) =>
    tally(Array.from({ length: value.length - 1 }, (_, i) => value.slice(i, i + 2)));
  const left = bigrams(normalizedA);
  const right = bigrams(normalizedB);
  let shared = 0;
  for (const [key, n] of left) {
    shared += Math.min(n, right.get(key) ?? 0);
  }
  return (2 * shared) / (normalizedA.length - 1 + (normalizedB.length - 1));
}

export function suggestCommittee(acronym: string, candidates: string[]): string | null {
  let best: { value: string; score: number } | null = null;
  for (const candidate of candidates) {
    const score = similarity(acronym, candidate);
    if (score > 0.4 && (best === null || score > best.score)) {
      best = { value: candidate, score };
    }
  }
  return best?.value ?? null;
}

export interface RosterCommittee {
  id: string;
  slug: string;
  name: string;
  /** Un comité desactivado se reconoce por su sigla, pero no recibe gente (ADR-073). */
  status: "ACTIVE" | "INACTIVE" | "ON_TRIAL";
}

interface RosterRole {
  code: string;
  label: string;
  /** Retirado del catálogo de comités (ADR-060); el roster lo traduce a `replacedByCode`. */
  retired?: boolean;
  replacedByCode?: string | null;
}

export interface RosterCatalog {
  committees: RosterCommittee[];
  roles: RosterRole[];
  termCodes: string[];
  domains: string[];
  /** Personas que ya existen, por correo: para el modo actualización y para conservar cargos y transferencias. */
  existing: Map<string, ExistingPerson>;
  /**
   * Lo que una validación anterior del mismo archivo rechazó, por número de fila (ADR-127): la
   * segunda pasada de la importación puede sacar una fila, nunca sumar una que la primera rechazó.
   */
  rejected?: ReadonlyMap<number, readonly string[]>;
}

export interface ParsedCommittee {
  committeeId: string;
  slug: string;
  name: string;
  /** Cargo principal: el primero que ya está en el catálogo o, si ninguno está, el primero. */
  roleCode: string;
  /** Todos los cargos de la persona en ese comité, titulares o codirecciones (ADR-058). */
  roles: ParsedRole[];
  /** Cargo que no está en el catálogo: se crea al aplicar (T-486). */
  newRoleLabel?: string;
}

interface ParsedRole {
  roleCode: string;
  coDirector: boolean;
  /** Cargo que no está en el catálogo: se crea al aplicar (T-486). */
  newLabel?: string;
}

interface RoleLabelAssignment {
  label: string;
  coDirector: boolean;
}

interface ValidatedRow {
  row: number;
  email: string | null;
  values: Partial<Record<RosterColumn, string>>;
  firstName?: string;
  lastName?: string;
  phone?: string;
  program?: string;
  personalEmail?: string;
  notes?: string;
  documentType?: string;
  documentNumber?: string;
  epikId?: string;
  birthDate?: string;
  committees?: ParsedCommittee[];
  entryTerm?: string;
  status?: RosterStatus;
  probation?: boolean;
  transferSlug?: string | null;
  errors: string[];
  warnings: string[];
}

interface RosterValidation {
  rows: ValidatedRow[];
  updateMode: boolean;
  missingRequired: RosterColumn[];
  missingTerms: string[];
  unknownRoles: string[];
}

function roleCodeFromLabel(label: string): string {
  return (
    normalizeHeader(label)
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "") || "OTRO"
  );
}

function findRole(label: string, roles: RosterRole[]): RosterRole | null {
  const wanted = normalizeText(label);
  return (
    roles.find(
      (role) => normalizeText(role.label) === wanted || role.code === roleCodeFromLabel(label),
    ) ?? null
  );
}

function findCommittee(acronym: string, committees: RosterCommittee[]): RosterCommittee | null {
  const wanted = normalizeText(acronym);
  return (
    committees.find(
      (item) => normalizeText(item.slug) === wanted || normalizeText(item.name) === wanted,
    ) ?? null
  );
}

/**
 * `General de A3; Codirección de Financiero de PIXEL`, o `General` a secas si hay un solo comité →
 * cargos por sigla. `error` es la posición en T-165.
 */
export function parseRoleAssignments(
  raw: string,
  committees: RosterCommittee[],
  parsed: RosterCommittee[],
): { bySlug: Map<string, RoleLabelAssignment[]>; error: number | null } {
  const bySlug = new Map<string, RoleLabelAssignment[]>();
  const add = (slug: string, item: RoleLabelAssignment) => {
    const list = bySlug.get(slug) ?? [];
    list.push(item);
    bySlug.set(slug, list);
  };
  for (const part of splitList(raw)) {
    // "Codirección de Financiero de PIXEL": con o sin tilde, con o sin guion.
    const coDirection = part.match(/^co-?direcci[oó]n\s+(?:de|del)\s+(.+)$/i);
    const rest = coDirection ? (coDirection[1] ?? "").trim() : part;
    const coDirector = coDirection !== null;
    const match = rest.match(/^(.+?)\s+(?:de|del|en)\s+(.+)$/i);
    if (match) {
      const target = findCommittee((match[2] ?? "").trim(), committees);
      if (!target) {
        return { bySlug, error: 2 };
      }
      add(target.slug, { label: (match[1] ?? "").trim(), coDirector });
      continue;
    }
    if (parsed.length > 1) {
      return { bySlug, error: 7 };
    }
    const only = parsed[0];
    if (only) {
      add(only.slug, { label: rest, coDirector });
    }
  }
  return { bySlug, error: null };
}

function isInstitutional(email: string, domains: string[]): boolean {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  return hasInstitutionalDomain(email, domains);
}

function shouted(name: string): boolean {
  const letters = name.replace(/[^\p{L}]/gu, "");
  return letters.length >= 4 && letters === letters.toUpperCase();
}

/** Lo que las reglas de una fila leen además de la fila. */
interface RowContext {
  catalog: RosterCatalog;
  /** Al archivo le falta alguna columna obligatoria: solo actualiza a quien ya existe. */
  updateMode: boolean;
  current: ExistingPerson | undefined;
}

/** El error de T-165 en esa posición, contada desde 0. */
function text(index: number, values: CopyValues = {}): string {
  const errorTexts: string[] = tList("T-165");
  return fillCopy(errorTexts[index] ?? "", values);
}

function unknownCommittee(acronym: string, committees: RosterCommittee[]): string {
  // Una sigla mal escrita se sugiere solo contra comités vivos.
  const liveAcronyms = committees
    .filter((item) => item.status !== "INACTIVE")
    .map((item) => item.slug);
  return text(2, { sigla: acronym, sugerencia: suggestCommittee(acronym, liveAcronyms) ?? "—" });
}

/** El correo de una fila como se guarda, o `null` si no lo trae. */
export function emailOf(input: RosterRowInput): string | null {
  return input.values.email?.toLowerCase() || null;
}

function readPersonalData(row: ValidatedRow): void {
  const { values, warnings } = row;
  for (const field of ["firstName", "lastName", "program", "notes"] as const) {
    const value = values[field];
    if (value !== undefined) row[field] = value;
  }
  if (shouted(row.firstName ?? "")) {
    warnings.push(tList("T-483")[2]);
  }
  if (values.phone !== undefined) {
    const phone = normalizePhone(values.phone);
    row.phone = phone.value;
    if (values.phone && !phone.normalized) {
      warnings.push(tList("T-483")[1]);
    }
  }
  if (values.personalEmail !== undefined) {
    row.personalEmail = values.personalEmail.toLowerCase();
  }
}

const DOCUMENT_TYPE_ALIASES: Record<string, string> = {
  "CEDULA DE CIUDADANIA": "CC",
  "TARJETA DE IDENTIDAD": "TI",
  "CEDULA DE EXTRANJERIA": "CE",
  "CEDULA DE EXTRAJERIA": "CE",
};

function validIdentifier(value: string): boolean {
  return (
    value.length <= 80 &&
    ![...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  );
}

/** Un dato opcional vacío o inválido no borra lo que ya se conoce de la persona (ADR-046). */
function readIdentityData(row: ValidatedRow): void {
  const { values, warnings } = row;
  const ignored = (column: RosterColumn) =>
    t("T-2080", { campo: HEADER_ALIASES[column][0] ?? column });
  for (const field of ["documentNumber", "epikId"] as const) {
    const value = values[field];
    if (!value) continue;
    if (validIdentifier(value)) row[field] = value;
    else warnings.push(ignored(field));
  }
  if (values.documentType) {
    const normalized = normalizeHeader(values.documentType);
    const parsed = documentTypeSchema.safeParse(DOCUMENT_TYPE_ALIASES[normalized] ?? normalized);
    if (parsed.success) row.documentType = parsed.data;
    else warnings.push(ignored("documentType"));
  }
  if (values.birthDate) {
    const parsed = parseBirthDate(values.birthDate);
    if (parsed) row.birthDate = parsed;
    else warnings.push(t("T-2081"));
  }
}

function readStatus(row: ValidatedRow, current: ExistingPerson | undefined): void {
  const raw = row.values.status;
  if (raw === undefined) {
    return;
  }
  const parsed = parseStatus(raw);
  if (!parsed) {
    row.errors.push(normalizeText(raw) === "graduado" ? t("T-2083") : text(5));
    return;
  }
  row.status = parsed.status;
  row.probation = parsed.probation;
  const displayName = rowDisplayName(row, current);
  if (parsed.status === "HONORARY" && honoraryRejected(current)) {
    row.errors.push(t("T-3265", { nombre: displayName }));
  }
  if (
    parsed.status !== "INACTIVE" &&
    current?.status === "INACTIVE" &&
    current.endReason === "EXPULSION"
  ) {
    row.warnings.push(t("T-2208", { nombre: displayName }));
  }
}

function readEntry(row: ValidatedRow, current: ExistingPerson | undefined): void {
  if (row.values.entry === undefined) {
    return;
  }
  const term = parseEntryTerm(row.values.entry);
  if (!term) {
    row.errors.push(text(4));
    return;
  }
  row.entryTerm = term;
  if (current?.entryTerm && current.entryTerm !== term) {
    row.errors.push(t("T-2084"));
  }
}

/** Los comités vivos de la columna COMITÉS, sin repetir. */
function listedCommittees(
  row: ValidatedRow,
  raw: string,
  { catalog, updateMode, current }: RowContext,
): RosterCommittee[] {
  const { errors, warnings } = row;
  const listed = new Set<RosterCommittee>();
  for (const acronym of splitList(raw)) {
    const target = findCommittee(acronym, catalog.committees);
    if (!target) {
      errors.push(unknownCommittee(acronym, catalog.committees));
    } else if (target.status === "INACTIVE") {
      errors.push(t("T-2619", { sigla: target.name }));
    } else {
      listed.add(target);
    }
  }
  if (listed.size > 3) {
    errors.push(text(3));
  }
  if (listed.size === 0 && row.status !== "INACTIVE" && !updateMode) {
    errors.push(text(9));
  }
  // Sin columna ESTADO el roster no reactiva a nadie, y a quien está de baja no se le cambian los
  // comités (ADR-118). Con la columna, el caso que no vuelve es el de T-2208.
  if (listed.size > 0 && row.values.status === undefined && staysInactive(current, undefined)) {
    warnings.push(t("T-3247", { nombre: rowDisplayName(row, current) }));
  }
  return [...listed];
}

/** Los cargos que la columna CARGO le da a la persona, por sigla de comité. */
function assignedRoles(
  { values, errors }: ValidatedRow,
  committees: RosterCommittee[],
  targets: RosterCommittee[],
): Map<string, RoleLabelAssignment[]> {
  if (!values.role) {
    return new Map();
  }
  const assignments = parseRoleAssignments(values.role, committees, targets);
  if (assignments.error !== null) {
    errors.push(text(assignments.error, { sigla: values.role, sugerencia: "—" }));
  }
  return assignments.bySlug;
}

/** El cargo del catálogo, el que lo reemplazó si está retirado, o uno por crear si no se conoce. */
function resolveRole(
  { errors, warnings }: ValidatedRow,
  { label, coDirector }: RoleLabelAssignment,
  roles: RosterRole[],
): ParsedRole {
  const role = findRole(label, roles);
  if (!role) {
    return { roleCode: roleCodeFromLabel(label), coDirector, newLabel: label };
  }
  if (role.retired) {
    const replacement = roles.find((known) => known.code === role.replacedByCode);
    if (replacement) {
      warnings.push(t("T-2213", { cargo: role.label, nuevo: replacement.label }));
      return { roleCode: replacement.code, coDirector };
    }
    errors.push(t("T-2214", { cargo: role.label }));
  }
  return { roleCode: role.code, coDirector };
}

function heldRoles(current: ExistingPerson | undefined, slug: string): ParsedRole[] {
  const held = current?.committees.find((item) => item.slug === slug);
  return held ? existingRoles(held) : [];
}

function readCommittees(row: ValidatedRow, context: RowContext): void {
  const { catalog, current } = context;
  const { committees: listed, role: roleColumn } = row.values;
  if (listed === undefined && (roleColumn === undefined || !current)) {
    return;
  }
  const targets =
    listed === undefined
      ? (current?.committees ?? []).flatMap(
          (item) => findCommittee(item.slug, catalog.committees) ?? [],
        )
      : listedCommittees(row, listed, context);
  const assigned = assignedRoles(row, catalog.committees, targets);
  row.committees = targets.map((target) => {
    // Sin columna CARGO se conservan los cargos que la persona ya tiene; con la columna, vacío es Miembro.
    const roles =
      roleColumn === undefined
        ? heldRoles(current, target.slug)
        : (assigned.get(target.slug) ?? []).map((item) => resolveRole(row, item, catalog.roles));
    const main = roles.find((role) => !role.newLabel) ?? roles[0];
    const newRoleLabel = roles.find((role) => role.newLabel)?.newLabel;
    return {
      committeeId: target.id,
      slug: target.slug,
      name: target.name,
      roleCode: main?.roleCode ?? "MIEMBRO",
      roles,
      ...(newRoleLabel !== undefined ? { newRoleLabel } : {}),
    };
  });
}

function readTransfer(row: ValidatedRow, { catalog, current }: RowContext): void {
  const raw = row.values.transfer;
  if (raw === undefined) {
    row.transferSlug = current?.committees.find((item) => item.transferredIn)?.slug ?? null;
    return;
  }
  const target = raw ? findCommittee(raw, catalog.committees) : null;
  if (raw && !target) {
    row.errors.push(unknownCommittee(raw, catalog.committees));
  } else {
    row.transferSlug = target?.slug ?? null;
  }
}

/** Un solo titular por cargo, comité y término: la codirección no cuenta. */
function rejectSharedRoles(rows: ValidatedRow[], roles: RosterRole[]): void {
  const held = rows.flatMap((row) =>
    (row.committees ?? []).flatMap((item) =>
      item.roles
        .filter((role) => !role.coDirector)
        .map((role) => ({ row, item, role, key: `${item.committeeId}:${role.roleCode}` })),
    ),
  );
  const holders = tally(held.map(({ key }) => key));
  for (const { row, item, role, key } of held) {
    if ((holders.get(key) ?? 0) > 1) {
      const label = roles.find((known) => known.code === role.roleCode)?.label;
      row.errors.push(
        text(8, { comité: item.name, cargo: label ?? role.newLabel ?? role.roleCode }),
      );
    }
  }
}

function validateRow(
  input: RosterRowInput,
  catalog: RosterCatalog,
  updateMode: boolean,
  emailCounts: ReadonlyMap<string, number>,
): ValidatedRow {
  const email = emailOf(input);
  const errors: string[] = [];
  const row: ValidatedRow = { ...input, email, errors, warnings: [] };
  const current = email ? catalog.existing.get(email) : undefined;
  const context = { catalog, updateMode, current };
  if (!email || !isInstitutional(email, catalog.domains)) {
    errors.push(text(1));
  } else if ((emailCounts.get(email) ?? 0) > 1) {
    errors.push(text(0));
  }
  if (updateMode && !current) {
    errors.push(text(9));
  }
  readPersonalData(row);
  if (!updateMode && (!row.firstName || !row.lastName)) {
    errors.push(text(9));
  }
  readIdentityData(row);
  readStatus(row, current);
  readEntry(row, current);
  readCommittees(row, context);
  readTransfer(row, context);
  return row;
}

/** `inputs` sale de `rowsFromCells` con el mismo `mapping`: una columna sin mapear es `undefined`. */
export function validateRoster(
  inputs: RosterRowInput[],
  mapping: Array<RosterColumn | null>,
  catalog: RosterCatalog,
): RosterValidation {
  const missingRequired = REQUIRED_FOR_NEW.filter((column) => !mapping.includes(column));
  const updateMode = missingRequired.length > 0;
  const emailCounts = tally(inputs.flatMap((input) => emailOf(input) ?? []));

  const rows = inputs.map((input) => validateRow(input, catalog, updateMode, emailCounts));
  rejectSharedRoles(rows, catalog.roles);

  // La fila que una pasada anterior ya rechazó sigue en error, con lo que se le dijo entonces: para
  // ella no se tomó el candado de la persona ni se creó su término de ingreso. Va al final para no
  // repetirle un error que esta pasada también le encuentra.
  for (const row of rows) {
    if (row.errors.length === 0) {
      row.errors.push(...(catalog.rejected?.get(row.row) ?? []));
    }
  }
  const entryTerms = rows
    .filter((row) => row.errors.length === 0)
    .flatMap((row) => row.entryTerm ?? []);
  const newLabels = rows.flatMap((row) =>
    (row.committees ?? []).flatMap((item) => item.roles.flatMap((role) => role.newLabel ?? [])),
  );
  return {
    rows,
    updateMode,
    missingRequired,
    missingTerms: [...new Set(entryTerms)]
      .filter((code) => !catalog.termCodes.includes(code))
      .sort(),
    unknownRoles: [...new Set(newLabels)].sort(),
  };
}

export interface ExistingPerson {
  personId: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  program: string | null;
  personalEmail: string | null;
  documentType?: string | null;
  documentNumber?: string | null;
  epikId?: string | null;
  birthDate?: string | null;
  entryTerm?: string | null;
  /** Motivo de la salida cuando está retirada; una expulsión no se reactiva por el roster. */
  endReason?: string | null;
  status: RosterStatus | null;
  probation: boolean;
  /**
   * El comando le rechazaría hoy el paso a honorario: en prueba, con los derechos suspendidos o con
   * la prueba guardada al salir a licencia (ADR-061, ADR-120). No es `probation`, que es la prueba
   * general del término del roster.
   */
  honoraryBlocked: boolean;
  committees: Array<{
    slug: string;
    roleCode: string;
    /** Todos los cargos vivos; si falta, se deriva del cargo principal. */
    roles?: ParsedRole[];
    transferredIn: boolean;
  }>;
}

/** Los cargos de una pertenencia existente, derivados del principal cuando la lectura no los trae. */
function existingRoles(
  item: Pick<ExistingPerson["committees"][number], "roleCode" | "roles">,
): ParsedRole[] {
  if (item.roles) {
    return item.roles;
  }
  return item.roleCode !== "MIEMBRO" ? [{ roleCode: item.roleCode, coDirector: false }] : [];
}

/**
 * Quien está de baja y sigue de baja después de esta fila: sin columna ESTADO el roster no toca el
 * estado, y a quien fue expulsado no lo reactiva ni con ella.
 */
export function staysInactive(
  current: Pick<ExistingPerson, "status" | "endReason"> | undefined,
  wanted: RosterStatus | undefined,
): boolean {
  if (current?.status !== "INACTIVE") {
    return false;
  }
  return wanted === undefined || wanted === "INACTIVE" || current.endReason === "EXPULSION";
}

/**
 * Los comités que esta fila le deja escritos a la persona, o `null` si no le escribe ninguno: solo se
 * le cambian a quien queda con membresía vigente. `current` es la membresía que la fila encuentra;
 * quien no tiene la recibe en el estado de la fila.
 */
export function committeesToWrite<Listed>(
  current: Pick<ExistingPerson, "status" | "endReason"> | undefined,
  row: { status?: RosterStatus | undefined; committees?: Listed[] | undefined },
): Listed[] | null {
  if (row.committees === undefined || row.status === "INACTIVE") {
    return null;
  }
  return staysInactive(current, row.status) ? null : row.committees;
}

/** El nombre del archivo y, donde no lo trae, el guardado. */
function rowDisplayName(result: ValidatedRow, current: ExistingPerson | undefined): string {
  return `${result.firstName || current?.firstName || ""} ${result.lastName || current?.lastName || ""}`.trim();
}

/**
 * El comando rechazaría pasar a honorario a esta persona (T-2331, ADR-123). Solo cuenta quien de
 * verdad pasaría por el cambio de estado: no quien ya lo es, no tiene membresía o fue expulsado.
 */
function honoraryRejected(current: ExistingPerson | undefined): boolean {
  if (!current?.honoraryBlocked) {
    return false;
  }
  return (
    current.status !== null && current.status !== "HONORARY" && !staysInactive(current, "HONORARY")
  );
}

export type DiffGroup = "NEW" | "CHANGED" | "UNCHANGED" | "ERROR";

interface DiffRow {
  row: ValidatedRow;
  group: DiffGroup;
  changes: RosterColumn[];
}

/** Los comités de una persona como texto comparable, sin importar el orden. */
function committeesKey(
  items: Array<{ slug: string; roles: ParsedRole[]; transferredIn: boolean }>,
): string {
  return items
    .map(({ slug, roles, transferredIn }) => `${slug}:${rolesKey(roles)}:${transferredIn}`)
    .sort()
    .join("|");
}

/** Las columnas que la fila de verdad le cambiaría a la persona. */
function changedColumns(row: ValidatedRow, current: ExistingPerson): RosterColumn[] {
  const changes: RosterColumn[] = PERSON_FIELDS.filter(
    (field) => row[field] !== undefined && row[field] !== (current[field] ?? ""),
  );
  // Quien sigue de baja conserva su estado (ADR-060, con el aviso T-2208 si fue expulsado) y su fila
  // del término, con la prueba que tuviera. A quien ya existe sin membresía el roster se la crea,
  // traiga o no ESTADO el archivo: eso es un cambio aunque ninguna columna lo diga.
  const wantsOther =
    (row.status !== undefined && row.status !== current.status) ||
    (row.probation !== undefined && row.probation !== current.probation);
  if (current.status === null || (wantsOther && !staysInactive(current, row.status))) {
    changes.push("status");
  }
  const written = committeesToWrite(current, row)?.map((item) => ({
    ...item,
    transferredIn: row.transferSlug === item.slug,
  }));
  const held = current.committees.map((item) => ({ ...item, roles: existingRoles(item) }));
  if (written && committeesKey(written) !== committeesKey(held)) {
    changes.push("committees");
  }
  return changes;
}

/** Qué cambiaría en cada persona; las columnas ausentes no cuentan (modo actualización). */
export function diffRoster(rows: ValidatedRow[], existing: Map<string, ExistingPerson>): DiffRow[] {
  return rows.map((row) => {
    if (row.errors.length > 0) {
      return { row, group: "ERROR", changes: [] };
    }
    const current = row.email ? existing.get(row.email) : undefined;
    if (!current) {
      return { row, group: "NEW", changes: [] };
    }
    const changes = changedColumns(row, current);
    return { row, group: changes.length > 0 ? "CHANGED" : "UNCHANGED", changes };
  });
}

export { parseCsv };
