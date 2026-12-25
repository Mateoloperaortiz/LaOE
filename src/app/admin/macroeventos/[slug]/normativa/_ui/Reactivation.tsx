import { SelectField, TextField } from "@/app/admin/_kit/fields";
import { memberOptions } from "@/app/admin/_kit/members";
import {
  type getMacroeventGovernance,
  type listActiveMemberRefs,
  MACROEVENT_YEARS,
  REACTIVATION_STATUSES,
} from "@/modules/people";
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
  const memberChoices = memberOptions(members.filter((member) => !member.anonymized));
  return (
    <details className="rounded-xl border border-borde p-4">
      <summary className="cursor-pointer font-semibold">{t("T-4834")}</summary>
      <p className="my-4 max-w-prose text-sm text-tinta-suave">{t("T-4806")}</p>
      <GovernanceForm target={target} operation="proposal" submit={t("T-4834")}>
        <TextField
          id="targetYear"
          label={t("T-4810")}
          name="targetYear"
          type="number"
          min={MACROEVENT_YEARS.min}
          max={MACROEVENT_YEARS.max}
          defaultValue={target.year + 1}
          required
        />
        <TextField id="submittedOn" label={t("T-4835")} name="submittedOn" type="date" required />
        <LongText id="electionSession" label={t("T-4836")} min={5} />
        <LongText id="mission" label={t("T-4837")} min={10} max={10000} />
        <LongText id="workPlan" label={t("T-4828")} min={10} max={10000} />
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 font-semibold">{t("T-4838")}</legend>
          {roles.map((role) => (
            <SelectField
              key={role.code}
              id={`role-${role.code}`}
              label={role.label}
              name={`role:${role.code}`}
              required
              defaultValue=""
              blank="—"
              options={memberChoices}
            />
          ))}
        </fieldset>
      </GovernanceForm>
    </details>
  );
}

function DecisionForm({ target, proposalId }: { target: GovernanceTarget; proposalId: string }) {
  return (
    <GovernanceForm
      target={target}
      operation="decision"
      submit={t("T-4839")}
      hidden={{ proposalId }}
    >
      <SelectField
        id={`decisionKind-${proposalId}`}
        label={t("T-4839")}
        name="decision"
        required
        defaultValue=""
        blank="—"
        options={[
          { value: "APPROVED", label: t("T-4840") },
          { value: "REJECTED", label: t("T-4856") },
        ]}
      />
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
