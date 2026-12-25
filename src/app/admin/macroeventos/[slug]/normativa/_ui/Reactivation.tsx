import {
  type getMacroeventGovernance,
  type listActiveMemberRefs,
  REACTIVATION_STATUSES,
} from "@/modules/people";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { t, tLabels } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { GovernanceForm, type GovernanceTarget, LongText } from "./GovernanceForm";
import { type Roles, roleLabel } from "./role-label";

type Proposal = Awaited<ReturnType<typeof getMacroeventGovernance>>["proposals"][number];
type Members = Awaited<ReturnType<typeof listActiveMemberRefs>>;

/** La propuesta para reactivar el macroevento, con su plan y su mesa completa. */
export function ProposalForm({
  target,
  roles,
  members,
}: {
  target: GovernanceTarget;
  roles: Roles;
  members: Members;
}) {
  return (
    <details className="rounded-xl border border-borde p-4">
      <summary className="cursor-pointer font-semibold">{t("T-4834")}</summary>
      <p className="my-4 max-w-prose text-sm text-tinta-suave">{t("T-4806")}</p>
      <GovernanceForm target={target} operation="proposal" submit={t("T-4834")}>
        <Campo id="targetYear" label={t("T-4810")}>
          <input
            id="targetYear"
            name="targetYear"
            type="number"
            min={2026}
            max={2100}
            defaultValue={target.year + 1}
            className={inputClass}
            required
          />
        </Campo>
        <Campo id="submittedOn" label={t("T-4835")}>
          <input id="submittedOn" name="submittedOn" type="date" className={inputClass} required />
        </Campo>
        <LongText id="electionSession" label={t("T-4836")} min={5} />
        <LongText id="mission" label={t("T-4837")} min={10} max={10000} />
        <LongText id="workPlan" label={t("T-4828")} min={10} max={10000} />
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 font-semibold">{t("T-4838")}</legend>
          {roles.map((role) => (
            <Campo key={role.code} id={`role-${role.code}`} label={role.label}>
              <select
                id={`role-${role.code}`}
                name={`role:${role.code}`}
                className={inputClass}
                required
                defaultValue=""
              >
                <option value="">—</option>
                {members
                  .filter((member) => !member.anonymized)
                  .map((member) => (
                    <option key={member.personId} value={member.personId}>
                      {member.fullName}
                    </option>
                  ))}
              </select>
            </Campo>
          ))}
        </fieldset>
      </GovernanceForm>
    </details>
  );
}

function DecisionForm({ target, proposalId }: { target: GovernanceTarget; proposalId: string }) {
  return (
    <GovernanceForm target={target} operation="decision" submit={t("T-4839")}>
      <input type="hidden" name="proposalId" value={proposalId} />
      <Campo id={`decisionKind-${proposalId}`} label={t("T-4839")}>
        <select
          id={`decisionKind-${proposalId}`}
          name="decision"
          className={inputClass}
          required
          defaultValue=""
        >
          <option value="">—</option>
          <option value="APPROVED">{t("T-4840")}</option>
          <option value="REJECTED">{t("T-4856")}</option>
        </select>
      </Campo>
      <LongText id={`decision-${proposalId}`} name="decisionMinutes" label={t("T-4841")} min={5} />
      <LongText id={`notice-${proposalId}`} name="assemblyNotice" label={t("T-4842")} min={5} />
    </GovernanceForm>
  );
}

export function ProposalItem({
  target,
  proposal,
  roles,
  members,
}: {
  target: GovernanceTarget;
  proposal: Proposal;
  roles: Roles;
  members: Members;
}) {
  const statuses = tLabels("T-4813", REACTIVATION_STATUSES);
  return (
    <details className="rounded-xl border border-borde p-4">
      <summary className="cursor-pointer font-semibold">
        {proposal.year} · {statuses[proposal.status]} · {proposal.submittedOn}
      </summary>
      <dl className="my-4 flex flex-col gap-2">
        <dt className="font-semibold">{t("T-4837")}</dt>
        <dd className="whitespace-pre-wrap">{proposal.mission}</dd>
        <dt className="font-semibold">{t("T-4828")}</dt>
        <dd className="whitespace-pre-wrap">{proposal.workPlan}</dd>
        <dt className="font-semibold">{t("T-4836")}</dt>
        <dd>{proposal.electionSession}</dd>
        <dt className="font-semibold">{t("T-4838")}</dt>
        <dd>
          <ul>
            {proposal.roster.map((row) => (
              <li key={row.roleCode}>
                {roleLabel(roles, row.roleCode)} ·{" "}
                <Link className="underline" href={`/admin/personas/${row.personId}`}>
                  {members.find((member) => member.personId === row.personId)?.fullName ??
                    t("T-4857")}
                </Link>
              </li>
            ))}
          </ul>
        </dd>
      </dl>
      {proposal.status === "PENDING" ? (
        <DecisionForm target={target} proposalId={proposal.id} />
      ) : (
        <>
          <p>{proposal.decisionMinutes}</p>
          <p>{proposal.assemblyNotice}</p>
        </>
      )}
    </details>
  );
}
