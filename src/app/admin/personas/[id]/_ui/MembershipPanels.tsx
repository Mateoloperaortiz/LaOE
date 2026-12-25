import { OE_AWARDS } from "@/modules/crm";
import {
  APPOINTMENT_KINDS,
  BOARD_APPOINTMENT_KINDS,
  type CommitteeRoleRow,
  type CurrentMembership,
  listCommitteeRoles,
  listCommitteesForSelection,
  MEMBER_ROLE,
  MEMBERSHIP_END_REASONS,
  MEMBERSHIP_STATUSES,
  membershipStatusLabel,
  type Person360,
} from "@/modules/people";
import { ElectionGuidance } from "@/modules/people/components/ElectionGuidance";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import type { TermRow } from "@/modules/terms";
import { AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { AdminMultiSelect } from "@/shared/admin-kit/AdminMultiSelect";
import { namedOptions, optionsOf, termOptions } from "@/shared/admin-kit/options";
import type { FilterOption } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { SelectField, TextAreaField, TextField } from "../../../_kit/fields";
import {
  addAppointmentAction,
  admitAction,
  changeStatusAction,
  endMembershipAction,
  grantAwardAction,
  reactivateAction,
  setCommitteesAction,
  setProbationAction,
} from "../actions";
import { type PanelFrame, PersonPanel } from "./PersonPanel";
import { fullName, MAX_COMMITTEES, type Person } from "./person";

type Membership = NonNullable<Person360["membership"]>;

/** Para elegir, los comités vivos más los que la persona ya tiene (ADR-073). */
function selectableCommittees(currentMembership: CurrentMembership) {
  return listCommitteesForSelection(currentMembership.committees.map((item) => item.committeeId));
}

/** El motivo de una excepción de la junta a las inhabilidades. */
function OverrideField({ id }: { id: string }) {
  const [label, help] = tList("T-2283");
  return <TextField id={id} label={label} help={help} name="overrideReason" />;
}

export function StatusPanel({
  frame,
  status,
}: {
  frame: PanelFrame;
  status: Membership["status"];
}) {
  return (
    <PersonPanel frame={frame} title={tList("T-433")[1]} action={changeStatusAction}>
      <SelectField
        id="campo-to"
        label={t("T-435")}
        help={t("T-510")}
        name="to"
        required
        defaultValue=""
        blank="—"
        options={MEMBERSHIP_STATUSES.filter((code) => code !== "INACTIVE" && code !== status).map(
          (code) => ({ value: code, label: membershipStatusLabel(code) }),
        )}
      />
      <TextField
        id="campo-leaveUntil"
        label={t("T-2278")}
        help={t("T-2279")}
        name="leaveUntil"
        type="date"
      />
      <TextAreaField id="campo-reason" label={t("T-434")} name="reason" required rows={3} />
    </PersonPanel>
  );
}

export function EndPanel({
  frame,
  person,
  policyReady,
}: {
  frame: PanelFrame;
  person: Person;
  policyReady: boolean;
}) {
  const reasonLabels = tLabels("T-436", MEMBERSHIP_END_REASONS);
  const [galleryLabel, contactLabel] = tList("T-437");
  return (
    <PersonPanel
      frame={frame}
      title={tList("T-433")[2]}
      action={endMembershipAction}
      submit={t("T-438")}
      warm
      intro={<p className="text-sm">{t("T-162", { nombre: fullName(person) })}</p>}
    >
      <SelectField
        id="campo-endReason"
        label={t("T-434")}
        name="endReason"
        required
        defaultValue=""
        blank="—"
        options={optionsOf(MEMBERSHIP_END_REASONS, reasonLabels)}
      />
      <AdminCheckbox
        id="campo-memorialConsent"
        name="memorialConsent"
        label={galleryLabel}
        disabled={!policyReady}
      />
      <AdminCheckbox
        id="campo-contactConsent"
        name="contactConsent"
        label={contactLabel}
        disabled={!policyReady}
      />
      {policyReady ? null : <PrivacyPolicyNotice admin />}
      <TextField
        id="campo-personalEmail-baja"
        label={tList("T-427")[5]}
        name="personalEmail"
        type="email"
        defaultValue={person.personalEmail ?? ""}
      />
    </PersonPanel>
  );
}

export function ReactivatePanel({ frame, person }: { frame: PanelFrame; person: Person }) {
  return (
    <PersonPanel
      frame={frame}
      title={tList("T-433")[3]}
      action={reactivateAction}
      intro={<p className="text-sm">{t("T-439", { nombre: fullName(person) })}</p>}
    >
      <TextField
        id="campo-email-reactivar"
        label={tList("T-427")[2]}
        name="email"
        type="email"
        defaultValue={person.email}
      />
      <TextField id="campo-reason-reactivar" label={t("T-434")} name="reason" />
    </PersonPanel>
  );
}

/** Dar de alta (ADR-037): de 1 a 3 comités, como Miembro. */
export async function AdmitPanel({
  frame,
  person,
  currentMembership,
  policyReady,
}: {
  frame: PanelFrame;
  person: Person;
  currentMembership: CurrentMembership;
  policyReady: boolean;
}) {
  const committees = await selectableCommittees(currentMembership);
  const { term } = currentMembership;
  return (
    <PersonPanel
      frame={frame}
      title={t("T-983")}
      action={admitAction}
      submit={t("T-983")}
      warm
      disabled={!policyReady}
      intro={policyReady ? null : <PrivacyPolicyNotice admin />}
    >
      <input type="hidden" name="termId" value={term?.id ?? ""} />
      <p className="text-sm">
        {term
          ? t("T-984", {
              nombre: fullName(person),
              término: term.code,
              min: 1,
              max: MAX_COMMITTEES,
            })
          : t("T-989")}
      </p>
      <AdminMultiSelect
        name="committeeIds"
        label={t("T-985")}
        options={namedOptions(committees)}
        required
      />
    </PersonPanel>
  );
}

export async function CommitteesPanel({
  frame,
  currentMembership,
  term,
}: {
  frame: PanelFrame;
  currentMembership: CurrentMembership;
  term: TermRow;
}) {
  const [committees, roles] = await Promise.all([
    selectableCommittees(currentMembership),
    listCommitteeRoles(),
  ]);
  const committeeOptions = namedOptions(committees);
  const rows = Array.from(
    { length: MAX_COMMITTEES },
    (_, index) => currentMembership.committees[index] ?? null,
  );
  return (
    <PersonPanel
      frame={frame}
      title={t("T-448", { término: term.code })}
      action={setCommitteesAction}
    >
      <input type="hidden" name="termId" value={term.id} />
      {rows.map((row, index) => {
        const position = index + 1;
        return (
          <CommitteeFields
            key={position}
            position={position}
            row={row}
            committees={committeeOptions}
            roles={roles}
          />
        );
      })}
      <OverrideField id="campo-override-comites" />
    </PersonPanel>
  );
}

/** Un puesto del formulario de comités. Los nombres `role{n}-CODIGO` y `co{n}-CODIGO` los lee la action. */
function CommitteeFields({
  position,
  row,
  committees,
  roles,
}: {
  position: number;
  row: CurrentMembership["committees"][number] | null;
  committees: FilterOption[];
  roles: CommitteeRoleRow[];
}) {
  const [committeeLabel, roleLabel, transferLabel] = tList("T-450");
  const held = new Map(row?.roles.map((role) => [role.roleCode, role]));
  const offered = roles.filter(
    (role) => role.code !== MEMBER_ROLE && (!role.retired || held.has(role.code)),
  );
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-borde p-3">
      <legend className="eyebrow px-1 text-xs">{position}</legend>
      <SelectField
        id={`campo-committeeId${position}`}
        label={committeeLabel}
        name={`committeeId${position}`}
        defaultValue={row?.committeeId ?? ""}
        blank="—"
        options={committees}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="eyebrow px-1 text-xs">{roleLabel}</legend>
        {offered.map((role) => (
          <div key={role.code} className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <AdminCheckbox
              id={`campo-role${position}-${role.code}`}
              name={`role${position}-${role.code}`}
              label={role.label}
              defaultChecked={held.has(role.code)}
            />
            {role.isLeadership ? (
              <AdminCheckbox
                id={`campo-co${position}-${role.code}`}
                name={`co${position}-${role.code}`}
                label={t("T-2153")}
                defaultChecked={held.get(role.code)?.coDirector ?? false}
              />
            ) : null}
          </div>
        ))}
      </fieldset>
      <AdminCheckbox
        id={`campo-transferredIn${position}`}
        name={`transferredIn${position}`}
        label={transferLabel}
        defaultChecked={row?.transferredIn ?? false}
      />
    </fieldset>
  );
}

/** Condición del semestre (ADR-056): el periodo de prueba de un término, en toda la OE o en un comité. */
export function ProbationPanel({
  frame,
  data,
  terms,
  term,
}: {
  frame: PanelFrame;
  data: Person360;
  terms: TermRow[];
  term: TermRow | null;
}) {
  const [probationLabel, committeeLabel] = tList("T-449");
  const general = data.probation.filter(
    (item) => item.termId === term?.id && item.committeeId === null,
  );
  const personCommittees = new Map(
    data.committeesByTerm
      .flatMap((group) => group.items)
      .map((item) => [item.committeeId, item.committeeName] as const),
  );
  return (
    <PersonPanel
      frame={frame}
      title={tList("T-443")[3]}
      action={setProbationAction}
      intro={<p className="text-sm">{t("T-2143")}</p>}
    >
      <SelectField
        id="campo-termId-condicion"
        label={tList("T-262")[1]}
        name="termId"
        required
        defaultValue={term?.id ?? ""}
        options={termOptions(terms)}
      />
      <SelectField
        id="campo-committeeId-condicion"
        label={committeeLabel}
        name="committeeId"
        defaultValue=""
        blank={t("T-2207")}
        options={[...personCommittees].map(([value, label]) => ({ value, label }))}
      />
      <AdminCheckbox
        id="campo-probation"
        name="probation"
        label={probationLabel}
        defaultChecked={general.some((item) => item.probation)}
      />
      <AdminCheckbox
        id="campo-reportAsVeteran"
        name="reportAsVeteran"
        label={t("T-2262")}
        help={t("T-5219")}
        defaultChecked={general.some((item) => item.reportAsVeteran)}
      />
      <AdminCheckbox
        id="campo-academicVerified"
        name="academicVerified"
        label={t("T-2313")}
        defaultChecked={general.some((item) => item.academicVerifiedOn !== null)}
      />
      <TextAreaField
        id="campo-reason-condicion"
        label={t("T-434")}
        name="reason"
        required
        rows={3}
      />
    </PersonPanel>
  );
}

export async function AppointmentPanel({
  frame,
  currentMembership,
  terms,
}: {
  frame: PanelFrame;
  currentMembership: CurrentMembership;
  terms: TermRow[];
}) {
  const committees = await selectableCommittees(currentMembership);
  const kinds = tLabels("T-444", APPOINTMENT_KINDS);
  const [add] = tList("T-447");
  return (
    <PersonPanel
      frame={frame}
      title={add}
      action={addAppointmentAction}
      submit={add}
      intro={<ElectionGuidance board />}
    >
      <SelectField
        id="campo-kind-cargo"
        label={t("T-2398")}
        name="kind"
        required
        defaultValue=""
        blank="—"
        options={optionsOf(BOARD_APPOINTMENT_KINDS, kinds)}
      />
      <SelectField
        id="campo-termId-cargo"
        label={tList("T-262")[1]}
        name="termId"
        required
        defaultValue={currentMembership.term?.id ?? ""}
        blank="—"
        options={termOptions(terms)}
      />
      <SelectField
        id="campo-committeeId-cargo"
        label={tList("T-450")[0]}
        name="committeeId"
        defaultValue=""
        blank="—"
        options={namedOptions(committees)}
      />
      <TextField id="campo-title-cargo" label={t("T-445")} name="title" />
      <AdminCheckbox id="campo-grantBoard" name="grantBoard" label={t("T-446")} />
      <OverrideField id="campo-override-cargo" />
    </PersonPanel>
  );
}

/** Premios OE (Regl. art. 71): ADMIN registra la categoría del año. */
export function AwardPanel({
  frame,
  currentMembership,
  terms,
}: {
  frame: PanelFrame;
  currentMembership: CurrentMembership;
  terms: TermRow[];
}) {
  const [title, category, grant] = tList("T-2321");
  const awardLabels = tLabels("T-2320", OE_AWARDS);
  return (
    <PersonPanel frame={frame} title={title} action={grantAwardAction} submit={grant}>
      <SelectField
        id="campo-award"
        label={category}
        name="award"
        required
        defaultValue=""
        blank="—"
        options={optionsOf(OE_AWARDS, awardLabels)}
      />
      <SelectField
        id="campo-termId-premio"
        label={tList("T-262")[1]}
        name="termId"
        required
        defaultValue={currentMembership.term?.id ?? ""}
        options={termOptions(terms)}
      />
    </PersonPanel>
  );
}
