import {
  type CommitteeRoleRow,
  type EligibleMember,
  listCommitteeRoles,
  type RoleView,
  type RosterMember,
  searchEligibleMembers,
} from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { ResourcePanel } from "@/shared/admin-kit";
import { Casilla } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { inputClass } from "@/shared/ui/field-class";
import { ErrorNotice } from "@/shared/ui/Notice";
import { LabeledField } from "../../../_kit/fields";
import { addMemberAction, requestRemovalAction, setRolesAction } from "../actions";
import { CommitteePanel, type PanelFrame } from "./CommitteePanel";
import { areaHref } from "./href";

export async function RolesPanel({
  frame,
  member,
  committeeName,
  canDirect,
}: {
  frame: PanelFrame;
  member: RosterMember;
  committeeName: string;
  canDirect: boolean;
}) {
  return (
    <CommitteePanel
      frame={frame}
      title={t("T-2181", { nombre: member.fullName, comité: committeeName })}
      action={setRolesAction}
      personId={member.personId}
    >
      <RoleBoxes
        prefix={`cargos-${member.personId}`}
        roles={await listCommitteeRoles()}
        current={member.roles}
        canDirect={canDirect}
      />
      {canDirect ? null : <p className="text-sm text-tinta-suave">{t("T-2167")}</p>}
    </CommitteePanel>
  );
}

export function RemovalPanel({ frame, member }: { frame: PanelFrame; member: RosterMember }) {
  return (
    <CommitteePanel
      frame={frame}
      title={t("T-2156", { nombre: member.fullName })}
      action={requestRemovalAction}
      submit={t("T-2159")}
      personId={member.personId}
    >
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2157")}</p>
      <LabeledField label={t("T-2158")}>
        <textarea
          name="reason"
          rows={4}
          required
          minLength={2}
          maxLength={500}
          className={inputClass}
        />
      </LabeledField>
    </CommitteePanel>
  );
}

const MIN_QUERY = 2;

export async function AddPanel({
  frame: { slug, area, error },
  committeeId,
  termId,
  q,
  canDirect,
}: {
  frame: PanelFrame;
  committeeId: string;
  termId: string | undefined;
  q: string;
  canDirect: boolean;
}) {
  const searched = q.length >= MIN_QUERY;
  const [candidates, roles, max] = await Promise.all([
    searched && termId ? searchEligibleMembers(committeeId, termId, q) : [],
    canDirect ? listCommitteeRoles() : null,
    requireConfig("committees.max"),
  ]);
  return (
    <ResourcePanel title={t("T-2147")} closeHref={areaHref(slug, area)} closeLabel={t("T-291")}>
      <div className="flex flex-col gap-4">
        <ActionForm
          key={q}
          method="get"
          action={`/admin/comites/${slug}`}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="area" value={area} />
          <input type="hidden" name="accion" value="agregar" />
          <LabeledField label={t("T-2148")}>
            <input
              name="q"
              defaultValue={q}
              minLength={MIN_QUERY}
              required
              className={inputClass}
            />
          </LabeledField>
          <div>
            <button type="submit" className="boton-secundario">
              {t("T-2149")}
            </button>
          </div>
        </ActionForm>
        <ErrorNotice>{error}</ErrorNotice>
        {searched && candidates.length === 0 ? (
          <p className="text-tinta-suave">{t("T-2150")}</p>
        ) : null}
        {candidates.length > 0 ? (
          <ul className="flex list-none flex-col gap-3 p-0">
            {candidates.map((candidate) => (
              <li
                key={candidate.id}
                className="flex flex-col gap-3 rounded-xl border border-borde p-3"
              >
                <span className="font-semibold">{candidate.fullName}</span>
                {candidate.committeeCount >= max ? (
                  <span className="text-sm text-tinta-suave">{t("T-2151", { max })}</span>
                ) : (
                  <AddForm slug={slug} q={q} candidate={candidate} roles={roles} />
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </ResourcePanel>
  );
}

/** Sin `roles`, la persona entra como miembro. */
function AddForm({
  slug,
  q,
  candidate,
  roles,
}: {
  slug: string;
  q: string;
  candidate: EligibleMember;
  roles: CommitteeRoleRow[] | null;
}) {
  return (
    <ActionForm action={addMemberAction} className="flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="personId" value={candidate.id} />
      <input type="hidden" name="q" value={q} />
      {roles ? (
        <RoleBoxes prefix={`agregar-${candidate.id}`} roles={roles} current={[]} canDirect />
      ) : null}
      <div>
        <AdminSubmitButton type="submit" className="boton-primario">
          {t("T-2147")}
        </AdminSubmitButton>
      </div>
    </ActionForm>
  );
}

/** Una casilla por cargo del catálogo (sin Miembro) y, en los de dirección, otra para la codirección. */
function RoleBoxes({
  prefix,
  roles,
  current,
  canDirect,
}: {
  prefix: string;
  roles: CommitteeRoleRow[];
  current: RoleView[];
  canDirect: boolean;
}) {
  return (
    <ul className="flex list-none flex-col gap-2 p-0">
      {roles
        .filter((role) => role.code !== "MIEMBRO")
        .map((role) => ({ role, mine: current.find((item) => item.roleCode === role.code) }))
        .filter(({ role, mine }) => !role.retired || mine)
        .map(({ role, mine }) => {
          const locked = role.isLeadership && !canDirect;
          return (
            <li key={role.code} className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <Casilla
                id={`${prefix}-role-${role.code}`}
                name={`role-${role.code}`}
                label={role.label}
                defaultChecked={mine !== undefined}
                disabled={locked}
              />
              {role.isLeadership ? (
                <Casilla
                  id={`${prefix}-co-${role.code}`}
                  name={`co-${role.code}`}
                  label={t("T-2153")}
                  defaultChecked={mine?.coDirector ?? false}
                  disabled={locked}
                />
              ) : null}
            </li>
          );
        })}
    </ul>
  );
}
