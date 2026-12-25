import "server-only";
import { getCall, listMyEntries, listOpenCalls } from "@/modules/crm";
import { getFormView } from "@/modules/forms";
import type { Actor } from "@/modules/identity";
import { listGroupIdsOf, listGroupRefs } from "@/modules/permanence";
import { getPrivacyPolicyState } from "@/modules/system";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { isRecordId } from "@/shared/lib/record-id";

/** Las convocatorias abiertas, con lo que le impide a la persona apuntarse, y sus inscripciones. */
export async function loadCalls(actor: Actor) {
  const [term, mine, ownGroups] = await Promise.all([
    getCurrentTerm(),
    listMyEntries(actor.personId),
    listGroupIdsOf(actor.personId),
  ]);
  const open = term ? await listOpenCalls(term.id) : [];
  const groups = await listGroupRefs([...open, ...mine].map((item) => item.groupId));
  const groupName = (id: string) => groups.get(id)?.name ?? "";
  const applied = new Set(mine.map((entry) => entry.callId));
  function blockedReason(call: { id: string; groupId: string }): string | null {
    if (actor.membershipStatus === "ON_LEAVE") return t("T-2041");
    if (ownGroups.includes(call.groupId)) return t("T-900", { grupo: groupName(call.groupId) });
    return applied.has(call.id) ? t("T-903") : null;
  }
  return { open: open.map((call) => ({ ...call, blocked: blockedReason(call) })), mine, groupName };
}

/** Una convocatoria con su formulario; con `policyBlocked`, la política pendiente no deja enviarlo. */
export async function loadCall(id: string) {
  const call = isRecordId(id) ? await getCall(id) : null;
  if (!call) return null;
  const [groups, form, policy] = await Promise.all([
    listGroupRefs([call.groupId]),
    call.formId ? getFormView(call.formId) : null,
    getPrivacyPolicyState(),
  ]);
  return {
    call,
    group: groups.get(call.groupId)?.name,
    form,
    policyBlocked: form?.consentRequired === true && !policy.ready,
  };
}
