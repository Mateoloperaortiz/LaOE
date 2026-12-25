import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { CurrentMembership, Person360, RoleHistoryEntry } from "@/modules/people";
import { RoleHistoryList } from "@/modules/people/components/RoleHistoryList";
import { AdminBlock } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { removeAppointmentAction } from "../actions";
import { PanelLink } from "./PanelLink";
import { personHref, roleHistoryOf } from "./person";

export function RoleHistory({
  data,
  currentMembership,
}: {
  data: Person360;
  currentMembership: CurrentMembership;
}) {
  const { current, past, upcoming } = roleHistoryOf(data, currentMembership);
  const [add, remove] = tList("T-447");
  const actions = (entry: RoleHistoryEntry) =>
    entry.appointmentId ? (
      <RecordForm
        action={removeAppointmentAction}
        hidden={{ personId: data.person.id, appointmentId: entry.appointmentId }}
      >
        <AdminSubmitButton
          type="submit"
          className="boton-secundario min-h-9 px-3 py-1 text-xs"
          aria-label={`${remove}: ${entry.label} · ${entry.scope} · ${entry.termCode}`}
        >
          {remove}
        </AdminSubmitButton>
      </RecordForm>
    ) : null;
  return (
    <>
      <AdminBlock title={t("T-374")}>
        <PanelLink href={personHref(data.person.id, "membresia", { accion: "cargo" })}>
          {add}
        </PanelLink>
        {current.length ? (
          <RoleHistoryList entries={current} actions={actions} />
        ) : (
          <p className="text-sm text-tinta-suave">{t("T-2396")}</p>
        )}
      </AdminBlock>
      {upcoming.length ? (
        <AdminBlock title={t("T-2397")}>
          <RoleHistoryList entries={upcoming} actions={actions} />
        </AdminBlock>
      ) : null}
      <AdminBlock title={tList("T-443")[2]}>
        {past.length ? (
          <RoleHistoryList entries={past} actions={actions} />
        ) : (
          <p className="text-sm text-tinta-suave">{t("T-2400")}</p>
        )}
      </AdminBlock>
    </>
  );
}
