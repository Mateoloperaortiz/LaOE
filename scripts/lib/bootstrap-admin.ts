import { eq } from "drizzle-orm";
import { z } from "zod";
import { shortAdvisoryLock } from "@/db/locks";
import { type CommandContext, runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { permissionGranted } from "@/domain-events/identity";
import { getEnv } from "@/env";
import { permission } from "@/modules/identity/schema";
import { isInstitutionalEmail, personInputSchema } from "@/modules/people";
import { membership, person } from "@/modules/people/schema";
import { createTerm, semesterFromCode, TERM_CODE } from "@/modules/terms";
import { term } from "@/modules/terms/schema";

// Excepción de arranque (ADR-039): un único acceso real, sin roster, comités, consentimiento ni
// bienvenida. Los datos vienen de Mateo en un JSON privado; nunca del seed ni de GHPOINTS.

const firstTermSchema = z
  .object({
    code: z.string().trim().regex(TERM_CODE),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
  })
  .strict()
  .refine((input) => input.startsOn < input.endsOn, {
    message: "El inicio del término debe ser anterior al fin",
  });

const bootstrapAdminInputSchema = personInputSchema
  .pick({ firstName: true, lastName: true, email: true })
  .extend({ firstTerm: firstTermSchema })
  .strict();

export type BootstrapAdminInput = z.infer<typeof bootstrapAdminInputSchema>;

interface BootstrapAdminResult {
  status: "created" | "already-exists";
  personId: string;
}

/** Mensajes operativos controlados, imprimibles sin revelar los inputs privados. */
export class BootstrapAdminError extends Error {}

/** El ADMIN que ya tiene ese correo, si lo hay; con otro ADMIN en la base el bootstrap no sigue. */
async function existingAdmin(ctx: CommandContext, email: string): Promise<string | null> {
  const admins = await ctx.tx
    .select({ personId: person.id, email: person.email })
    .from(permission)
    .innerJoin(person, eq(person.id, permission.personId))
    .where(eq(permission.code, "ADMIN"));
  const existing = admins.find((row) => row.email === email);
  if (admins.length > 0 && !existing) {
    throw new BootstrapAdminError(
      "Ya existe un ADMIN: los demás permisos se conceden desde la app",
    );
  }
  return existing?.personId ?? null;
}

async function requireUnusedEmail(ctx: CommandContext, email: string): Promise<void> {
  const [existing] = await ctx.tx
    .select({ id: person.id })
    .from(person)
    .where(eq(person.email, email))
    .limit(1);
  if (existing) {
    throw new BootstrapAdminError(
      "El correo ya pertenece a una persona sin ADMIN; el bootstrap no la modifica",
    );
  }
}

/** El término del JSON: el que ya existe con las mismas fechas o uno nuevo. */
async function firstTermId(
  ctx: CommandContext,
  input: BootstrapAdminInput["firstTerm"],
): Promise<string> {
  const [existing] = await ctx.tx.select().from(term).where(eq(term.code, input.code)).limit(1);
  if (!existing) {
    const created = await createTerm(ctx, {
      ...input,
      requiredOrdinaryAssemblies: 1,
      permanenceGeneralNominal: 50,
      permanenceCommitteeNominal: 60,
    });
    return created.id;
  }
  if (
    existing.startsOn !== input.startsOn ||
    existing.endsOn !== input.endsOn ||
    existing.semester !== semesterFromCode(input.code)
  ) {
    throw new BootstrapAdminError(
      "El término ya existe con otras fechas; el bootstrap no lo modifica",
    );
  }
  return existing.id;
}

async function createPerson(ctx: CommandContext, input: BootstrapAdminInput): Promise<string> {
  const values = {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    kind: "STUDENT" as const,
    stage: "MEMBER" as const,
    source: "BOOTSTRAP",
  };
  const [created] = await ctx.tx.insert(person).values(values).returning({ id: person.id });
  if (!created) {
    throw new Error("No se pudo crear la persona del primer ADMIN");
  }
  await ctx.audit({
    action: "person.created",
    entityType: "person",
    entityId: created.id,
    after: values,
  });
  return created.id;
}

async function createMembership(
  ctx: CommandContext,
  personId: string,
  termId: string,
): Promise<void> {
  const values = { personId, status: "ACTIVE" as const, firstTermId: termId };
  const [created] = await ctx.tx.insert(membership).values(values).returning({ id: membership.id });
  if (!created) {
    throw new Error("No se pudo crear la membresía del primer ADMIN");
  }
  await ctx.audit({
    action: "membership.created",
    entityType: "membership",
    entityId: created.id,
    after: { ...values, source: "BOOTSTRAP" },
  });
}

/**
 * `grantPermission` busca por `getDb()`, que no ve a una persona sin confirmar: acá se escriben el
 * mismo permiso global, su auditoría y su evento dentro de la transacción.
 */
async function grantAdmin(ctx: CommandContext, personId: string): Promise<void> {
  const grant = { personId, code: "ADMIN" as const, committeeId: null };
  const [created] = await ctx.tx
    .insert(permission)
    .values({ ...grant, grantedById: null })
    .returning({ id: permission.id });
  if (!created) {
    throw new Error("No se pudo crear el permiso del primer ADMIN");
  }
  await ctx.audit({
    action: "permission.granted",
    entityType: "permission",
    entityId: created.id,
    after: grant,
  });
  await ctx.emit(eventOf(permissionGranted, { actorId: null, ...grant }));
}

/** Cada lectura y escritura del bootstrap usa la misma transacción; no hay un alta parcial. */
export async function bootstrapAdmin(raw: unknown): Promise<BootstrapAdminResult> {
  const input = bootstrapAdminInputSchema.parse(raw);
  if (!isInstitutionalEmail(input.email, getEnv().INSTITUTIONAL_EMAIL_DOMAINS)) {
    throw new BootstrapAdminError("El primer ADMIN necesita un correo institucional permitido");
  }
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    await shortAdvisoryLock(ctx.tx, "bootstrap:first-admin");
    const existing = await existingAdmin(ctx, input.email);
    if (existing) {
      return { status: "already-exists", personId: existing };
    }
    await requireUnusedEmail(ctx, input.email);
    const termId = await firstTermId(ctx, input.firstTerm);
    const personId = await createPerson(ctx, input);
    await createMembership(ctx, personId, termId);
    await grantAdmin(ctx, personId);
    return { status: "created", personId };
  });
}
