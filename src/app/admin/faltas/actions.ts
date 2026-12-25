"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAreaContext } from "@/app/_authz/admin-area";
import { attempt, reject } from "@/app/_lib/action";
import { formRecordId, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { recordSanctionAs, revokeSanctionAs, sanctionInputSchema } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { recordIdSchema } from "@/shared/lib/record-id";

// Lo que registra y anula quien decide por la VP de Gestión Humana (ADR-196). El dominio comprueba
// el cargo; la acción lee el formulario y vuelve a «Faltas» con lo que pasó.

const BASE = "/admin/faltas";

/** Corre el comando; un rechazo vuelve a `back`. La decisión se ve en todo el admin. */
async function run(back: string, work: () => Promise<unknown>) {
  await attempt(back, work, t("T-260"));
  revalidatePath("/admin", "layout");
}

export async function recordGhSanctionAction(formData: FormData): Promise<void> {
  const actor = await requireAreaContext(BASE);
  const back = withQuery(BASE, { nueva: "1" });
  const personId = recordIdSchema.safeParse(formText(formData, "personId")).data;
  const term = await getCurrentTerm();
  if (!personId || !term) reject(back);
  await run(back, () =>
    recordSanctionAs(
      actor,
      personId,
      sanctionInputSchema.parse({
        termId: term.id,
        kind: formText(formData, "kind"),
        cause: formText(formData, "cause"),
        reference: formText(formData, "reference") || null,
        occurredOn: formText(formData, "occurredOn"),
        suspendedUntil: formText(formData, "suspendedUntil") || null,
      }),
      { by: "GH" },
    ),
  );
  redirect(withQuery(BASE, { guardado: "1" }));
}

export async function revokeGhSanctionAction(formData: FormData): Promise<void> {
  const actor = await requireAreaContext(BASE);
  const sanctionId = formRecordId(formData, "sanctionId", BASE);
  const personId = formRecordId(formData, "personId", BASE);
  const back = withQuery(BASE, { sancion: sanctionId });
  await run(back, () =>
    revokeSanctionAs(actor, personId, sanctionId, formText(formData, "reason"), { by: "GH" }),
  );
  redirect(withQuery(back, { guardado: "1" }));
}
