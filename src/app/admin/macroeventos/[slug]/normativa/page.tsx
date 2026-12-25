import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { TextField } from "@/app/admin/_kit/fields";
import { listMacroevents } from "@/modules/events";
import { requireAdminActor } from "@/modules/identity";
import {
  GOVERNANCE_YEARS,
  getMacroeventGovernance,
  listActiveMemberRefs,
  listMacroeventRoles,
  MACROEVENT_STATUSES,
} from "@/modules/people";
import { ElectionGuidance } from "@/modules/people/components/ElectionGuidance";
import { AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { t, tLabels } from "@/shared/copy";
import { APP_TIME_ZONE, dateKeyIn } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ElectionRecord } from "./_ui/ElectionRecord";
import { GovernanceForm, type GovernanceTarget, LongText } from "./_ui/GovernanceForm";
import { ProposalForm, ProposalItem } from "./_ui/Reactivation";
import { roleLabel } from "./_ui/role-label";

/** El corte de la segunda asamblea, con el acta que lo respalda. */
function CutoffForm({ target }: { target: GovernanceTarget }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-display-md">{t("T-4830")}</h2>
      <GovernanceForm target={target} operation="review" submit={t("T-4830")}>
        <TextField id="assemblyOn" label={t("T-4831")} name="assemblyOn" type="date" required />
        <LongText id="reviewMinutes" name="minutes" label={t("T-4833")} min={5} />
        <AdminCheckbox id="afterElections" name="afterElections" label={t("T-4832")} />
      </GovernanceForm>
    </section>
  );
}

export default async function GovernancePage({
  params,
  searchParams,
}: PageProps<"/admin/macroeventos/[slug]/normativa">) {
  await requireAdminActor("/admin/macroeventos");
  const { slug } = await params;
  const search = await searchParams;
  const event = (await listMacroevents()).find((row) => row.slug === slug);
  if (!event) notFound();
  const currentYear = Number(dateKeyIn(APP_TIME_ZONE, new Date()).slice(0, 4));
  const selected = Number(single(search.year));
  const known =
    Number.isInteger(selected) &&
    selected >= GOVERNANCE_YEARS.min &&
    selected <= GOVERNANCE_YEARS.max;
  const year = known ? selected : currentYear;
  const [data, roles, members] = await Promise.all([
    getMacroeventGovernance(event.id, year),
    listMacroeventRoles(slug),
    listActiveMemberRefs(),
  ]);
  const target = { slug, year };
  const statuses = tLabels("T-4812", MACROEVENT_STATUSES);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Link href={`/admin/macroeventos/${slug}`} className="self-start underline">
        {event.name}
      </Link>
      <h1 className="text-display-lg">{t("T-4800")}</h1>
      <p className="max-w-prose text-tinta-suave">{t("T-4801")}</p>
      <ActionForm key={year} className="flex items-end gap-3">
        <TextField
          id="year"
          label={t("T-4810")}
          name="year"
          type="number"
          {...GOVERNANCE_YEARS}
          defaultValue={year}
          required
        />
        <button className="boton-secundario" type="submit">
          {t("T-250")}
        </button>
      </ActionForm>
      {single(search.guardado) === "1" ? <output>{t("T-259")}</output> : null}
      {single(search.error) ? <p role="alert">{single(search.error)}</p> : null}
      <ElectionGuidance />
      <section className="flex flex-col gap-3 rounded-xl border border-borde p-4">
        <h2 className="text-display-md">
          {data.status ? statuses[data.status] : t(data.approved ? "T-4851" : "T-4814")}
        </h2>
        <p>{t("T-4815", { n: data.viability.elected.length, mínimo: data.viability.minimum })}</p>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-4816")}</p>
        <p>{t("T-4817", { n: data.viability.unverified })}</p>
      </section>
      <div className="flex flex-col gap-3">
        {data.board.map((row) => (
          <ElectionRecord key={row.id} target={target} row={row} roles={roles} />
        ))}
      </div>
      {!data.review ? <CutoffForm target={target} /> : null}
      <ProposalForm target={target} roles={roles} members={members} />
      <section className="flex flex-col gap-4">
        <h2 className="text-display-md">{t("T-4843")}</h2>
        {data.reviews.map((review) => (
          <div key={review.id} className="rounded-xl border border-borde p-4">
            <p className="font-semibold">
              {review.year} · {statuses[review.status]} · {review.assemblyOn}
            </p>
            <p className="whitespace-pre-wrap">{review.minutes}</p>
            <p>{review.electedRoles.map((code) => roleLabel(roles, code)).join(", ")}</p>
          </div>
        ))}
        {data.proposals.map((proposal) => (
          <ProposalItem
            key={proposal.id}
            target={target}
            proposal={proposal}
            roles={roles}
            members={members}
          />
        ))}
      </section>
    </div>
  );
}
