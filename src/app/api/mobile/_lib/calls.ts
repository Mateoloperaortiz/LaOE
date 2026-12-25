import { actorContext } from "@/app/_lib/actor";
import { callTerms } from "@/app/_lib/call-terms";
import { loadCall, loadCalls } from "@/app/_reads/calls";
import { applyToCallAs, CALL_ENTRY_STATUSES, callEntryMessage, getCall } from "@/modules/crm";
import { getFormView } from "@/modules/forms";
import type { Actor } from "@/modules/identity";
import { groupJoinBlocker, listGroupIdsOf } from "@/modules/permanence";
import { getPrivacyPolicyState } from "@/modules/system";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { isRecordId } from "@/shared/lib/record-id";
import { nativeAnswers, nativeFields } from "./form-fields";
import {
  actionRow,
  lines,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  rowsOr,
  textRow,
} from "./model";

const base = "/app/convocatorias";

function summary(call: Parameters<typeof callTerms>[0]) {
  const { places, selection } = callTerms(call);
  return `${places} · ${selection}`;
}

export async function callsScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const { open, mine, groupName } = await loadCalls(actor);
  const labels = tLabels("T-899", CALL_ENTRY_STATUSES);
  const sent = mine.find((entry) => entry.callId === url.searchParams.get("convocatoria"));
  const confirmation = sent && callEntryMessage(sent.status, groupName(sent.groupId));
  return {
    title: t("T-144"),
    subtitle: t("T-145"),
    sections: [
      ...(confirmation ? [{ id: "confirmation", rows: [textRow("result", confirmation)] }] : []),
      {
        id: "open",
        style: "feature",
        rows: rowsOr(
          open.map((call) => ({
            id: call.id,
            title: call.title,
            meta: groupName(call.groupId),
            detail: lines(summary(call), call.blocked),
            href: call.blocked ? undefined : `${base}/${call.id}`,
          })),
          t("T-896"),
        ),
      },
      {
        id: "entries",
        title: t("T-902"),
        rows: rowsOr(
          mine.map((entry) => ({
            id: entry.id,
            title: entry.callTitle,
            meta: labels[entry.status],
            detail:
              entry.status === "REJECTED"
                ? t("T-906", { grupo: groupName(entry.groupId) })
                : groupName(entry.groupId),
          })),
          "—",
        ),
      },
    ],
  };
}

export async function callScreen(actor: Actor, id: string): Promise<MobileScreen | null> {
  const loaded = await loadCall(id);
  if (!loaded) return null;
  const { call, group, form, policyBlocked } = loaded;
  const reason = actor.membershipStatus === "ON_LEAVE" ? t("T-2041") : policyBlocked && t("T-1178");
  const rows: MobileRow[] = [
    { id: "description", title: summary(call), markdown: call.description || undefined },
    reason
      ? textRow("blocked", reason)
      : actionRow("apply", t("T-146"), {
          id: "call.apply",
          label: t("T-146"),
          values: { callId: id },
          fields: nativeFields(form?.parsedFields ?? []),
        }),
  ];
  return {
    title: call.title,
    subtitle: group,
    sections: [{ id: "call", rows }],
  };
}

export const callCommands: Record<string, MobileCommand> = {
  "call.apply": {
    path: base,
    async run(actor, values) {
      const id = values.callId ?? "";
      const call = isRecordId(id) ? await getCall(id) : null;
      if (!call) throw new DomainError(t("T-2721"));
      const [groups, form, policy] = await Promise.all([
        listGroupIdsOf(actor.personId),
        call.formId ? getFormView(call.formId) : null,
        getPrivacyPolicyState(),
      ]);
      if (form?.consentRequired && !policy.ready) throw new DomainError(t("T-1178"));
      const answers = nativeAnswers(values, form?.parsedFields ?? []);
      await applyToCallAs(await actorContext(actor), id, answers, {
        inGroup: groups.includes(call.groupId),
        joinBlocker: groupJoinBlocker,
      });
      return `${base}?convocatoria=${id}`;
    },
  },
};
