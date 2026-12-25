import { OE_AWARDS } from "@/modules/crm";
import {
  APPOINTMENT_KINDS,
  BOARD_APPOINTMENT_KINDS,
  type CommitteeRoleRow,
  listCommitteeRoles,
  listCommitteesForSelection,
  type MyMembershipView,
  type Person360,
} from "@/modules/people";
import { STATUS_CODES, statusLabel } from "@/modules/people/admin";
import { ElectionGuidance } from "@/modules/people/components/ElectionGuidance";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import type { TermRow } from "@/modules/terms";
import { Casilla } from "@/shared/admin-kit/AdminFields";
import { AdminMultiSelect } from "@/shared/admin-kit/AdminMultiSelect";
import { t, tLabels, tList } from "@/shared/copy";
import { namedOptions, type Option, SelectField, TextAreaField, TextField } from "../../_ui/fields";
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
import { END_REASONS } from "./etiquetas";
import { type PanelFrame, PersonPanel } from "./PersonPanel";
import { fullName } from "./person";

// Los paneles de la membresía: alta, estado, baja, reactivación, comités, condición, cargos y premios.

type Person = Person360["person"];
type Membership = NonNullable<Person360["membership"]>;

const MAX_COMMITTEES = 3;

function termOptions(terms: readonly TermRow[]): Option[] {
  return terms.map((term) => ({ value: term.id, label: term.code }));
}

/** Para elegir, los comités vivos más los que la persona ya tiene (ADR-073). */
function selectableCommittees(my: MyMembershipView) {
  return listCommitteesForSelection(my.committees.map((item) => item.committeeId));
}

/** El motivo de una excepción de la junta a las inhabilidades. */
function OverrideField({ id }: { id: string }) {
  const [excepcion, ayuda] = tList("T-2283");
  return <TextField id={id} label={excepcion} help={ayuda} name="overrideReason" />;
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
        options={STATUS_CODES.filter((code) => code !== "INACTIVE" && code !== status).map(
          (code) => ({ value: code, label: statusLabel(code) }),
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
  const motivos = tLabels("T-436", END_REASONS);
  const [galeria, contacto] = tList("T-437");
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
        options={END_REASONS.map((code) => ({ value: code, label: motivos[code] ?? code }))}
      />
      <Casilla
        id="campo-memorialConsent"
        name="memorialConsent"
        label={galeria}
        disabled={!policyReady}
      />
      <Casilla
        id="campo-contactConsent"
        name="contactConsent"
        label={contacto}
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
  my,
  policyReady,
}: {
  frame: PanelFrame;
  person: Person;
  my: MyMembershipView;
  policyReady: boolean;
}) {
  const committees = await selectableCommittees(my);
  const { term } = my;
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
              nombre: `${person.firstName} ${person.lastName}`.trim(),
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
  my,
  term,
}: {
  frame: PanelFrame;
  my: MyMembershipView;
  term: TermRow;
}) {
  const [committees, roles] = await Promise.all([selectableCommittees(my), listCommitteeRoles()]);
  const committeeOptions = namedOptions(committees);
  const rows = Array.from({ length: MAX_COMMITTEES }, (_, index) => my.committees[index] ?? null);
  return (
    <PersonPanel
      frame={frame}
      title={t("T-448", { término: term.code })}
      action={setCommitteesAction}
    >
      <input type="hidden" name="termId" value={term.id} />
      {rows.map((row, index) => {
        const n = index + 1;
        return (
          <CommitteeFields key={n} n={n} row={row} committees={committeeOptions} roles={roles} />
        );
      })}
      <OverrideField id="campo-override-comites" />
    </PersonPanel>
  );
}

/** Un puesto del formulario de comités. Los nombres `role{n}-CODIGO` y `co{n}-CODIGO` los lee la action. */
function CommitteeFields({
  n,
  row,
  committees,
  roles,
}: {
  n: number;
  row: MyMembershipView["committees"][number] | null;
  committees: Option[];
  roles: CommitteeRoleRow[];
}) {
  const [comite, cargo, transferencia] = tList("T-450");
  const mine = new Map(row?.roles.map((role) => [role.roleCode, role]));
  const offered = roles.filter(
    (role) => role.code !== "MIEMBRO" && (!role.retired || mine.has(role.code)),
  );
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-borde p-3">
      <legend className="eyebrow px-1 text-xs">{n}</legend>
      <SelectField
        id={`campo-committeeId${n}`}
        label={comite}
        name={`committeeId${n}`}
        defaultValue={row?.committeeId ?? ""}
        blank="—"
        options={committees}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="eyebrow px-1 text-xs">{cargo}</legend>
        {offered.map((role) => (
          <div key={role.code} className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <Casilla
              id={`campo-role${n}-${role.code}`}
              name={`role${n}-${role.code}`}
              label={role.label}
              defaultChecked={mine.has(role.code)}
            />
            {role.isLeadership ? (
              <Casilla
                id={`campo-co${n}-${role.code}`}
                name={`co${n}-${role.code}`}
                label={t("T-2153")}
                defaultChecked={mine.get(role.code)?.coDirector ?? false}
              />
            ) : null}
          </div>
        ))}
      </fieldset>
      <Casilla
        id={`campo-transferredIn${n}`}
        name={`transferredIn${n}`}
        label={transferencia}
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
  const [enPrueba, comité] = tList("T-449");
  const current = data.probation.filter(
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
        label={comité}
        name="committeeId"
        defaultValue=""
        blank={t("T-2207")}
        options={[...personCommittees].map(([value, label]) => ({ value, label }))}
      />
      <Casilla
        id="campo-probation"
        name="probation"
        label={enPrueba}
        defaultChecked={current.some((item) => item.probation)}
      />
      <Casilla
        id="campo-reportAsVeteran"
        name="reportAsVeteran"
        label={t("T-2262")}
        help={t("T-5219")}
        defaultChecked={current.some((item) => item.reportAsVeteran)}
      />
      <Casilla
        id="campo-academicVerified"
        name="academicVerified"
        label={t("T-2313")}
        defaultChecked={current.some((item) => item.academicVerifiedOn !== null)}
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
  my,
  terms,
}: {
  frame: PanelFrame;
  my: MyMembershipView;
  terms: TermRow[];
}) {
  const committees = await selectableCommittees(my);
  const kinds = tLabels("T-444", APPOINTMENT_KINDS);
  const [agregar] = tList("T-447");
  return (
    <PersonPanel
      frame={frame}
      title={agregar}
      action={addAppointmentAction}
      submit={agregar}
      intro={<ElectionGuidance board />}
    >
      <SelectField
        id="campo-kind-cargo"
        label={t("T-2398")}
        name="kind"
        required
        defaultValue=""
        blank="—"
        options={BOARD_APPOINTMENT_KINDS.map((kind) => ({
          value: kind,
          label: kinds[kind] ?? kind,
        }))}
      />
      <SelectField
        id="campo-termId-cargo"
        label={tList("T-262")[1]}
        name="termId"
        required
        defaultValue={my.term?.id ?? ""}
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
      <Casilla id="campo-grantBoard" name="grantBoard" label={t("T-446")} />
      <OverrideField id="campo-override-cargo" />
    </PersonPanel>
  );
}

/** Premios OE (Regl. art. 71): ADMIN registra la categoría del año. */
export function AwardPanel({
  frame,
  my,
  terms,
}: {
  frame: PanelFrame;
  my: MyMembershipView;
  terms: TermRow[];
}) {
  const [titulo, categoria, otorgar] = tList("T-2321");
  const categorias = tLabels("T-2320", OE_AWARDS);
  return (
    <PersonPanel frame={frame} title={titulo} action={grantAwardAction} submit={otorgar}>
      <SelectField
        id="campo-award"
        label={categoria}
        name="award"
        required
        defaultValue=""
        blank="—"
        options={OE_AWARDS.map((code) => ({ value: code, label: categorias[code] ?? code }))}
      />
      <SelectField
        id="campo-termId-premio"
        label={tList("T-262")[1]}
        name="termId"
        required
        defaultValue={my.term?.id ?? ""}
        options={termOptions(terms)}
      />
    </PersonPanel>
  );
}
