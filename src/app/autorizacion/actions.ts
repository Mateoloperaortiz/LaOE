"use server";

import { redirect } from "next/navigation";
import { actorContext } from "@/app/_lib/actor";
import { requireSignedIn } from "@/modules/identity";
import { recordConsentAs } from "@/modules/people";
import { PrivacyPolicyPendingError } from "@/modules/system";

// ADR-048: la autorización de membresía la da el titular; la versión y la IP las estampa el dominio.
export async function recordMembershipConsentAction(): Promise<void> {
  const actor = await requireSignedIn("/app");
  try {
    await recordConsentAs(await actorContext(actor), actor.personId, "MEMBERSHIP", "SELF");
  } catch (error) {
    if (!(error instanceof PrivacyPolicyPendingError)) throw error;
    // La política volvió a `pendiente` entre que se pintó la pantalla y el envío.
    redirect("/autorizacion");
  }
  redirect("/app");
}
