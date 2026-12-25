import { actorContext } from "@/app/_lib/actor";
import {
  applyToCallAs,
  CALL_ENTRY_STATUSES,
  getCall,
  listMyEntries,
  listOpenCalls,
} from "@/modules/crm";
import { getFormView } from "@/modules/forms";
import type { Actor } from "@/modules/identity";
import { groupJoinBlocker, listGroupIdsOf, listGroupRefs } from "@/modules/permanence";
import { getPrivacyPolicyState } from "@/modules/system";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { nativeAnswers, nativeFields } from "./form-fields";
import { lines, type MobileCommand, type MobileRow, type MobileScreen, textRow } from "./model";

const base = "/app/convocatorias";
const callId = /^[a-z0-9-]{10,40}$/;

function summary(call: { capacity: number | null; closesAt: Date; selection: string }) {
  const fecha = formatDate(call.closesAt);
  const [first, manual] = tList("T-905");
  return [
    call.capacity === null ? t("T-898", { fecha }) : t("T-897", { cupo: call.capacity, fecha }),
    call.selection === "FIRST_COME" ? first : manual,
  ].join(" · ");
}

type EntryStatus = (typeof CALL_ENTRY_STATUSES)[number];

function confirmationText(status: EntryStatus, grupo: string): string {
  if (status === "ACCEPTED") return t("T-148", { grupo });
  if (status === "WAITLISTED") return t("T-147");
  return status === "APPLIED" ? t("T-901", { grupo }) : "";
}

export async function callsScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const [term, mine, ownGroups] = await Promise.all([
    getCurrentTerm(),
    listMyEntries(actor.personId),
    listGroupIdsOf(actor.personId),
  ]);
  const calls = term ? await listOpenCalls(term.id) : [];
  const groups = await listGroupRefs([...calls, ...mine].map((item) => item.groupId));
  const groupName = (id: string) => groups.get(id)?.name ?? "";
  const applied = new Set(mine.map((entry) => entry.callId));
  const labels = tLabels("T-899", CALL_ENTRY_STATUSES);
  const sent = mine.find((entry) => entry.callId === url.searchParams.get("convocatoria"));
  const confirmation = sent && confirmationText(sent.status, groupName(sent.groupId));
  function blockedReason(call: { id: string; groupId: string }): string {
    if (actor.membershipStatus === "ON_LEAVE") return t("T-2041");
    if (ownGroups.includes(call.groupId)) return t("T-900", { grupo: groupName(call.groupId) });
    return applied.has(call.id) ? t("T-903") : "";
  }
  return {
    title: t("T-144"),
    subtitle: t("T-145"),
    sections: [
      ...(confirmation ? [{ id: "confirmation", rows: [textRow("result", confirmation)] }] : []),
      {
        id: "open",
        style: "feature",
        rows: calls.length
          ? calls.map((call) => {
              const reason = blockedReason(call);
              return {
                id: call.id,
                title: call.title,
                meta: groupName(call.groupId),
                detail: lines(summary(call), reason),
                href: reason ? undefined : `${base}/${call.id}`,
              };
            })
          : [textRow("empty", t("T-896"))],
      },
      {
        id: "entries",
        title: t("T-902"),
        rows: mine.length
          ? mine.map((entry) => ({
              id: entry.id,
              title: entry.callTitle,
              meta: labels[entry.status],
              detail:
                entry.status === "REJECTED"
                  ? t("T-906", { grupo: groupName(entry.groupId) })
                  : groupName(entry.groupId),
            }))
          : [textRow("empty", "—")],
      },
    ],
  };
}

export async function callScreen(actor: Actor, id: string): Promise<MobileScreen | null> {
  if (!callId.test(id)) return null;
  const call = await getCall(id);
  if (!call) return null;
  const [groups, form, policy] = await Promise.all([
    listGroupRefs([call.groupId]),
    call.formId ? getFormView(call.formId) : null,
    getPrivacyPolicyState(),
  ]);
  const rows: MobileRow[] = [
    { id: "description", title: summary(call), markdown: call.description || undefined },
  ];
  const reason =
    actor.membershipStatus === "ON_LEAVE"
      ? t("T-2041")
      : form?.consentRequired && !policy.ready
        ? t("T-1178")
        : "";
  rows.push(
    reason
      ? textRow("blocked", reason)
      : {
          id: "apply",
          title: t("T-146"),
          action: {
            id: "call.apply",
            label: t("T-146"),
            values: { callId: id },
            fields: nativeFields(form?.parsedFields ?? []),
          },
        },
  );
  return {
    title: call.title,
    subtitle: groups.get(call.groupId)?.name,
    sections: [{ id: "call", rows }],
  };
}

export const applyCommand: MobileCommand = {
  path: base,
  async run(actor, values) {
    const id = values.callId ?? "";
    const call = callId.test(id) ? await getCall(id) : null;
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
};
