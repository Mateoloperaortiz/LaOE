"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt } from "@/app/_lib/action";
import type { CommandActor } from "@/app/_lib/actor";
import { requireAreaContext } from "@/app/_lib/area-actor";
import { formRecordId, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { decideCreativeAs } from "@/modules/comms";
import {
  changeEventApprovalRiskAs,
  decideContractAs,
  decideEventApprovalAs,
  decideFinancialApprovalAs,
  RISK_LEVELS,
  returnEventApprovalAs,
  revokePurchaseAs,
} from "@/modules/finance";
import { decideCandidacyAs, decideSanctionAs } from "@/modules/people";
import { t } from "@/shared/copy";
import { AVAL_KINDS, avalParam } from "./_ui/kinds";

// Decidir un aval (ADR-195). El dominio comprueba que quien decide tenga el cargo; la acción solo
// lee el formulario y vuelve a la pantalla con el aval abierto y lo que pasó.

const PAGE = "/admin/avales";

/** Corre lo que se hizo sobre el aval del formulario y vuelve con él abierto en su parámetro. */
async function run(
  formData: FormData,
  param: string,
  work: (actor: CommandActor, id: string) => Promise<unknown>,
): Promise<void> {
  const actor = await requireAreaContext(PAGE);
  const id = formRecordId(formData, "avalId", PAGE);
  const open = withQuery(PAGE, { [param]: id });
  await attempt(open, () => work(actor, id), t("T-260"));
  revalidatePath("/admin", "layout");
  redirect(withQuery(open, { guardado: "1" }));
}

const DECIDE = {
  EVENT: decideEventApprovalAs,
  SANCTION: decideSanctionAs,
  CANDIDACY: decideCandidacyAs,
  TRANSFER: decideFinancialApprovalAs,
  EXTRAORDINARY: decideFinancialApprovalAs,
  PURCHASE: decideFinancialApprovalAs,
  CONTRACT: decideContractAs,
  CREATIVE: decideCreativeAs,
  ORDINARY: decideFinancialApprovalAs,
};

export async function decideAvalAction(formData: FormData): Promise<void> {
  const kind = AVAL_KINDS.find((value) => value === formText(formData, "tipo"));
  if (!kind) {
    await requireAreaContext(PAGE);
    redirect(PAGE);
  }
  // Cada tipo de aval vuelve con su parámetro: el aval de evento y la falta por avalar (ADR-196).
  await run(formData, avalParam(kind), (actor, id) =>
    DECIDE[kind](actor, id, {
      decision: z.enum(["APPROVED", "REJECTED"]).parse(formText(formData, "decision")),
      note: formText(formData, "note"),
    }),
  );
}

/**
 * Quien decide por la VP Financiera anula una compra aprobada sin pago, con motivo (ADR-207). El dominio
 * comprueba el cargo: ADMIN no anula por la junta.
 */
export async function revokePurchaseAction(formData: FormData): Promise<void> {
  await run(formData, "finanzas", (actor, id) =>
    revokePurchaseAs(actor, id, { note: formText(formData, "note") }),
  );
}

/** Devolver con comentarios un aval de evento (ADR-197). */
export async function returnAvalAction(formData: FormData): Promise<void> {
  await run(formData, "aval", (actor, id) =>
    returnEventApprovalAs(actor, id, { note: formText(formData, "note") }),
  );
}

/** Cambiar el semáforo de un aval de evento (ADR-197). */
export async function changeRiskAction(formData: FormData): Promise<void> {
  await run(formData, "aval", (actor, id) =>
    changeEventApprovalRiskAs(actor, id, {
      riskLevel: z.enum(RISK_LEVELS).parse(formText(formData, "riskLevel")),
      note: formText(formData, "note"),
    }),
  );
}
