import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, runCommand } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { ghReviewRubric } from "../schema";
import { requireApprovalAuthority } from "./board-approval";
import { currentSeatAuthority } from "./board-seats";

export type GhReviewRubric = typeof ghReviewRubric.$inferSelect;

// ADR-221. Nunca convertir el expediente en texto para el asistente. Solo se escribe una rúbrica
// compartible. Este filtro descarta indicios obvios, pero la revisión humana del texto sigue haciendo falta.
const generalCriterion = z
  .string()
  .trim()
  .normalize("NFKC")
  .transform((line) => line.replace(/ +/g, " "))
  .pipe(
    z
      .string()
      .min(3)
      .max(200)
      .regex(/^[\p{L}\p{M}0-9 ¿?¡!.,;:()%-]+$/u),
  )
  .refine(
    (line) =>
      !/(?:\d[ .()-]*){5}|\d[.-]\d|\p{L}\.\p{L}|\b\p{Lu}\p{Ll}+ +\p{Lu}\p{Ll}+/u.test(
        line.replace(/Gestión Humana|Junta Directiva|Consejo Directivo/g, "GH"),
      ),
  );

export const ghRubricInput = z.object({
  kind: z.enum(["SANCTION", "CANDIDACY"]),
  revision: z.number().int().min(0).max(2_147_483_646),
  criteria: z
    .array(generalCriterion)
    .min(1)
    .max(12)
    .refine(
      (lines) => new Set(lines.map((line) => line.toLocaleLowerCase("es"))).size === lines.length,
    ),
});

export async function getGhReviewRubric(
  personId: string,
  kind: GhReviewRubric["kind"],
  now = new Date(),
) {
  const db = getDb();
  if (!(await currentSeatAuthority(personId, "VP_GH", db, now))) return null;
  const [rubric] = await db.select().from(ghReviewRubric).where(eq(ghReviewRubric.kind, kind));
  return rubric ?? { kind, revision: 0, criteria: [] };
}

export function saveGhReviewRubricAs(actor: Actor, raw: GhReviewRubric, now = new Date()) {
  return runCommand(actor, async (ctx) => {
    const authority = await requireApprovalAuthority(ctx, "VP_GH", now);
    const { kind, revision, criteria } = ghRubricInput.parse(raw);
    const next = { kind, revision: revision + 1, criteria };
    // La primera edición compite por la clave y las siguientes por la revisión que leyó GH.
    const [row] =
      revision === 0
        ? await ctx.tx.insert(ghReviewRubric).values(next).onConflictDoNothing().returning()
        : await ctx.tx
            .update(ghReviewRubric)
            .set(next)
            .where(and(eq(ghReviewRubric.kind, kind), eq(ghReviewRubric.revision, revision)))
            .returning();
    if (!row) throw new DomainError(t("T-5769"));
    await ctx.audit({
      action: "gh-review.rubric-updated",
      entityType: "gh_review_rubric",
      entityId: kind,
      before: { revision },
      after: { revision: row.revision, count: criteria.length, as: authority },
    });
    return row;
  });
}
