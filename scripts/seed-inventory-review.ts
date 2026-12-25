import { randomBytes } from "node:crypto";
import { open, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createId } from "@paralleldrive/cuid2";
import { count, eq, inArray, sql } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR, type Tx } from "@/db/tx";
import { getEnv } from "@/env";
import { page } from "@/modules/content/schema";
import { event, eventEdition } from "@/modules/events/schema";
import { hashPassword } from "@/modules/identity/domain/pure";
import { credential, permission } from "@/modules/identity/schema";
import {
  checkoutAs,
  createItemAs,
  decideLoanApprovalAs,
  listReservations,
  readCatalog,
  requestLoanApprovalAs,
  reserveAs,
  returnAs,
  setReservationGrantAs,
} from "@/modules/inventory";
import { inventoryReservation } from "@/modules/inventory/schema";
import { listLogisticsSources, setLogisticsDirectorAs } from "@/modules/people";
import {
  appointment,
  committee,
  committeeMembership,
  committeeRoleAssignment,
  consent,
  membership,
  person,
} from "@/modules/people/schema";
import { workGroup, workGroupMembership } from "@/modules/permanence/schema";
import { appConfig } from "@/modules/system/schema";
import { pointSeparationPolicy, term } from "@/modules/terms/schema";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { inventoryReviewTarget } from "./lib/inventory-review-guard";
import { DAY, HOUR } from "./lib/seed-common";

// Uso: node --conditions=react-server --import tsx scripts/seed-inventory-review.ts --access-file /ruta/privada/accesos.json
// Exige migraciones ya aplicadas y una base vacía inventory_review_*. No borra ni reinicia datos.
// Las contraseñas aleatorias salen únicamente al archivo privado obligatorio; stdout solo cuenta filas.

const ACCOUNTS = [
  {
    role: "VP administrativa",
    key: "vp",
    firstName: "VP",
    lastName: "Ficticia",
    uid: "00 00 00 01",
  },
  {
    role: "Dirección logística del comité",
    key: "director",
    firstName: "Dirección",
    lastName: "Ficticia",
    uid: "00 00 00 02",
  },
  {
    role: "CML y persona delegada",
    key: "cml",
    firstName: "Operación",
    lastName: "Ficticia",
    uid: "00 00 00 03",
  },
  {
    role: "Miembro con carnet pendiente",
    key: "miembro",
    firstName: "Integrante",
    lastName: "Ficticio",
    uid: null,
  },
  {
    role: "ADMIN de soporte",
    key: "soporte",
    firstName: "Soporte",
    lastName: "Ficticio",
    uid: "00 00 00 05",
  },
  {
    role: "Dirección logística del macroevento",
    key: "macroevento",
    firstName: "Macroevento",
    lastName: "Ficticio",
    uid: "00 00 00 06",
  },
] as const;

async function accessDestination(args: string[]): Promise<string> {
  const [flag, path] = args;
  if (args.length !== 2 || flag !== "--access-file" || !path || !isAbsolute(path))
    throw new Error("Indica --access-file con una ruta absoluta privada fuera del repo.");
  const root = await realpath(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  const parent = await realpath(dirname(path));
  const location = relative(root, parent);
  const insideRepo = location !== ".." && !location.startsWith(`..${sep}`) && !isAbsolute(location);
  if (insideRepo) throw new Error("El archivo de accesos debe quedar fuera del repo.");
  return resolve(parent, path.split(/[\\/]/).at(-1) ?? "");
}

function semesterAt(day: string) {
  const year = Number(day.slice(0, 4));
  const semester = Number(day.slice(5, 7)) <= 6 ? 1 : 2;
  return {
    code: `${year}-${semester}`,
    semester,
    startsOn: `${year}-${semester === 1 ? "01-01" : "07-01"}`,
    endsOn: `${year}-${semester === 1 ? "06-30" : "12-31"}`,
  };
}

let seedStage = "target";

type Account = (typeof ACCOUNTS)[number] & {
  email: string;
  password: string;
  passwordHash: string;
};
type AccountKey = Account["key"];

const POLICY_VERSION = "revision-sintetica-inventario-v1";

/** Confirma que la conexión es la de revisión pedida y que está vacía. */
async function requireEmptyReviewDatabase(databaseName: string) {
  const db = getDb();
  const actual = await db.execute<{ database: string }>(sql`select current_database() as database`);
  if (actual.rows[0]?.database !== databaseName)
    throw new Error("La conexión no corresponde a la base de revisión solicitada.");
  const [existing] = await db.select({ n: count() }).from(person);
  if (existing?.n)
    throw new Error("La base ya contiene personas; el seed no la modifica ni se repite.");
}

async function createAccounts(): Promise<Account[]> {
  const accounts: Account[] = [];
  for (const entry of ACCOUNTS) {
    const password = randomBytes(24).toString("base64url");
    accounts.push({
      ...entry,
      email: `${entry.key}@inventario.example`,
      password,
      passwordHash: await hashPassword(password),
    });
  }
  return accounts;
}

/** Los semestres de revisión, por código: el actual, el anterior y el de la edición. */
async function seedTerms(
  tx: Tx,
  firstSeparatedCode: string,
  semesters: Array<ReturnType<typeof semesterAt>>,
) {
  const terms = new Map<string, string>();
  for (const item of semesters) {
    if (terms.has(item.code)) continue;
    await tx
      .insert(term)
      .values({ ...item, gamePointsSeparated: item.code >= firstSeparatedCode })
      .onConflictDoNothing({ target: term.code });
    const [stored] = await tx.select({ id: term.id }).from(term).where(eq(term.code, item.code));
    if (!stored) throw new Error("No se pudo preparar el semestre sintético.");
    terms.set(item.code, stored.id);
  }
  return terms;
}

async function seedPrivacy(tx: Tx) {
  await tx
    .insert(appConfig)
    .values({ key: "privacy.policyVersion", value: POLICY_VERSION })
    .onConflictDoUpdate({ target: appConfig.key, set: { value: POLICY_VERSION } });
  const content = {
    title: "Privacidad de la revisión sintética",
    body: "Entorno temporal de revisión con cuentas y materiales ficticios. No ingreses datos personales reales.",
    status: "PUBLISHED" as const,
  };
  await tx
    .insert(page)
    .values({ slug: "privacidad", ...content })
    .onConflictDoUpdate({ target: page.slug, set: content });
}

/** Una cuenta con su membresía, su acceso y su pertenencia; la de soporte es General y ADMIN. */
async function seedAccount(
  tx: Tx,
  entry: Account,
  place: { committeeId: string; termId: string; firstTermId: string; joinedAt: Date },
): Promise<string> {
  const { committeeId, termId, firstTermId, joinedAt } = place;
  const roleCode = entry.key === "soporte" ? "GENERAL" : "MIEMBRO";
  const [who] = await tx
    .insert(person)
    .values({
      firstName: entry.firstName,
      lastName: entry.lastName,
      email: entry.email,
      kind: "STUDENT",
      stage: "MEMBER",
      cardUid: entry.uid,
      source: "INVENTORY_REVIEW",
    })
    .returning({ id: person.id });
  if (!who) throw new Error("No se pudo crear una cuenta ficticia.");
  await tx.insert(membership).values({ personId: who.id, status: "ACTIVE", firstTermId });
  await tx.insert(credential).values({ personId: who.id, passwordHash: entry.passwordHash });
  await tx.insert(consent).values({
    personId: who.id,
    purpose: "MEMBERSHIP",
    source: "ADMIN",
    policyVersion: POLICY_VERSION,
  });
  const [entryMembership] = await tx
    .insert(committeeMembership)
    .values({
      personId: who.id,
      committeeId,
      termId,
      roleCode,
      joinedAt,
    })
    .returning({ id: committeeMembership.id });
  if (!entryMembership) throw new Error("No se pudo preparar la pertenencia ficticia.");
  if (roleCode === "GENERAL") {
    await tx.insert(committeeRoleAssignment).values({
      membershipId: entryMembership.id,
      personId: who.id,
      committeeId,
      termId,
      roleCode,
    });
    await tx.insert(permission).values({ personId: who.id, code: "ADMIN" });
  }
  return who.id;
}

/** El CML con la VP al frente y la persona que opera la bodega. */
async function seedWarehouse(tx: Tx, termId: string, vp: string, cml: string) {
  await tx.insert(appointment).values({ personId: vp, termId, kind: "VP_ADMIN" });
  const [warehouse] = await tx
    .insert(workGroup)
    .values({
      termId,
      kind: "WORK_COMMITTEE",
      code: "CML",
      name: "CML ficticio",
      leaderPersonId: vp,
      createdById: vp,
    })
    .returning({ id: workGroup.id });
  if (!warehouse) throw new Error("No se pudo preparar el CML ficticio.");
  await tx.insert(workGroupMembership).values({ groupId: warehouse.id, personId: cml });
}

async function seedEdition(tx: Tx, startsAt: Date): Promise<string> {
  // Las migraciones traen el catálogo de macroeventos: se reutiliza sin cambiar su ficha.
  await tx
    .insert(event)
    .values({ slug: "inventiva", name: "Macroevento ficticio" })
    .onConflictDoNothing({ target: event.slug });
  const [macroevent] = await tx
    .select({ id: event.id })
    .from(event)
    .where(eq(event.slug, "inventiva"));
  if (!macroevent) throw new Error("No se pudo preparar el macroevento ficticio.");
  const [edition] = await tx
    .insert(eventEdition)
    .values({
      eventId: macroevent.id,
      slug: "edicion-revision",
      name: "Edición ficticia",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 4 * HOUR),
      publicationStatus: "PUBLISHED",
    })
    .returning({ id: eventEdition.id });
  if (!edition) throw new Error("No se pudo preparar la edición ficticia.");
  return edition.id;
}

type ReviewBase = {
  people: Record<AccountKey, string>;
  committeeId: string;
  termId: string;
  editionId: string;
};

/** Personas, comité, semestres y edición: lo que se escribe directo, en una sola transacción. */
async function seedBase(accounts: Account[], editionStart: Date): Promise<ReviewBase> {
  const now = new Date();
  const current = semesterAt(todayKey(now));
  const year = Number(current.code.slice(0, 4));
  const previous = semesterAt(current.semester === 1 ? `${year - 1}-07-01` : `${year}-01-01`);
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended('inventory-review-seed', 0))`,
    );
    const [occupied] = await tx.select({ n: count() }).from(person);
    if (occupied?.n) throw new Error("La base ya contiene personas de revisión.");
    const [policy] = await tx.select().from(pointSeparationPolicy);
    if (!policy) throw new Error("Aplica las migraciones antes del seed.");
    seedStage = "terms";
    const semesters = [previous, current, semesterAt(todayKey(editionStart))];
    const terms = await seedTerms(tx, policy.firstTermCode, semesters);
    const termId = terms.get(current.code);
    const firstTermId = terms.get(previous.code);
    if (!termId || !firstTermId) throw new Error("Faltan semestres de revisión.");
    seedStage = "privacy";
    await seedPrivacy(tx);
    const [reviewCommittee] = await tx
      .insert(committee)
      .values({
        slug: "comite-demostracion",
        name: "Comité ficticio",
        status: "ACTIVE",
        publicationStatus: "PUBLISHED",
      })
      .returning({ id: committee.id });
    if (!reviewCommittee) throw new Error("No se pudo crear el comité ficticio.");
    seedStage = "people";
    const place = { committeeId: reviewCommittee.id, termId, firstTermId, joinedAt: now };
    const people = {} as ReviewBase["people"];
    for (const entry of accounts) people[entry.key] = await seedAccount(tx, entry, place);
    await seedWarehouse(tx, termId, people.vp, people.cml);
    seedStage = "macroevent";
    const editionId = await seedEdition(tx, editionStart);
    return { people, committeeId: reviewCommittee.id, termId, editionId };
  });
}

const actorFor = (personId: string) => ({ personId, ip: null });

async function logisticsSource(personId: string) {
  const [source] = await listLogisticsSources(personId);
  if (!source) throw new Error("No se pudo preparar la fuente logística ficticia.");
  return { sourceKind: source.kind, sourceId: source.id };
}

/** Los dos cargos logísticos, con permiso para reservar. */
async function grantLogistics({ people, committeeId, termId, editionId }: ReviewBase) {
  const manager = { ...actorFor(people.vp), isAdmin: false };
  await setLogisticsDirectorAs(
    manager,
    { kind: "COMMITTEE", committeeId, termId },
    { personId: people.director, assigned: true, coDirector: false },
  );
  await setLogisticsDirectorAs(
    manager,
    { kind: "MACROEVENT", editionId },
    { personId: people.macroevento, assigned: true, coDirector: false },
  );
  for (const personId of [people.director, people.macroevento])
    await setReservationGrantAs(manager, { ...(await logisticsSource(personId)), enabled: true });
}

async function createCatalog(manager: Parameters<typeof createItemAs>[0]) {
  const microphone = await createItemAs(manager, {
    name: "Micrófono ficticio",
    mode: "UNIT",
    total: 1,
    location: "Bodega de demostración · estante A",
    box: "Caja A1",
  });
  const extension = await createItemAs(manager, {
    name: "Extensión ficticia",
    mode: "UNIT",
    total: 1,
    location: "Bodega de demostración · estante B",
    box: "Caja B1",
  });
  const tape = await createItemAs(manager, {
    name: "Cintas ficticias",
    mode: "QUANTITY",
    total: 20,
    location: "Bodega de demostración · estante C",
    box: "Caja C1",
  });
  return { microphone, extension, tape };
}

/** Pide el préstamo, la VP lo aprueba y queda reservado. */
async function reserveReview(
  vp: string,
  actorId: string,
  input: Omit<Parameters<typeof reserveAs>[1], "requestKey" | "approvalId" | "endsAt">,
) {
  const actor = actorFor(actorId);
  const endsAt = new Date(new Date(input.startsAt).getTime() + HOUR).toISOString();
  const loan = await requestLoanApprovalAs(actor, {
    id: createId(),
    sourceKind: input.sourceKind,
    sourceId: input.sourceId,
    purpose: "OTHER",
    title: "Préstamo de revisión",
    minutes: "Acta sintética del recorrido",
    supportingRecord: "Revisión local de inventario",
    eventStartsOn: input.startsAt.slice(0, 10),
    eventEndsOn: endsAt.slice(0, 10),
    startsAt: input.startsAt,
    returnAt: endsAt,
    lines: input.lines,
  });
  await decideLoanApprovalAs(actorFor(vp), loan.id, { decision: "APPROVED" });
  return reserveAs(actor, { ...input, endsAt, approvalId: loan.id, requestKey: createId() });
}

/** Solo esta base ficticia necesita representar préstamos ya iniciados. No dependemos de que tres
 *  transacciones de una conexión remota terminen dentro de unos milisegundos. */
async function startReservations(ids: string[]) {
  const fixtureWindow = {
    startsAt: new Date(Date.now() - 5 * 60_000),
    endsAt: new Date(Date.now() + 6 * HOUR),
  };
  await runCommand(SYSTEM_ACTOR, async (ctx) => {
    await ctx.tx
      .update(inventoryReservation)
      .set(fixtureWindow)
      .where(inArray(inventoryReservation.id, ids));
    for (const id of ids) {
      await ctx.audit({
        action: "inventory.review-fixture-prepared",
        entityType: "inventory_reservation",
        entityId: id,
        after: fixtureWindow,
      });
    }
  });
}

/** Un préstamo devuelto completo y otro que volvió a medias, con una novedad. */
async function moveMaterial(
  people: ReviewBase["people"],
  returnedId: string,
  incidentId: string,
  tapeId: string,
) {
  const operator = actorFor(people.cml);
  const reservations = await listReservations(people.vp);
  const lineOf = (id: string) => reservations.find((entry) => entry.id === id)?.lines[0];
  const returnedLine = lineOf(returnedId);
  const incidentLine = lineOf(incidentId);
  if (!returnedLine || !incidentLine) throw new Error("Faltan las líneas de revisión.");
  await checkoutAs(operator, {
    reservationId: returnedId,
    collectorId: people.cml,
    requestId: "inventory-review-returned-checkout",
    barcodes: returnedLine.units.map((unit) => unit.barcode),
  });
  await returnAs(operator, {
    reservationId: returnedId,
    requestId: "inventory-review-returned-return",
    lines: [
      { lineId: returnedLine.id, quantity: 1, unitIds: returnedLine.units.map((unit) => unit.id) },
    ],
  });
  const tapeBarcode = (await readCatalog()).find((entry) => entry.id === tapeId)?.barcode;
  if (!tapeBarcode) throw new Error("Falta la etiqueta del material por cantidad.");
  await checkoutAs(operator, {
    reservationId: incidentId,
    collectorId: people.director,
    requestId: "inventory-review-incident-checkout",
    barcodes: [tapeBarcode],
  });
  await returnAs(operator, {
    reservationId: incidentId,
    requestId: "inventory-review-incident-partial",
    note: "Ejemplo ficticio: regresaron tres cintas, una averiada; dos siguen pendientes.",
    lines: [{ lineId: incidentLine.id, quantity: 3, damagedQuantity: 1 }],
  });
}

async function seedReview(accounts: Account[]) {
  const editionStart = new Date(Date.now() + 2 * DAY);
  seedStage = "base-transaction";
  const base = await seedBase(accounts, editionStart);
  const { people } = base;
  seedStage = "logistics-and-grants";
  await grantLogistics(base);
  seedStage = "catalog";
  const { microphone, extension, tape } = await createCatalog(actorFor(people.vp));
  const directorSource = await logisticsSource(people.director);
  const macroSource = await logisticsSource(people.macroevento);
  seedStage = "reservations";
  const startsAt = new Date(Date.now() + DAY).toISOString();
  const returned = await reserveReview(people.vp, people.director, {
    ...directorSource,
    collectorId: people.cml,
    startsAt,
    lines: [{ itemId: extension.id, quantity: 1 }],
  });
  const incident = await reserveReview(people.vp, people.director, {
    ...directorSource,
    startsAt,
    lines: [{ itemId: tape.id, quantity: 5 }],
  });
  const pending = await reserveReview(people.vp, people.macroevento, {
    ...macroSource,
    startsAt: editionStart.toISOString(),
    lines: [{ itemId: microphone.id, quantity: 1 }],
  });
  await startReservations([returned.id, incident.id]);
  seedStage = "movements";
  await moveMaterial(people, returned.id, incident.id, tape.id);
  return { pending: pending.id, returned: returned.id, incident: incident.id };
}

async function main() {
  const target = inventoryReviewTarget(process.env.DATABASE_URL ?? "", process.env.APP_URL ?? "");
  seedStage = "access-file";
  const accessFile = await accessDestination(process.argv.slice(2));
  const env = getEnv();
  // getEnv valida el entorno completo; se comprueba otra vez su destino ya normalizado.
  inventoryReviewTarget(env.DATABASE_URL, env.APP_URL);
  seedStage = "connection";
  await requireEmptyReviewDatabase(target.databaseName);
  seedStage = "credentials";
  const accounts = await createAccounts();
  const access = await open(accessFile, "wx", 0o600);
  await access.chmod(0o600);
  const privateData = {
    appUrl: target.appOrigin,
    synthetic: true,
    status: "incomplete",
    accounts: accounts.map(({ passwordHash: _hash, ...entry }) => entry),
  };
  await access.writeFile(`${JSON.stringify(privateData, null, 2)}\n`);
  await access.sync();
  try {
    const scenarios = await seedReview(accounts);
    seedStage = "access-ready";
    const report = { ...privateData, status: "ready", scenarios };
    await access.truncate(0);
    await access.write(`${JSON.stringify(report, null, 2)}\n`, 0, "utf8");
    await access.sync();
    process.stdout.write(
      `${JSON.stringify({ personas: accounts.length, comites: 1, implementos: 3, reservas: 3, novedades: 1 })}\n`,
    );
  } finally {
    await access.close();
  }
}

try {
  await main();
} catch (error) {
  const failure: {
    seedStage: string;
    errorKind: string;
    errorCode?: string;
    constraint?: string;
    message?: string;
  } = {
    seedStage,
    errorKind: error instanceof Error ? error.name : "UnknownError",
  };
  let cause: unknown = error;
  for (let depth = 0; depth < 5 && cause && typeof cause === "object"; depth += 1) {
    const details = cause as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof details.code === "string" && /^[A-Z0-9_]{2,32}$/.test(details.code))
      failure.errorCode = details.code;
    if (typeof details.constraint === "string" && /^[a-z0-9_]+$/.test(details.constraint))
      failure.constraint = details.constraint;
    cause = details.cause;
  }
  if (error instanceof DomainError) failure.message = error.message;
  process.stderr.write(`${JSON.stringify(failure)}\n`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
